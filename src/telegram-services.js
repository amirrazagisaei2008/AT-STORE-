// ─────────────────────────────────────────────────────────────
// AT STORE — محصولات، قیمت‌ها و مشخصات خدمات تلگرام
// ─────────────────────────────────────────────────────────────

import { db, getSetting, setSetting } from './db.js';
import { esc, money, nowIso, num } from './util.js';

export const TELEGRAM_KINDS = {
  stars: { title: '⭐ استارز', icon: '⭐', price: 239691, sort: 1, description: 'خرید استارز تلگرام برای خودتان یا کاربر دیگر؛ حداقل ۵۰ استارز.' },
  premium: { title: '💎 پریمیوم', icon: '💎', price: 3861343, sort: 2, description: 'خرید اشتراک پریمیوم تلگرام با پلن‌های ۳، ۶ و ۱۲ ماه.' },
  gift: { title: '🎁 گیفت استارزی', icon: '🎁', price: 73143, sort: 3, description: 'ارسال گیفت استارزی تلگرام برای خودتان یا کاربر دیگر.' },
  reaction: { title: '🚀 ری‌اکشن استارزی', icon: '🚀', price: 5000, sort: 4, description: 'ثبت ری‌اکشن استارزی برای پست عمومی تلگرام؛ لینک پست و تعداد دلخواه.' },
  boost: { title: '🚀 پست تلگرام', icon: '🚀', price: 7114, sort: 5, description: 'بوست کانال عمومی تلگرام با جبران ریزش یا بدون تضمین؛ ۱ تا ۲۰٬۰۰۰ بوست.' },
};

export const PREMIUM_PLANS = [
  { key: '3', months: 3, label: '۳ ماه', price: 3861343 },
  { key: '6', months: 6, label: '۶ ماه', price: 7722686 },
  { key: '12', months: 12, label: '۱ سال (۱۲ ماه)', price: 15445372 },
];

export const BOOST_PLANS = [
  { key: '1', label: '۱ تا ۳ روز', price: 7114 },
  { key: '12', label: '۱۲ تا ۳۰ روز', price: 7114 },
  { key: '30', label: '۳۰ تا ۶۰ روز', price: 7114 },
  { key: '60', label: '۶۰ تا ۹۰ روز', price: 7114 },
];

export const DEFAULT_GIFTS = [
  { id: 'heart', title: 'قلب', icon: '❤️', stars: 15, price: 73143 },
  { id: 'gift', title: 'کادو', icon: '🎁', stars: 25, price: 121905 },
  { id: 'rose', title: 'گل رز', icon: '🌹', stars: 25, price: 121905 },
  { id: 'cake', title: 'کیک', icon: '🎂', stars: 50, price: 243810 },
  { id: 'flower', title: 'گل', icon: '🌷', stars: 50, price: 243810 },
  { id: 'bottle', title: 'بطری', icon: '🍾', stars: 50, price: 243810 },
  { id: 'rocket', title: 'سفینه', icon: '🚀', stars: 50, price: 243810 },
  { id: 'cup', title: 'جام', icon: '🏆', stars: 100, price: 487620 },
  { id: 'ring', title: 'حلقه', icon: '💍', stars: 100, price: 487620 },
  { id: 'diamond', title: 'الماس', icon: '💎', stars: 100, price: 487620 },
];

const TABLES = [
  `CREATE TABLE IF NOT EXISTS telegram_products (product_id INTEGER PRIMARY KEY, kind TEXT NOT NULL UNIQUE CHECK (kind IN ('stars','premium','gift','reaction','boost')))`,
  `CREATE TABLE IF NOT EXISTS telegram_prices (product_id INTEGER NOT NULL, option_key TEXT NOT NULL, price INTEGER NOT NULL CHECK (price > 0), PRIMARY KEY (product_id, option_key))`,
  `CREATE TABLE IF NOT EXISTS telegram_gifts (id TEXT PRIMARY KEY, title TEXT NOT NULL, icon TEXT NOT NULL DEFAULT '🎁', stars INTEGER NOT NULL CHECK (stars > 0), price INTEGER NOT NULL CHECK (price > 0), category TEXT NOT NULL DEFAULT 'regular' CHECK (category IN ('regular','seasonal')), is_active INTEGER NOT NULL DEFAULT 1, sort_order INTEGER NOT NULL DEFAULT 0)`,
];

