import { isVerifiedInternalRequest, parseVerifiedUserId } from '../verified-identity.js';
import { durableObjectHealth } from '../maintenance/do-health.ts';
import { handleCallLease } from '../calls/lease.ts';
import { validateSession } from '../session.js';

async function checkSession(env, token) {
  try {
    return await validateSession(env, token);
  } catch {
    // 存储暂时不可用时跳过本次投递，下一轮重新校验，不影响其他会话。
    console.error('inbox broadcast validation failed');
    return null;
  }
}

export class UserInbox {
  constructor(state, env) {
    this.state = state;
    this.env = env;
    this.connections = new Set(state.getWebSockets());
  }

  async broadcast(packet) {
    // 消息预览与通话信令都可能包含私密信息。多个标签页只在本次通知内共享校验。
    const validations = new Map();
    await Promise.all([...this.connections].map(async socket => {
      try {
        const { token, userId } = socket.deserializeAttachment() ?? {};
        if (!validations.has(token)) {
          validations.set(token, checkSession(this.env, token));
        }
        const auth = await validations.get(token);
        if (!auth || !this.connections.has(socket)) return;
        if (!auth.ok || auth.session.userId !== userId) {
          this.connections.delete(socket);
          socket.close(4401, 'session_invalid');
          return;
        }
        socket.send(packet);
      } catch {
        this.connections.delete(socket);
      }
    }));
  }

  async fetch(request) {
    const health = durableObjectHealth(request, 'UserInbox');
    if (health) return health;
    const lease = await handleCallLease(request, this.state.storage);
    if (lease) return lease;
    const url = new URL(request.url);

    if (url.pathname === '/connect') {
      const userId = parseVerifiedUserId(request);
      const token = url.searchParams.get('token');
      if (!userId || !token) {
        return new Response('Unauthorized', { status: 401 });
      }

      if (request.headers.get('Upgrade') !== 'websocket') {
        return new Response('Expected websocket', { status: 426 });
      }

      const pair = new WebSocketPair();
      const [client, server] = Object.values(pair);
      this.state.acceptWebSocket(server);
      server.serializeAttachment({ userId, token });
      this.connections.add(server);
      server.send(JSON.stringify({ protocolVersion: 1, type: 'ready' }));
      return new Response(null, { status: 101, webSocket: client });
    }

    if (url.pathname === '/notify' && request.method === 'POST') {
      if (!isVerifiedInternalRequest(request)) {
        return new Response('Unauthorized', { status: 401 });
      }

      const payload = await request.json();
      await this.broadcast(JSON.stringify(payload));
      return Response.json({ ok: true });
    }

    return new Response('Not Found', { status: 404 });
  }

  webSocketClose(ws, code, reason) {
    this.connections.delete(ws);
    // 当前兼容日期早于 2026-04-07，运行时不会自动回复对端的关闭帧。
    ws.close(code, reason);
  }

  webSocketError(ws) {
    this.connections.delete(ws);
  }
}
