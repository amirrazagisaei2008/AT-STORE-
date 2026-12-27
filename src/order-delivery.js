// ─────────────────────────────────────────────────────────────
// AT STORE — محتوای تحویل اختصاصی هر سفارش
// ─────────────────────────────────────────────────────────────

import { db, changesOf, lastIdOf } from './db.js';
import { cut, esc, nowIso } from './util.js';

const TABLE_SQL = `CREATE TABLE IF NOT EXISTS order_delivery_items (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  order_id INTEGER NOT NULL,
  message_id INTEGER,
  kind TEXT NOT NULL,
  content TEXT NOT NULL,
  created_at TEXT NOT NULL,
  sent_at TEXT,
  UNIQUE (order_id, message_id)
)`;
const INDEX_SQL = 'CREATE INDEX IF NOT EXISTS idx_order_delivery_order ON order_delivery_items(order_id, id)';

function missingTable(error) {
  return /no such table/i.test(String(error && error.message || error));
}

async function ensureTable(env) {
  await db(env).run(TABLE_SQL);
  await db(env).run(INDEX_SQL);
}

async function withTable(env, operation) {
  try { return await operation(); }
  catch (error) {
    if (!missingTable(error)) throw error;
    await ensureTable(env);
    return operation();
  }
}

export async function getOrderDeliveryItems(env, orderId) {
  const rows = await withTable(env, () => db(env).all('SELECT * FROM order_delivery_items WHERE order_id = ? ORDER BY id', orderId));
  return rows.map((row) => {
    let content = {};
    try {
      const parsed = JSON.parse(row.content);
      if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) content = parsed;
    } catch {}
    return { ...row, content };
  });
}

export async function addOrderDeliveryItem(env, orderId, messageId, content) {
  if (!orderId || !content || !content.kind) return null;
  const result = await withTable(env, () => db(env).run(
    `INSERT INTO order_delivery_items (order_id, message_id, kind, content, created_at)
     SELECT ?, ?, ?, ?, ? WHERE EXISTS (SELECT 1 FROM orders WHERE id = ? AND status IN ('awaiting_payment','awaiting_review','paid'))
     ON CONFLICT(order_id, message_id) DO NOTHING`,
    orderId, Number.isSafeInteger(messageId) && messageId > 0 ? messageId : null, content.kind, JSON.stringify(content), nowIso(), orderId
  ));
  return changesOf(result) ? lastIdOf(result) : null;
}

export async function removeOrderDeliveryItem(env, orderId, itemId) {
  const result = await withTable(env, () => db(env).run('DELETE FROM order_delivery_items WHERE order_id = ? AND id = ? AND sent_at IS NULL', orderId, itemId));
  return !!changesOf(result);
}

export async function markOrderDeliveryItemSent(env, orderId, itemId) {
  await withTable(env, () => db(env).run('UPDATE order_delivery_items SET sent_at = ? WHERE order_id = ? AND id = ? AND sent_at IS NULL', nowIso(), orderId, itemId));
}

const MEDIA = {
  document: ['document', '📎 فایل'], photo: ['photo', '🖼 عکس'], video: ['video', '🎬 ویدیو'], audio: ['audio', '🎵 صوت'],
  voice: ['voice', '🎙 پیام صوتی'], animation: ['animation', '🎞 انیمیشن'], video_note: ['video_note', '📹 پیام ویدیویی'], sticker: ['sticker', '🌟 استیکر'],
};

function entities(value) {
  return Array.isArray(value) && value.length ? value : undefined;
}

function mediaContent(kind, value, msg) {
  if (!value || !value.file_id) return null;
  return {
    kind, file_id: value.file_id, file_name: value.file_name || null, file_size: value.file_size || null,
    mime_type: value.mime_type || null, duration: value.duration || null,
    caption: typeof msg.caption === 'string' ? msg.caption : null, caption_entities: entities(msg.caption_entities),
  };
}

export function parseOrderDeliveryMessage(msg = {}) {
  if (typeof msg.text === 'string' && msg.text.trim()) return { kind: 'text', text: msg.text, entities: entities(msg.entities) };
  for (const kind of Object.keys(MEDIA)) {
    const value = kind === 'photo' && Array.isArray(msg.photo) ? msg.photo[msg.photo.length - 1] : msg[kind];
    if (value) return mediaContent(kind, value, msg);
  }
  if (msg.contact && msg.contact.phone_number && msg.contact.first_name) return { kind: 'contact', ...msg.contact };
  if (msg.venue && msg.venue.location && msg.venue.title) return { kind: 'venue', ...msg.venue };
  if (msg.location && Number.isFinite(msg.location.latitude) && Number.isFinite(msg.location.longitude)) return { kind: 'location', ...msg.location };
  if (msg.dice && msg.dice.emoji) return { kind: 'dice', emoji: msg.dice.emoji };
  if (msg.poll || msg.game || msg.invoice || msg.story || msg.checklist) {
    if (msg.chat && msg.chat.id !== undefined && msg.message_id) return { kind: 'copy', chat_id: msg.chat.id, message_id: msg.message_id };
  }
  return null;
}

export function orderDeliveryItemLabel(item) {
  const c = item.content || {};
  if (item.kind === 'text') return `✉️ متن: ${cut(String(c.text || '').trim().replace(/\s+/g, ' '), 65)}`;
  if (MEDIA[item.kind]) {
    const label = MEDIA[item.kind][1];
    const detail = c.file_name || (c.caption ? String(c.caption).trim().replace(/\s+/g, ' ') : '');
    return `${label}${detail ? `: ${cut(detail, 55)}` : ''}`;
  }
  if (item.kind === 'contact') return `👤 مخاطب: ${cut([c.first_name, c.last_name].filter(Boolean).join(' '), 55)}`;
  if (item.kind === 'location') return '📍 موقعیت مکانی';
  if (item.kind === 'venue') return `📍 ${cut(c.title || 'مکان', 55)}`;
  if (item.kind === 'dice') return `${c.emoji || '🎲'} تاس`;
  return '📩 محتوای تلگرام';
}