function missingTable(error) {
  return /no such table/i.test(String(error && error.message || error));
}

async function read(env, sql, ...args) {
  try { return await db(env).first(sql, ...args); }
  catch (error) { if (missingTable(error)) return null; throw error; }
}

export async function ensureTelegramTables(env) {
  const tables = await db(env).all("SELECT name FROM sqlite_master WHERE type = 'table' AND name IN ('telegram_products','telegram_prices','telegram_gifts')");
  if (tables.length !== TABLES.length) for (const sql of TABLES) await db(env).run(sql);
  const count = await db(env).first("SELECT COUNT(*) AS c FROM telegram_gifts WHERE category = 'regular'");
  if (Number(count && count.c) < DEFAULT_GIFTS.length) {
    for (const [i, gift] of DEFAULT_GIFTS.entries()) {
      await db(env).run(
        `INSERT INTO telegram_gifts (id, title, icon, stars, price, category, sort_order) VALUES (?, ?, ?, ?, ?, 'regular', ?)
         ON CONFLICT(id) DO NOTHING`, gift.id, gift.title, gift.icon, gift.stars, gift.price, i
      );
    }
  }
}

export function validTelegramKind(kind) {
  return Object.prototype.hasOwnProperty.call(TELEGRAM_KINDS, kind);
}

function normalize(value) {
  return String(value || '').toLowerCase().replace(/ي/g, 'ی').replace(/ك/g, 'ک').replace(/[\u200c\u200d]/g, ' ').replace(/[^\p{L}\p{N}]+/gu, ' ').replace(/\s+/g, ' ').trim();
}

export function inferTelegramKind(title) {
  const text = normalize(title);
  if (/ری\s*اکشن|reaction/.test(text)) return 'reaction';
  if (/گیفت|gift/.test(text)) return 'gift';
  if (/پریمیوم|premium/.test(text)) return 'premium';
  if (/بوست|boost|پست/.test(text)) return 'boost';
  if (/استارز|stars/.test(text)) return 'stars';
  return null;
}

export async function getTelegramKind(env, product) {
  if (!product) return null;
  const row = await read(env, 'SELECT kind FROM telegram_products WHERE product_id = ?', product.id);
  if (row && validTelegramKind(row.kind)) return row.kind;
  return inferTelegramKind(product.title);
}

export async function getTelegramProduct(env, kind) {
  if (!validTelegramKind(kind)) return null;
  return await read(env, 'SELECT p.* FROM telegram_products t JOIN products p ON p.id = t.product_id WHERE t.kind = ?', kind);
}

export async function registerTelegramProduct(env, productId, kind) {
  if (!productId || !validTelegramKind(kind)) return false;
  await ensureTelegramTables(env);
  const current = await read(env, 'SELECT product_id FROM telegram_products WHERE kind = ?', kind);
  if (current && Number(current.product_id) !== Number(productId)) return false;
  await db(env).run('INSERT INTO telegram_products (product_id, kind) VALUES (?, ?) ON CONFLICT(product_id) DO UPDATE SET kind = excluded.kind', productId, kind);
  return true;
}

export async function ensureTelegramCatalog(env, categoryId) {
  await ensureTelegramTables(env);
  const existing = await db(env).all('SELECT * FROM products WHERE category_id = ? ORDER BY id', categoryId);
  if ((await getSetting(env, 'telegram_catalog_seeded', '')) === '1') {
    const mapped = await db(env).all('SELECT t.kind FROM telegram_products t JOIN products p ON p.id = t.product_id');
    const known = new Set(mapped.map((row) => row.kind));
    for (const product of existing) {
      const kind = inferTelegramKind(product.title);
      if (kind && !known.has(kind)) {
        await registerTelegramProduct(env, product.id, kind);
        known.add(kind);
      }
    }
    return;
  }
  for (const [kind, item] of Object.entries(TELEGRAM_KINDS)) {
    let product = await getTelegramProduct(env, kind);
    if (!product) product = existing.find((p) => inferTelegramKind(p.title) === kind);
    if (product) {
      await registerTelegramProduct(env, product.id, kind);
    } else {
      const result = await db(env).run(
        `INSERT INTO products (category_id, title, description, price, sort_order, is_active, created_at)
         VALUES (?, ?, ?, ?, ?, 1, ?)`, categoryId, item.title, item.description, item.price, item.sort, nowIso()
      );
      const id = result && result.meta && Number(result.meta.last_row_id);
      if (id) await registerTelegramProduct(env, id, kind);
    }
  }
  await setSetting(env, 'telegram_catalog_seeded', '1');
}

