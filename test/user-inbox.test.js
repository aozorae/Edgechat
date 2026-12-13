import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import initSqlJs from 'sql.js';
import { createSession, deleteSession } from '../worker/src/auth.js';
import { UserInbox } from '../worker/src/do/UserInbox.js';
import { createInternalHeaders, createVerifiedPrincipalHeaders } from '../worker/src/verified-identity.js';
import { createD1Adapter, createKvAdapter } from './support/d1.js';

const SQL = await initSqlJs();
const schema = readFileSync(new URL('../worker/schema.sql', import.meta.url), 'utf8');
const preview = {
  protocolVersion: 1, type: 'room_message', room: { id: 4, kind: 'dm', name: 'DM' },
  sender: { id: 2, displayName: 'Bob' }, contentPreview: 'private message'
};

function socket(meta) {
  return {
    frames: [], closed: [],
    deserializeAttachment: () => meta,
    send(packet) { this.frames.push(JSON.parse(packet)); },
    close(...args) { this.closed.push(args); }
  };
}

function fixture(t) {
  const db = new SQL.Database();
  t.after(() => db.close());
  db.exec(schema);
  db.run("INSERT INTO users(id, username, display_name, password_hash, password_salt) VALUES(1, 'alice', 'Alice', 'h', 's')");
  const env = { DB: createD1Adapter(db), SESSIONS: createKvAdapter() };
  return {
    db, env,
    session: () => createSession(env, { id: 1, username: 'alice', role_id: 2 }),
    restore: (...sockets) => new UserInbox({ getWebSockets: () => sockets }, env)
  };
}

async function notify(inbox, payload) {
  const response = await inbox.fetch(new Request('https://cfchat.internal/notify', {
    method: 'POST', headers: createInternalHeaders(), body: JSON.stringify(payload)
  }));
  assert.equal(response.status, 200);
  assert.deepEqual(await response.json(), { ok: true });
}

function assertRejected(inbox, ws) {
  assert.deepEqual(ws.frames, []);
  assert.deepEqual(ws.closed, [[4401, 'session_invalid']]);
  assert.equal(inbox.connections.has(ws), false);
}

test('Inbox 拒绝缺少会话令牌的升级请求', async t => {
  const inbox = fixture(t).restore();
  const response = await inbox.fetch(new Request('https://cfchat.internal/connect', {
    headers: createVerifiedPrincipalHeaders({ Upgrade: 'websocket' }, { userId: 1 })
  }));
  assert.equal(response.status, 401);
  assert.equal(inbox.connections.size, 0);
});

for (const payload of [preview, { type: 'call_signal', sdp: 'v=0' }, { type: 'authorization_changed' }]) {
  test(`Inbox ${payload.type} 只投递给身份匹配的有效会话`, async t => {
    const h = fixture(t);
    const { token } = await h.session();
    const valid = socket({ userId: 1, token });
    const invalid = [socket({ userId: 1, token: 'expired' }), socket({ userId: 2, token }), socket({ userId: 1 }), socket(null)];
    const inbox = h.restore(...invalid, valid);
    await notify(inbox, payload);
    for (const ws of invalid) assertRejected(inbox, ws);
    assert.deepEqual(valid.frames, [payload]);
  });
}

test('Inbox 同一轮共享校验，注销后旧标签页不再收到预览，其他登录不受影响', async t => {
  const h = fixture(t);
  const session = await h.session();
  const tabs = [socket(session), socket(session)];
  const other = socket(await h.session());
  const inbox = h.restore(...tabs, other);
  const get = t.mock.method(h.env.SESSIONS, 'get');
  await notify(inbox, preview);
  assert.equal(get.mock.callCount(), 2);
  await deleteSession(h.env, session.token);
  const next = { ...preview, contentPreview: 'after logout' };
  await notify(inbox, next);
  assert.equal(get.mock.callCount(), 4);
  for (const ws of tabs) {
    assert.deepEqual(ws.frames, [preview]);
    assert.deepEqual(ws.closed, [[4401, 'session_invalid']]);
    assert.equal(inbox.connections.has(ws), false);
  }
  assert.deepEqual(other.frames, [preview, next]);
});

test('Inbox 休眠期间会话版本被撤销，KV 仍有记录也不得投递私密群预览', async t => {
  const h = fixture(t);
  const ws = socket(await h.session());
  h.db.run('UPDATE users SET session_version = session_version + 1');
  const inbox = h.restore(ws);
  await notify(inbox, { ...preview, room: { id: 5, kind: 'private', name: 'Private' } });
  assertRejected(inbox, ws);
});

test('Inbox 校验期间断开的连接不再发送，损坏的连接不影响其他标签页', async t => {
  const h = fixture(t);
  const session = await h.session();
  const disconnected = socket(session);
  const broken = socket(session);
  broken.send = () => { throw new Error('socket closed'); };
  const valid = socket(session);
  const inbox = h.restore(disconnected, broken, valid);
  const get = h.env.SESSIONS.get;
  h.env.SESSIONS.get = token => {
    inbox.webSocketClose(disconnected, 1000, 'done');
    return get(token);
  };
  await notify(inbox, preview);
  assert.deepEqual(disconnected.frames, []);
  assert.deepEqual(disconnected.closed, [[1000, 'done']]);
  assert.deepEqual(valid.frames, [preview]);
  assert.deepEqual([...inbox.connections], [valid]);
});

test('Inbox 单个会话读取失败时跳过本轮，其他会话照常投递，下一轮重试鉴权', async t => {
  const h = fixture(t);
  const session = await h.session();
  const retry = socket(session);
  const valid = socket(await h.session());
  const inbox = h.restore(retry, valid);
  const log = t.mock.method(console, 'error', () => {});
  const get = h.env.SESSIONS.get;
  h.env.SESSIONS.get = async token => {
    if (token === session.token) throw new Error(`KV unavailable: ${token}`);
    return get(token);
  };
  await notify(inbox, preview);
  assert.deepEqual(log.mock.calls.map(call => call.arguments), [['inbox broadcast validation failed']]);
  assert.deepEqual(retry.frames, []);
  assert.deepEqual(valid.frames, [preview]);
  h.env.SESSIONS.get = get;
  await notify(inbox, preview);
  assert.deepEqual(retry.frames, [preview]);
});
