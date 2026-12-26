import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import initSqlJs from "sql.js";
import { createD1Adapter } from "./support/d1.js";
import { dispatchMuse, deliverMuse } from "../worker/src/integrations/muse.js";
import { ChannelRoom } from "../worker/src/do/ChannelRoom.js";
import { insertMessageIdempotent, listMessages } from "../worker/src/data/messages.js";

test("Muse 仅转交白名单群的本站文字指令，丢失确认后使用原消息重试", async () => {
  const calls = [], packets = [];
  const env = { MUSE_ROOMS: "2, 30", EDGECHAT_INSTANCE: "sample", MUSE: {
    async enqueue(input) {
      calls.push(input);
      if (calls.length === 1) throw Error("lost");
      return { ok: true };
    }
  } };
  const room = { kind: "private", id: 2 };
  const message = { source: "edgechat", sender: { kind: "local", id: 3 }, id: 21, content: "@Muse：你好" };
  const send = (r, m) => dispatchMuse(env, r, m, data => packets.push(JSON.parse(data)));
  for (const change of [{ content: "@museum hi" }, { content: "x @Muse hi" }, { content: "@Muse " },
    { attachment: {} }, { source: "telegram" }, { source: "muse" }, { sender: { kind: "external" } }]) {
    await send(room, { ...message, ...change });
  }
  await send({ ...room, kind: "dm" }, message);
  await send({ ...room, id: 3 }, message);
  await dispatchMuse({}, room, message);
  assert.equal(calls.length, 0);
  await send(room, message);
  assert.deepEqual(calls, Array(2).fill({ instance: "sample", roomId: 2, senderId: 3, messageId: 21, text: "你好" }));
  assert.deepEqual(packets, [{ type: "muse_status", messageId: 21, status: "queued" }]);
});

test("Muse 回调核验原消息，复用房间加密、引用、去重和广播，撤回后拒绝投递", async () => {
  const SQL = await initSqlJs();
  const db = new SQL.Database();
  db.exec(readFileSync(new URL("../worker/schema.sql", import.meta.url), "utf8"));
  db.run(`INSERT INTO users(id,username,display_name,password_hash,password_salt) VALUES(1,'sam','Sam','h','s');
    INSERT INTO channels(id,name,kind,created_by) VALUES(2,'room','private',1);
    INSERT INTO channel_members(channel_id,user_id,role) VALUES(2,1,'owner');`);
  const pending = [], packets = [];
  const env = {
    DB: createD1Adapter(db), MUSE_ROOMS: "2,3", EDGECHAT_INSTANCE: "test", MUSE: {},
    EDGECHAT_ENCRYPTION_KEYRING: JSON.stringify({ activeKeyId: "k", keys: { k: Buffer.alloc(32, 1).toString("base64") } }),
    USER_INBOX: { idFromName: s => s, get: () => ({ fetch: async () => Response.json({ ok: true }) }) },
  };
  const room = new ChannelRoom({ getWebSockets: () => [], waitUntil: p => pending.push(p) }, env);
  room.broadcast = async packet => packets.push(JSON.parse(packet));
  env.CHANNEL_ROOM = { idFromName: s => s, get: name => {
    assert.equal(name, "private:2");
    return { fetch: (url, init) => room.fetch(new Request(url, init)) };
  } };
  const send = content => insertMessageIdempotent(env, { channelId: 2, senderId: 1, content });
  const { message } = await send("@Muse test");
  const other = await send("ordinary");
  const input = { instance: "test", roomId: 2, messageId: message.id, text: "answer" };
  for (const change of [{ instance: "wrong" }, { roomId: 3 }, { messageId: other.message.id }, { text: "" }]) {
    assert.equal((await deliverMuse(env, { ...input, ...change }, "done")).ok, false);
  }
  assert.equal((await deliverMuse(env, input, "working")).ok, true);
  for (let n = 0; n < 2; n++) assert.equal((await deliverMuse(env, input, "done")).ok, true);
  await Promise.all(pending);
  assert.deepEqual(packets.map(p => p.type), ["muse_status", "message"]);
  const answer = (await listMessages(env, 2)).at(-1);
  assert.equal(answer.content, "answer");
  assert.equal(answer.sender.kind, "external");
  assert.equal(answer.source, "muse");
  assert.equal(answer.replyTo.id, message.id);
  assert.notEqual(db.exec("SELECT content FROM messages WHERE source='muse'")[0].values[0][0], "answer");
  db.run("UPDATE messages SET deleted_at=CURRENT_TIMESTAMP WHERE id=?", [message.id]);
  assert.equal((await deliverMuse(env, input, "done")).ok, false);
});