export async function createTelegramProduct(env, kind, categoryId) {
  if (!validTelegramKind(kind)) return null;
  const existing = await getTelegramProduct(env, kind);
  if (existing) return existing;
  const item = TELEGRAM_KINDS[kind];
  const result = await db(env).run(
    'INSERT INTO products (category_id, title, description, price, sort_order, is_active, created_at) VALUES (?, ?, ?, ?, ?, 1, ?)',
    categoryId, item.title, item.description, item.price, item.sort, nowIso()
  );
  const id = result && result.meta && Number(result.meta.last_row_id);
  if (!id) return null;
  await registerTelegramProduct(env, id, kind);
  return db(env).first('SELECT * FROM products WHERE id = ?', id);
}

export async function deleteTelegramProduct(env, productId) {
  await ensureTelegramTables(env);
  await db(env).run('DELETE FROM telegram_prices WHERE product_id = ?', productId);
  await db(env).run('DELETE FROM telegram_products WHERE product_id = ?', productId);
  try { await db(env).run("DELETE FROM service_flows WHERE scope = 'product' AND entity_id = ?", productId); }
  catch (error) { if (!missingTable(error)) throw error; }
  try { await db(env).run('DELETE FROM service_purchase_drafts WHERE product_id = ?', productId); }
  catch (error) { if (!missingTable(error)) throw error; }
}

export async function getTelegramPrice(env, product, key) {
  const row = await read(env, 'SELECT price FROM telegram_prices WHERE product_id = ? AND option_key = ?', product.id, key);
  if (row) return Number(row.price);
  if (key === 'premium:3' || key === 'boost:1') return Number(product.price) || 0;
  const plan = key.startsWith('premium:') ? PREMIUM_PLANS.find((p) => `premium:${p.key}` === key) : BOOST_PLANS.find((p) => `boost:${p.key}` === key);
  if (plan) return plan.price;
  if (key === 'boost:n') return TELEGRAM_KINDS.boost.price;
  return 0;
}

export async function saveTelegramPrice(env, product, key, price) {
  if (!Number.isSafeInteger(price) || price <= 0) return false;
  const kind = await getTelegramKind(env, product);
  const allowed = kind === 'premium' ? PREMIUM_PLANS.some((p) => key === `premium:${p.key}`) : kind === 'boost' ? key === 'boost:n' || BOOST_PLANS.some((p) => key === `boost:${p.key}`) : false;
  if (!allowed) return false;
  await ensureTelegramTables(env);
  await db(env).run('INSERT INTO telegram_prices (product_id, option_key, price) VALUES (?, ?, ?) ON CONFLICT(product_id, option_key) DO UPDATE SET price = excluded.price', product.id, key, price);
  if (key === 'premium:3' || key === 'boost:1') await db(env).run('UPDATE products SET price = ? WHERE id = ?', price, product.id);
  return true;
}

export async function syncTelegramBasePrice(env, product, price) {
  if (!Number.isSafeInteger(price) || price < 0) return false;
  const kind = await getTelegramKind(env, product);
  if (!kind || !price) return true;
  if (kind === 'premium') return saveTelegramPrice(env, product, 'premium:3', price);
  if (kind === 'boost') return saveTelegramPrice(env, product, 'boost:1', price);
  if (kind === 'gift') return saveTelegramGiftField(env, 'heart', 'price', price);
  return true;
}

export async function getTelegramGifts(env, category = 'regular', activeOnly = true) {
  const sql = `SELECT * FROM telegram_gifts WHERE category = ?${activeOnly ? ' AND is_active = 1' : ''} ORDER BY sort_order, rowid`;
  let rows;
  try { rows = await db(env).all(sql, category); }
  catch (error) {
    if (!missingTable(error)) throw error;
    await ensureTelegramTables(env);
    rows = await db(env).all(sql, category);
  }
  return rows.map((row) => ({ ...row, stars: Number(row.stars), price: Number(row.price), is_active: Number(row.is_active) }));
}

