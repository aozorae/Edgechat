import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import initSqlJs from "sql.js";
import { createD1Adapter, createKvAdapter } from "./support/d1.js";
import worker from "../worker/src/index.js";
import { createSession } from "../worker/src/auth.js";
import { dispatchMuse, deliverMuse } from "../worker/src/integrations/muse.js";
import { ChannelRoom } from "../worker/src/do/ChannelRoom.js";
import { insertMessageIdempotent, listMessages } from "../worker/src/data/messages.js";
import { describeAccess, readMuseAccess, saveMuseAccess } from "../worker/src/data/muse-access.ts";
import { resolvePolicy } from "../worker/src/rbac/policies.ts";

test('后台读写经过真实会话、超管策略和审计，Relay 离线仍可暂停', async () => {
  const SQL = await initSqlJs();
  const db = new SQL.Database();
  db.exec(readFileSync(new URL('../worker/schema.sql', import.meta.url), 'utf8'));
  db.run(`INSERT INTO users(id,username,display_name,password_hash,password_salt,is_super_admin)
    VALUES(1,'admin','Admin','h','s',1),(2,'guest','Guest','h','s',0);
    INSERT INTO channels(id,name,kind) VALUES(55,'Private','private');
    INSERT INTO channel_members(channel_id,user_id,role) VALUES(55,1,'owner')`);
  const env = { DB:createD1Adapter(db), SESSIONS:createKvAdapter(), EDGECHAT_INSTANCE:'test', MUSE_ROOMS:'55',
    API_RATE_LIMITER:{ async limit(){return {success:true};} }, MUSE:{ async describe(){throw Error('unavailable');} } };
  async function request(user, body) {
    const session = await createSession(env, await env.DB.prepare('SELECT * FROM users WHERE id=?').bind(user).first());
    return worker.fetch(new Request('https://example.test/api/admin/muse', {
      headers:{ Authorization:'Bearer '+session.token, 'Content-Type':'application/json' },
      method:body?'PUT':'GET', body:JSON.stringify(body)
    }),env,{waitUntil(){}});
  }
  const settings = { enabled:false, roomIds:[55] };
  assert.equal((await request(2)).status,403);
  assert.equal((await request(2, settings)).status,403);
  assert.equal((await request(1, { ...settings, roomIds:[888] })).status,400);
  assert.equal((await request(1, settings)).status,200);
  const result = await (await request(1)).json();
  assert.equal(result.enabled,false);
  assert.equal(result.rooms.find(r => r.id === 55).joined,1);
  assert.equal(result.relay.status,'unavailable');
  assert.deepEqual(result.roomIds,[55]);
});

test("Muse 仅转交白名单群的本站文字指令，丢失确认后使用原消息重试", async () => {
  const calls = [], packets = [];
  const env = { DB: { prepare: () => ({ first: async () => null }) }, MUSE_ROOMS: "2, 30", EDGECHAT_INSTANCE: "sample", MUSE: {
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
  assert.equal(await saveMuseAccess(env.DB, { enabled: false, roomIds: [2] }), true);
  assert.equal((await deliverMuse(env, input, "done")).canceled, true);
  assert.equal(await saveMuseAccess(env.DB, { enabled: true, roomIds: [2] }), true);
  db.run("UPDATE messages SET deleted_at=CURRENT_TIMESTAMP WHERE id=?", [message.id]);
  assert.equal((await deliverMuse(env, input, "done")).ok, false);
});

test('仅超管可改授权；拒绝私信、失效群，保存空名单不会回退环境变量', async () => {
  for (const method of ['GET', 'PUT']) assert.equal(resolvePolicy(method, '/api/admin/muse').superOnly, true);
  const SQL = await initSqlJs();
  const db = new SQL.Database();
  db.exec(readFileSync(new URL('../worker/schema.sql', import.meta.url), 'utf8'));
  db.run("INSERT INTO channels(id,name,kind) VALUES(55,'A','private'),(56,'B','dm'),(57,'C','public')");
  db.run("UPDATE channels SET deleted_at=CURRENT_TIMESTAMP WHERE id=57");
  const DB = createD1Adapter(db);
  const env = { DB, MUSE_ROOMS: '55', EDGECHAT_INSTANCE: 'test', MUSE: {} };
  assert.deepEqual(await readMuseAccess(env), { enabled: true, roomIds: [55] });
  for (const id of [56,57,999,'55']) assert.equal(await saveMuseAccess(DB,{enabled:true,roomIds:[id]}),false);
  assert.deepEqual(await describeAccess(env,'wrong'), {ok:false});
  assert.deepEqual(await describeAccess(env,'test'), {ok:true,enabled:true,count:1});
  assert.equal(await saveMuseAccess(DB,{enabled:true,roomIds:[]}),true);
  assert.deepEqual((await readMuseAccess(env)).roomIds,[]);
  await dispatchMuse(env,{kind:'private',id:55},{id:1,source:'edgechat',sender:{kind:'local',id:1},content:'@Muse test'},()=>assert.fail());
});
