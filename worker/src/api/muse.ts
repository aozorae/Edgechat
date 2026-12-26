import { hasMuseBinding, listMuseRooms, readMuseAccess, saveMuseAccess } from '../data/muse-access.ts';
import { errorResponse, parseJsonRequest } from '../utils.js';

async function inspectRelay(env) {
  if (!hasMuseBinding(env)) return { status: 'unbound' };
  try {
    const info = await env.MUSE.describe(env.EDGECHAT_INSTANCE);
    if (!info.ok) return { status: 'mismatch' };
    return { status: 'connected', assistant: info.assistant };
  } catch {
    // 对端升级或离线时仍要允许管理员撤销群授权。
    return { status: 'unavailable' };
  }
}

export function registerMuseRoutes(app) {
  app.get('/api/admin/muse', async c => {
    const [rooms, access, relay] = await Promise.all([
      listMuseRooms(c.env.DB, c.get('session').userId), readMuseAccess(c.env), inspectRelay(c.env)
    ]);
    const selected = new Set(access.roomIds);
    c.header('Cache-Control', 'no-store');
    return c.json({ rooms, enabled: access.enabled, roomIds: rooms.filter(r => selected.has(r.id)).map(r => r.id),
      relay, panelUrl: c.env.MUSE_PANEL_URL || null });
  });
  app.put('/api/admin/muse', async c => {
    const input = await parseJsonRequest(c.req.raw);
    if (!await saveMuseAccess(c.env.DB, input)) return errorResponse('群聊设置无效，请刷新后重试');
    return c.json({ ok: true });
  });
}