export async function getTelegramGift(env, id) {
  if (!id) return null;
  let row;
  try { row = await db(env).first('SELECT * FROM telegram_gifts WHERE id = ?', id); }
  catch (error) {
    if (!missingTable(error)) throw error;
    await ensureTelegramTables(env);
    row = await db(env).first('SELECT * FROM telegram_gifts WHERE id = ?', id);
  }
  return row ? { ...row, stars: Number(row.stars), price: Number(row.price), is_active: Number(row.is_active) } : null;
}

export async function saveTelegramGiftField(env, id, field, value) {
  if (!['title', 'icon', 'stars', 'price'].includes(field)) return false;
  const gift = await getTelegramGift(env, id);
  if (!gift) return false;
  if (field === 'title' || field === 'icon') {
    value = String(value || '').trim();
    if (!value || value.length > (field === 'title' ? 60 : 12)) return false;
  } else if (!Number.isSafeInteger(value) || value <= 0) return false;
  await db(env).run(`UPDATE telegram_gifts SET ${field} = ? WHERE id = ?`, value, id);
  if (id === 'heart' && field === 'price') {
    const product = await getTelegramProduct(env, 'gift');
    if (product) await db(env).run('UPDATE products SET price = ? WHERE id = ?', value, product.id);
  }
  return true;
}

export async function addTelegramGift(env, title, stars, price, icon = '🎁') {
  title = String(title || '').trim();
  icon = String(icon || '').trim() || '🎁';
  if (!title || title.length > 60 || icon.length > 12 || !Number.isSafeInteger(stars) || stars <= 0 || !Number.isSafeInteger(price) || price <= 0) return null;
  await ensureTelegramTables(env);
  const id = `s${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
  await db(env).run('INSERT INTO telegram_gifts (id, title, icon, stars, price, category, sort_order) VALUES (?, ?, ?, ?, ?, ?, ?)', id, title, icon, stars, price, 'seasonal', 100);
  return id;
}

export async function toggleTelegramGift(env, id) {
  if (!id) return false;
  await db(env).run('UPDATE telegram_gifts SET is_active = CASE is_active WHEN 1 THEN 0 ELSE 1 END WHERE id = ?', id);
  return true;
}

function safeQuantity(value, min = 1, max = Number.MAX_SAFE_INTEGER) {
  if (typeof value !== 'number' && typeof value !== 'string') return null;
  if (!Number.isSafeInteger(Number(value)) || Number(value) < min || Number(value) > max) return null;
  return Number(value);
}

export function telegramQuantity(value, min = 1, max = Number.MAX_SAFE_INTEGER) {
  const normalized = String(value ?? '').trim().replace(/[۰-۹]/g, (d) => String('۰۱۲۳۴۵۶۷۸۹'.indexOf(d))).replace(/[٠-٩]/g, (d) => String('٠١٢٣٤٥٦٧٨٩'.indexOf(d))).replace(/[,٬\s\u200c]/g, '');
  if (!/^\d+$/.test(normalized)) return null;
  return safeQuantity(normalized, min, max);
}

export function telegramUsername(value) {
  const text = String(value || '').trim();
  if (!/^[A-Za-z0-9_]{5,32}$/.test(text)) return null;
  return text;
}

export function telegramPublicLink(value, post = false) {
  let text = String(value || '').trim();
  if (/^@/.test(text)) text = text.slice(1);
  if (/^(?:https?:\/\/)?(?:www\.)?(?:t\.me|telegram\.me)\//i.test(text)) {
    text = text.replace(/^(?:https?:\/\/)?(?:www\.)?(?:t\.me|telegram\.me)\//i, '').split(/[?#]/)[0];
  } else if (/^[a-z]+:\/\//i.test(text) || /[?#]/.test(text)) return null;
  if (post) {
    const match = text.match(/^([A-Za-z0-9_]{5,32})\/(\d+)$/);
    if (!match || !Number.isSafeInteger(Number(match[2])) || Number(match[2]) <= 0) return null;
    return `https://t.me/${match[1]}/${Number(match[2])}`;
  }
  if (!/^[A-Za-z0-9_]{5,32}$/.test(text) || /^(joinchat|c)$/i.test(text)) return null;
  return `https://t.me/${text}`;
}

