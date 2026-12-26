export type MuseAccess = { enabled: boolean; roomIds: number[] };

export function hasMuseBinding(env) {
  return Boolean(env.MUSE && typeof env.EDGECHAT_INSTANCE === 'string' && /^[a-z0-9_-]{1,64}$/.test(env.EDGECHAT_INSTANCE));
}

export async function readMuseAccess(env): Promise<MuseAccess> {
  const row = await env.DB.prepare("SELECT setting_value FROM site_settings WHERE setting_key='muse_access'").first();
  // 已保存的空名单也必须生效，否则重新部署会让撤销的群重新获得权限。
  if (row) return JSON.parse(row.setting_value);
  const ids = String(env.MUSE_ROOMS || '').split(',').map(s => s.trim()).filter(s => /^[1-9]\d*$/.test(s)).map(Number);
  return { enabled: true, roomIds: [...new Set(ids)] };
}

export async function listMuseRooms(db, userId = 0) {
  const { results } = await db.prepare(`SELECT id, name, kind,
    EXISTS(SELECT 1 FROM channel_members WHERE channel_id=channels.id AND user_id=?) AS joined
    FROM channels WHERE kind IN ('public','private') AND deleted_at IS NULL ORDER BY name COLLATE NOCASE, id`).bind(userId).all();
  return results;
}

export async function saveMuseAccess(db, input: MuseAccess) {
  if (typeof input.enabled !== 'boolean' || !Array.isArray(input.roomIds)) return false;
  const rooms = await listMuseRooms(db);
  const allowed = new Set(rooms.map(room => room.id));
  if (input.roomIds.some(id => !allowed.has(id))) return false;
  const value = { enabled: input.enabled, roomIds: [...new Set(input.roomIds)] };
  await db.prepare(`INSERT INTO site_settings(setting_key,setting_value) VALUES('muse_access',?)
    ON CONFLICT(setting_key) DO UPDATE SET setting_value=excluded.setting_value,updated_at=CURRENT_TIMESTAMP`)
    .bind(JSON.stringify(value)).run();
  return true;
}

// Relay 管理员只需知道授权数量，不能通过反向绑定枚举私有群名称或成员。
export async function describeAccess(env, instance: string) {
  if (!hasMuseBinding(env) || instance !== env.EDGECHAT_INSTANCE) return { ok: false };
  const [access, rooms] = await Promise.all([readMuseAccess(env), listMuseRooms(env.DB)]);
  const selected = new Set(access.roomIds);
  return { ok: true, enabled: access.enabled, count: rooms.filter(room => selected.has(room.id)).length };
}