function chunks(text, limit) {
  const out = [];
  let start = 0;
  while (start < text.length) {
    let end = Math.min(start + limit, text.length);
    if (end < text.length && /[\uD800-\uDBFF]/.test(text[end - 1]) && /[\uDC00-\uDFFF]/.test(text[end])) end--;
    if (end < text.length) {
      const newline = text.lastIndexOf('\n', end - 1);
      if (newline > start && newline - start >= limit / 2) end = newline + 1;
    }
    out.push({ text: text.slice(start, end), start, end });
    start = end;
  }
  return out;
}

function entityPart(entities, start, end) {
  if (!Array.isArray(entities)) return undefined;
  const parts = [];
  for (const entity of entities) {
    if (!entity || !Number.isInteger(entity.offset) || !Number.isInteger(entity.length) || entity.length <= 0) continue;
    const left = Math.max(start, entity.offset);
    const right = Math.min(end, entity.offset + entity.length);
    if (right > left) parts.push({ ...entity, offset: left - start, length: right - left });
  }
  return parts.length ? parts : undefined;
}

function textOptions(part, originalEntities, caption = false) {
  const partEntities = entityPart(originalEntities, part.start, part.end);
  if (!partEntities) return { text: esc(part.text), opts: {} };
  return { text: part.text, opts: { parse_mode: undefined, [caption ? 'caption_entities' : 'entities']: partEntities } };
}

function failed(result) { return result && result.ok === false; }

async function sendText(tg, chatId, text, originalEntities) {
  for (const part of chunks(text, 4000)) {
    const formatted = textOptions(part, originalEntities);
    if (failed(await tg.sendMessage(chatId, formatted.text, formatted.opts))) return false;
  }
  return true;
}

function call(tg, method, payload) {
  if (typeof tg.call === 'function') return tg.call(method, payload);
  if (method === 'copyMessage' && typeof tg.copyMessage === 'function') return tg.copyMessage(payload.chat_id, payload.from_chat_id, payload.message_id);
  if (method === 'sendContact' && typeof tg.sendContact === 'function') return tg.sendContact(payload.chat_id, payload.phone_number, payload.first_name, payload);
  if (method === 'sendLocation' && typeof tg.sendLocation === 'function') return tg.sendLocation(payload.chat_id, payload.latitude, payload.longitude, payload);
  if (method === 'sendVenue' && typeof tg.sendVenue === 'function') return tg.sendVenue(payload.chat_id, payload.latitude, payload.longitude, payload.title, payload.address, payload);
  if (method === 'sendDice' && typeof tg.sendDice === 'function') return tg.sendDice(payload.chat_id, payload.emoji, payload);
  return { ok: false, description: 'Unsupported Telegram method' };
}

export async function sendOrderDeliveryItem(tg, chatId, item) {
  const c = item.content || {};
  if (item.kind === 'text') return !!c.text && sendText(tg, chatId, String(c.text), c.entities);
  if (MEDIA[item.kind]) {
    if (!c.file_id) return false;
    const method = `send${MEDIA[item.kind][0].split('_').map((part) => part[0].toUpperCase() + part.slice(1)).join('')}`;
    const opts = {};
    let remainder = [];
    if (typeof c.caption === 'string' && c.caption && !['video_note', 'sticker'].includes(item.kind)) {
      const parts = chunks(c.caption, 1000);
      const first = parts.shift();
      if (first) {
        const formatted = textOptions(first, c.caption_entities, true);
        opts.caption = formatted.text;
        Object.assign(opts, formatted.opts);
      }
      remainder = parts;
    }
    const result = typeof tg[method] === 'function' ? await tg[method](chatId, c.file_id, opts) : await call(tg, method, { chat_id: chatId, [MEDIA[item.kind][0]]: c.file_id, ...opts });
    if (failed(result)) return false;
    for (const part of remainder) {
      const formatted = textOptions(part, c.caption_entities);
      if (failed(await tg.sendMessage(chatId, formatted.text, formatted.opts))) return false;
    }
    return true;
  }
  if (item.kind === 'contact') return !failed(await call(tg, 'sendContact', { chat_id: chatId, phone_number: c.phone_number, first_name: c.first_name, last_name: c.last_name, vcard: c.vcard }));
  if (item.kind === 'location') return !failed(await call(tg, 'sendLocation', { chat_id: chatId, latitude: c.latitude, longitude: c.longitude, horizontal_accuracy: c.horizontal_accuracy, heading: c.heading, proximity_alert_radius: c.proximity_alert_radius }));
  if (item.kind === 'venue') return !!c.location && !failed(await call(tg, 'sendVenue', { chat_id: chatId, latitude: c.location.latitude, longitude: c.location.longitude, title: c.title, address: c.address, foursquare_id: c.foursquare_id, foursquare_type: c.foursquare_type, google_place_id: c.google_place_id, google_place_type: c.google_place_type }));
  if (item.kind === 'dice') return !failed(await call(tg, 'sendDice', { chat_id: chatId, emoji: c.emoji }));
  if (item.kind === 'copy') return !failed(await call(tg, 'copyMessage', { chat_id: chatId, from_chat_id: c.chat_id, message_id: c.message_id }));
  return false;
}