export function telegramTrackingCode() {
  const bytes = new Uint32Array(1);
  if (globalThis.crypto && typeof globalThis.crypto.getRandomValues === 'function') globalThis.crypto.getRandomValues(bytes);
  else bytes[0] = Math.floor(Math.random() * 4294967296);
  return String(1000000 + (bytes[0] % 9000000));
}

export async function uniqueTelegramTrackingCode(env) {
  for (let i = 0; i < 5; i++) {
    const code = telegramTrackingCode();
    const row = await read(env, `SELECT 1 AS found FROM service_purchase_drafts WHERE json_extract(selection, '$.tracking_code') = ? UNION ALL SELECT 1 FROM order_service_selections WHERE json_extract(selection, '$.tracking_code') = ? LIMIT 1`, code, code);
    if (!row) return code;
  }
  return `${telegramTrackingCode()}${Date.now().toString().slice(-3)}`;
}

export function telegramSelectionComplete(kind, selection) {
  if (!selection || selection.service_type !== 'telegram' || selection.kind !== kind) return false;
  const recipient = selection.recipient_type === 'self' || (selection.recipient_type === 'other' && !!telegramUsername(selection.recipient));
  if (kind === 'stars') return safeQuantity(selection.quantity, 50) !== null && recipient;
  if (kind === 'premium') return PREMIUM_PLANS.some((p) => p.key === String(selection.months)) && recipient;
  if (kind === 'gift') return !!selection.gift_id && safeQuantity(selection.quantity) !== null && recipient;
  if (kind === 'boost') return !!telegramPublicLink(selection.target) && safeQuantity(selection.quantity, 1, 20000) !== null && (selection.guarantee === 'no' || (selection.guarantee === 'yes' && BOOST_PLANS.some((p) => p.key === selection.range)));
  if (kind === 'reaction') return !!telegramPublicLink(selection.target, true) && safeQuantity(selection.quantity) !== null;
  return false;
}

export async function telegramQuote(env, product, kind, selection) {
  if (!validTelegramKind(kind) || !telegramSelectionComplete(kind, selection)) return null;
  let price = 0;
  if (kind === 'stars') price = Math.round(Number(product.price) * Number(selection.quantity) / 50);
  if (kind === 'premium') price = await getTelegramPrice(env, product, `premium:${selection.months}`);
  if (kind === 'gift') {
    const gift = await getTelegramGift(env, selection.gift_id);
    if (!gift || !gift.is_active) return null;
    price = gift.price * Number(selection.quantity);
  }
  if (kind === 'boost') price = (await getTelegramPrice(env, product, selection.guarantee === 'yes' ? `boost:${selection.range}` : 'boost:n')) * Number(selection.quantity);
  if (kind === 'reaction') price = Number(product.price) * Number(selection.quantity);
  return Number.isSafeInteger(price) && price > 0 ? price : null;
}

