import { isGroupChannelKind } from "../../../shared/group-channel.ts";
import { getMessageById } from "../data/messages.js";
import { submitExternalRoomMessage, sendMuseStatus } from "../do-bridge.js";
import { isLocalBridgeMessage } from "./bridge-policy.ts";

const positive = n => Number.isSafeInteger(n) && n > 0;

function allowed(env, roomId) {
  return env.MUSE && typeof env.EDGECHAT_INSTANCE === "string" &&
    /^[a-z0-9_-]{1,64}$/.test(env.EDGECHAT_INSTANCE) && positive(roomId) &&
    typeof env.MUSE_ROOMS === "string" && env.MUSE_ROOMS.split(",").some(id => id.trim() === String(roomId));
}

function question(message) {
  if (!message || !isLocalBridgeMessage(message) || message.attachment ||
      !positive(message.sender.id) || typeof message.content !== "string") return "";
  return /^@muse(?:\s+|[：:,，]\s*)([\s\S]+)$/i.exec(message.content.trim())?.[1].trim() || "";
}

// Called only after a new message has been committed and broadcast.
export async function dispatchMuse(env, room, message, broadcast) {
  if (!allowed(env, room.id) || !isGroupChannelKind(room.kind) || !positive(message.id)) return;
  const text = question(message);
  if (!text) return;
  const input = { instance: env.EDGECHAT_INSTANCE, roomId: room.id, messageId: message.id,
    senderId: message.sender.id, text };
  let status = "failed";
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      const result = await env.MUSE.enqueue(input);
      if (result?.duplicate && result.done) return;
      if (result?.ok) status = "queued";
      break;
    } catch {
      // Retry a lost acknowledgement once with the same event identity.
    }
  }
  await broadcast(JSON.stringify({ type: "muse_status", messageId: message.id, status }));
}

// The peer supplies no sender identity, permissions, room kind or reply recipient.
export async function deliverMuse(env, input, stage) {
  const { instance, roomId, messageId, text } = input ?? {};
  if (!allowed(env, roomId) || instance !== env.EDGECHAT_INSTANCE || !positive(messageId) ||
      (stage === "done" && (typeof text !== "string" || !text.trim() || text.length > 32000))) {
    return { ok: false, canceled: true };
  }
  const room = await env.DB.prepare(`SELECT c.id,c.kind FROM channels c JOIN messages m ON m.channel_id=c.id
    WHERE c.id=? AND m.id=? AND c.deleted_at IS NULL AND m.deleted_at IS NULL
      AND m.sender_kind='local' AND m.source='edgechat'`).bind(roomId, messageId).first();
  if (!isGroupChannelKind(room?.kind)) return { ok: false, canceled: true };
  const original = await getMessageById(env, messageId);
  if (!question(original)) return { ok: false, canceled: true };
  const response = stage === "working"
    ? await sendMuseStatus(env, room, messageId)
    : await submitExternalRoomMessage(env, {
      room, source: "muse", sourceMessageId: instance + ":" + roomId + ":" + messageId,
      externalSender: { id: "muse", displayName: "Muse" },
      replyToMessageId: messageId, replyToSenderId: original.sender.id, content: text.trim(),
    });
  await response.body?.cancel();
  return { ok: response.ok };
}