export function telegramSelectionText(selection) {
  if (!selection || !validTelegramKind(selection.kind)) return '';
  const lines = [];
  if (selection.tracking_code) lines.push(`🔢 کد پیگیری: <code>${esc(selection.tracking_code)}</code>`);
  const recipient = selection.recipient_type === 'self' ? `برای خودم${selection.recipient ? ` (@${esc(selection.recipient)})` : ` (شناسه: ${esc(selection.recipient_user_id || '')})`}` : selection.recipient ? `@${esc(selection.recipient)}` : '';
  if (selection.kind === 'stars') lines.push(`⭐ تعداد استارز: <b>${num(selection.quantity)}</b>`);
  if (selection.kind === 'premium') {
    const plan = PREMIUM_PLANS.find((p) => p.key === String(selection.months));
    if (plan) lines.push(`💎 پلن: <b>${esc(plan.label)}</b>`);
  }
  if (selection.kind === 'gift') {
    const gift = selection.gift_title ? { title: selection.gift_title, icon: selection.gift_icon || '🎁', stars: selection.gift_stars } : DEFAULT_GIFTS.find((item) => item.id === selection.gift_id);
    if (gift) lines.push(`🎁 گیفت: <b>${esc(gift.icon)} ${esc(gift.title)} (${num(gift.stars)} ⭐)</b>`);
    else if (selection.gift_id) lines.push(`🎁 گیفت: <b>${esc(selection.gift_id)}</b>`);
    lines.push(`🔢 تعداد: <b>${num(selection.quantity || 1)}</b>`);
  }
  if (selection.kind === 'boost') {
    const plan = BOOST_PLANS.find((p) => p.key === selection.range);
    lines.push(`🚀 تعداد بوست: <b>${num(selection.quantity)}</b>`);
    lines.push(`🛡 تضمین: <b>${selection.guarantee === 'yes' ? 'با جبران ریزش (تضمینی)' : 'بدون جبران ریزش (بدون تضمین)'}</b>`);
    if (selection.guarantee === 'yes' && plan) lines.push(`📅 بازه: <b>${esc(plan.label)}</b>`);
    if (selection.target) lines.push(`🔗 لینک کانال: <b>${esc(selection.target)}</b>`);
  }
  if (selection.kind === 'reaction') {
    lines.push(`🚀 تعداد ری‌اکشن: <b>${num(selection.quantity)}</b>`);
    if (selection.target) lines.push(`🔗 لینک پست: <b>${esc(selection.target)}</b>`);
    lines.push(`✨ ری‌اکشن: <b>${esc(selection.emoji || '⭐')}</b>`);
  }
  if (recipient) lines.push(`👤 گیرنده: <b>${recipient}</b>`);
  if (selection.kind === 'gift') {
    lines.push(`🔒 گیفت مخفی: <b>${selection.gift_hidden === false ? 'خیر' : 'بله'}</b>`);
    lines.push(`💬 پیام گیفت: <b>${selection.gift_message ? esc(selection.gift_message) : 'خیر'}</b>`);
    lines.push(`⏰ زمان ارسال: <b>${selection.gift_time ? esc(selection.gift_time) : 'آنی'}</b>`);
  }
  return lines.join('\n');
}

export async function telegramStartingPrice(env, product, kind) {
  if (kind === 'stars' || kind === 'reaction') return Number(product.price) || 0;
  if (kind === 'gift') {
    const gifts = [...await getTelegramGifts(env, 'regular'), ...await getTelegramGifts(env, 'seasonal')];
    return gifts.length ? Math.min(...gifts.map((g) => g.price)) : 0;
  }
  if (kind === 'premium' || kind === 'boost') {
    const keys = kind === 'premium' ? PREMIUM_PLANS.map((p) => `premium:${p.key}`) : [...BOOST_PLANS.map((p) => `boost:${p.key}`), 'boost:n'];
    const prices = (await Promise.all(keys.map((key) => getTelegramPrice(env, product, key)))).filter((price) => price > 0);
    return prices.length ? Math.min(...prices) : 0;
  }
  return Number(product.price) || 0;
}

export function telegramPriceLabel(kind) {
  if (kind === 'stars') return 'قیمت ۵۰ استارز';
  if (kind === 'reaction') return 'قیمت هر ری‌اکشن';
  if (kind === 'boost') return 'قیمت هر بوست (تضمینی ۱ تا ۳ روز)';
  if (kind === 'gift') return 'قیمت گیفت قلب';
  if (kind === 'premium') return 'قیمت پلن ۳ ماه';
  return 'قیمت';
}

export function telegramOptionLabel(kind, key) {
  if (kind === 'premium') return (PREMIUM_PLANS.find((p) => `premium:${p.key}` === key) || {}).label || key;
  if (kind === 'boost') return key === 'boost:n' ? 'بدون جبران ریزش (بدون تضمین)' : (BOOST_PLANS.find((p) => `boost:${p.key}` === key) || {}).label || key;
  return key;
}

export function telegramGiftLabel(gift) {
  return `${gift.icon} ${gift.title} (${num(gift.stars)} ⭐)`;
}

export function telegramGiftAdminLabel(gift) {
  return `${gift.icon} ${gift.title} (${num(gift.stars)} ⭐) — ${money(gift.price)}${gift.is_active ? '' : ' (غیرفعال)'}`;
}
