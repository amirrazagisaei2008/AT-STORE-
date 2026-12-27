// ─────────────────────────────────────────────────────────────
// AT STORE — مسیرهای خرید خدمات و پلن‌های VPN
// ─────────────────────────────────────────────────────────────

import { db, getSetting, setSetting, lastIdOf } from './db.js';
import { esc, money, nowIso, num } from './util.js';
import { ensureTelegramCatalog, getTelegramKind, getTelegramProduct, getTelegramGift, getStarsUnitHundredths, telegramQuantity, telegramQuote, telegramSelectionComplete, telegramSelectionText, uniqueTelegramTrackingCode, TELEGRAM_KINDS } from './telegram-services.js';

export const SERVICE_TYPES = {
  standard: { label: 'محصول معمولی', icon: '📦' },
  vpn: { label: 'VPN', icon: '🌐' },
  virtual_number: { label: 'خدمات شماره مجازی', icon: '📱' },
  telegram: { label: 'خدمات تلگرام', icon: '💬' },
};

export const DEFAULT_SERVICE_CATEGORIES = [
  { type: 'vpn', title: 'فروش VPN', emoji: '🌐', sort: -3, aliases: ['vpn', 'فروش vpn', 'خرید vpn', 'وی پی ان', 'ویپیان'] },
  { type: 'telegram', title: 'خدمات تلگرام', emoji: '💬', sort: -2, aliases: ['telegram', 'تلگرام', 'خدمات تلگرام'] },
  { type: 'virtual_number', title: 'خدمات شماره مجازی', emoji: '📱', sort: -1, aliases: ['virtual number', 'شماره مجازی', 'خدمات شماره مجازی'] },
];

export const VPN_SERVER_DEFAULTS = { min_volume_gb: 10, max_volume_gb: 1000, min_duration_days: 1, max_duration_days: 30 };
export const VIRTUAL_NUMBER_COUNTRIES = [
  { key: 'de', name: 'آلمان', label: '🇩🇪 آلمان' }, { key: 'us', name: 'آمریکا', label: '🇺🇸 آمریکا' },
  { key: 'gb', name: 'بریتانیا', label: '🇬🇧 بریتانیا' }, { key: 'ca', name: 'کانادا', label: '🇨🇦 کانادا' },
  { key: 'fr', name: 'فرانسه', label: '🇫🇷 فرانسه' }, { key: 'tr', name: 'ترکیه', label: '🇹🇷 ترکیه' },
  { key: 'ru', name: 'روسیه', label: '🇷🇺 روسیه' }, { key: 'in', name: 'هند', label: '🇮🇳 هند' },
];

export const DEFAULT_VIRTUAL_NUMBER_PRODUCTS = [
  { code: 'us', title: 'شماره مجازی آمریکا', price: 120000, sort: 1,
    description: 'شماره مجازی مخصوص آمریکا؛ تعداد را هنگام خرید انتخاب کنید.' },
];

export function virtualNumberCountry(value) {
  const text = String(value ?? '').trim();
  return text && text.length <= 200 && /\p{L}/u.test(text) ? text : null;
}

export function inferVirtualNumberProductCountry(title) {
  const text = normalize(title).replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
  const service = '(?:خدمات\\s+)?(?:شماره\\s*(?:مجازی|موقت)|سیم\\s*مجازی|virtual\\s*(?:number|sim))';
  const usa = '(?:آمریکا|امریکا|ایالات\\s*متحده(?:\\s*آمریکا)?|usa|us|united\\s*states(?:\\s*of\\s*america)?)';
  return new RegExp(`^(?:${service}\\s*(?:کشور\\s*)?${usa}|${usa}\\s*${service})$`, 'u').test(text) ? 'us' : null;
}

export function virtualNumberQuantity(value) {
  return telegramQuantity(value, 1);
}

export function virtualNumberTotal(unitPrice, quantity) {
  const price = Number(unitPrice);
  const count = virtualNumberQuantity(quantity);
  if (!Number.isSafeInteger(price) || price < 0 || count === null) return null;
  const total = price * count;
  return Number.isSafeInteger(total) ? total : null;
}

export function validServiceType(type) {
  return Object.prototype.hasOwnProperty.call(SERVICE_TYPES, type);
}

function normalize(value) {
  return String(value || '')
    .toLowerCase()
    .replace(/ي/g, 'ی')
    .replace(/ك/g, 'ک')
    .replace(/[\u200c\u200d]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function inferServiceType(productTitle = '', categoryTitle = '') {
  const text = normalize(`${productTitle} ${categoryTitle}`);
  if (/vpn|v2ray|وی\s*پی\s*ان|فیلترشکن/.test(text)) return 'vpn';
  if (/virtual\s*(number|sim)|شماره\s*(مجازی|موقت)|سیم\s*مجازی/.test(text)) return 'virtual_number';
  if (/telegram|تلگرام/.test(text)) return 'telegram';
  return 'standard';
}

function missingTable(error) {
  return /no such table/i.test(String(error && error.message || error));
}

async function read(env, sql, ...args) {
  try {
    return await db(env).first(sql, ...args);
  } catch (error) {
    if (missingTable(error)) return null;
    throw error;
  }
}

async function readAll(env, sql, ...args) {
  try {
    return await db(env).all(sql, ...args);
  } catch (error) {
    if (missingTable(error)) return [];
    throw error;
  }
}

export async function ensureServiceCategories(env, types = null) {
  const d = db(env);
  const categories = await d.all('SELECT * FROM categories ORDER BY sort_order, id');
  const ids = {};
  for (const item of DEFAULT_SERVICE_CATEGORIES.filter((entry) => !types || types.includes(entry.type))) {
    const aliases = [item.title, ...item.aliases].map(normalize);
    let category = categories.find((c) => aliases.includes(normalize(c.title)));
    if (!category) {
      await d.run(
        `INSERT INTO categories (title, emoji, sort_order, is_active, created_at)
         SELECT ?, ?, ?, 1, ? WHERE NOT EXISTS (SELECT 1 FROM categories WHERE lower(trim(title)) = lower(trim(?)))`,
        item.title, item.emoji, item.sort, nowIso(), item.title
      );
      category = await d.first('SELECT * FROM categories WHERE lower(trim(title)) = lower(trim(?)) ORDER BY id LIMIT 1', item.title);
      if (category) categories.push(category);
    }
    if (category) ids[item.type] = category.id;
  }
  return ids;
}

export async function ensureTelegramProducts(env) {
  const ids = await ensureServiceCategories(env, ['telegram']);
  await ensureTelegramCatalog(env, ids.telegram);
  for (const kind of Object.keys(TELEGRAM_KINDS)) {
    const product = await getTelegramProduct(env, kind);
    if (product && !(await getServiceOverride(env, 'product', product.id))) await setServiceOverride(env, 'product', product.id, 'telegram');
  }
  return ids.telegram;
}

async function ensureVirtualNumberTable(env) {
  await db(env).run(`CREATE TABLE IF NOT EXISTS virtual_number_products (
    product_id INTEGER PRIMARY KEY, country_code TEXT NOT NULL UNIQUE
  )`);
}

export async function getVirtualNumberProduct(env, code) {
  return read(env, 'SELECT p.* FROM virtual_number_products v JOIN products p ON p.id = v.product_id WHERE v.country_code = ?', code);
}

async function registerVirtualNumberProduct(env, productId, code) {
  const current = await read(env, 'SELECT product_id FROM virtual_number_products WHERE country_code = ?', code);
  if (current && Number(current.product_id) !== Number(productId)) {
    const existing = await read(env, 'SELECT id FROM products WHERE id = ?', current.product_id);
    if (existing) return false;
    await db(env).run('DELETE FROM virtual_number_products WHERE country_code = ?', code);
  }
  await db(env).run('INSERT INTO virtual_number_products (product_id, country_code) VALUES (?, ?) ON CONFLICT(product_id) DO UPDATE SET country_code = excluded.country_code', productId, code);
  return true;
}

export async function getVirtualNumberCountry(env, product) {
  if (!product) return null;
  const row = await read(env, 'SELECT country_code FROM virtual_number_products WHERE product_id = ?', product.id);
  const code = row ? row.country_code : inferVirtualNumberProductCountry(product.title);
  const country = VIRTUAL_NUMBER_COUNTRIES.find((entry) => entry.key === code);
  return country ? country.name : null;
}

export async function ensureVirtualNumberProducts(env) {
  const ids = await ensureServiceCategories(env, ['virtual_number']);
  const categoryId = ids.virtual_number;
  await ensureVirtualNumberTable(env);
  for (const item of DEFAULT_VIRTUAL_NUMBER_PRODUCTS) {
    const marker = `virtual_number_catalog_seeded:${item.code}`;
    const seeded = (await getSetting(env, marker, '')) === '1';
    let product = await getVirtualNumberProduct(env, item.code);
    const mapped = !!product;
    if (!product) {
      const existing = await db(env).all('SELECT * FROM products WHERE category_id = ? ORDER BY id', categoryId);
      product = existing.find((entry) => inferVirtualNumberProductCountry(entry.title) === item.code);
    }
    if (!product && !seeded) {
      await db(env).run(
        `INSERT INTO products (category_id, title, description, price, sort_order, is_active, created_at)
         SELECT ?, ?, ?, ?, ?, 1, ? WHERE NOT EXISTS (SELECT 1 FROM products WHERE category_id = ? AND title = ?)`,
        categoryId, item.title, item.description, item.price, item.sort, nowIso(), categoryId, item.title
      );
      product = await db(env).first('SELECT * FROM products WHERE category_id = ? AND title = ? ORDER BY id LIMIT 1', categoryId, item.title);
    }
    if (product) {
      if (!mapped && !(await registerVirtualNumberProduct(env, product.id, item.code))) continue;
      if (!seeded && Number(product.price) !== item.price) await db(env).run('UPDATE products SET price = ? WHERE id = ?', item.price, product.id);
      if (!(await getServiceOverride(env, 'product', product.id))) await setServiceOverride(env, 'product', product.id, 'virtual_number');
      if (!seeded) await setSetting(env, marker, '1');
    }
  }
  return categoryId;
}

export async function ensureServiceProducts(env) {
  const telegram = await ensureTelegramProducts(env);
  const virtualNumber = await ensureVirtualNumberProducts(env);
  return { telegram, virtual_number: virtualNumber };
}

export async function deleteVirtualNumberProduct(env, productId) {
  if (!productId) return;
  for (const [sql, args] of [
    ['DELETE FROM virtual_number_products WHERE product_id = ?', [productId]],
    ['DELETE FROM service_purchase_drafts WHERE product_id = ?', [productId]],
    ["DELETE FROM service_flows WHERE scope = 'product' AND entity_id = ?", [productId]],
  ]) {
    try { await db(env).run(sql, ...args); }
    catch (error) { if (!missingTable(error)) throw error; }
  }
}

export async function getServiceOverride(env, scope, id) {
  if (!id || !['product', 'category'].includes(scope)) return null;
  const row = await read(env, 'SELECT service_type FROM service_flows WHERE scope = ? AND entity_id = ?', scope, id);
  return row && validServiceType(row.service_type) ? row.service_type : null;
}

async function ensureServiceFlowsTable(env) {
  await db(env).run(`CREATE TABLE IF NOT EXISTS service_flows (
    scope TEXT NOT NULL CHECK (scope IN ('product', 'category')),
    entity_id INTEGER NOT NULL,
    service_type TEXT NOT NULL CHECK (service_type IN ('standard', 'vpn', 'virtual_number', 'telegram')),
    PRIMARY KEY (scope, entity_id)
  )`);
}

export async function setServiceOverride(env, scope, id, type) {
  if (!id || !['product', 'category'].includes(scope)) return false;
  if (type === 'auto') {
    try { await db(env).run('DELETE FROM service_flows WHERE scope = ? AND entity_id = ?', scope, id); }
    catch (error) { if (!missingTable(error)) throw error; }
    return true;
  }
  if (!validServiceType(type)) return false;
  try {
    await db(env).run(
      `INSERT INTO service_flows (scope, entity_id, service_type) VALUES (?, ?, ?)
       ON CONFLICT(scope, entity_id) DO UPDATE SET service_type = excluded.service_type`,
      scope, id, type
    );
  } catch (error) {
    if (!missingTable(error)) throw error;
    await ensureServiceFlowsTable(env);
    await db(env).run(
      `INSERT INTO service_flows (scope, entity_id, service_type) VALUES (?, ?, ?)
       ON CONFLICT(scope, entity_id) DO UPDATE SET service_type = excluded.service_type`,
      scope, id, type
    );
  }
  return true;
}

export async function getCategoryServiceType(env, category) {
  if (!category) return 'standard';
  return (await getServiceOverride(env, 'category', category.id)) || inferServiceType(category.title);
}

export async function getProductServiceType(env, product) {
  if (!product) return 'standard';
  const override = await getServiceOverride(env, 'product', product.id);
  if (override) return override;
  const category = product.category_id
    ? await read(env, 'SELECT id, title FROM categories WHERE id = ?', product.category_id)
    : null;
  const categoryOverride = category ? await getServiceOverride(env, 'category', category.id) : null;
  if (categoryOverride) return categoryOverride;
  return inferServiceType(product.title, category && category.title);
}

export async function getVpnPlans(env, productId) {
  const rows = await readAll(
    env,
    'SELECT * FROM vpn_plans WHERE product_id = ? AND is_active = 1 ORDER BY volume_gb, duration_days, price, id',
    productId
  );
  return rows.map((row) => ({ ...row, volume_gb: Number(row.volume_gb), duration_days: Number(row.duration_days), price: Number(row.price) }));
}

export async function getVpnPlan(env, productId, planId) {
  if (!planId) return null;
  const row = await read(env, 'SELECT * FROM vpn_plans WHERE id = ? AND product_id = ? AND is_active = 1', planId, productId);
  if (!row) return null;
  return { ...row, volume_gb: Number(row.volume_gb), duration_days: Number(row.duration_days), price: Number(row.price) };
}

async function ensureVpnPlansTable(env) {
  await db(env).run(`CREATE TABLE IF NOT EXISTS vpn_plans (
    id INTEGER PRIMARY KEY AUTOINCREMENT, product_id INTEGER NOT NULL,
    volume_gb INTEGER NOT NULL CHECK (volume_gb >= 0), duration_days INTEGER NOT NULL CHECK (duration_days > 0),
    price INTEGER NOT NULL CHECK (price >= 0), is_active INTEGER NOT NULL DEFAULT 1, created_at TEXT NOT NULL,
    UNIQUE (product_id, volume_gb, duration_days)
  )`);
  await db(env).run('CREATE INDEX IF NOT EXISTS idx_vpn_plans_product ON vpn_plans(product_id, is_active)');
}

export async function saveVpnPlan(env, productId, volumeGb, durationDays, price) {
  if (!Number.isInteger(volumeGb) || volumeGb < 0 || !Number.isInteger(durationDays) || durationDays <= 0 || !Number.isInteger(price) || price < 0) return false;
  const sql = `INSERT INTO vpn_plans (product_id, volume_gb, duration_days, price, is_active, created_at) VALUES (?, ?, ?, ?, 1, ?)
     ON CONFLICT(product_id, volume_gb, duration_days) DO UPDATE SET price = excluded.price, is_active = 1`;
  try { await db(env).run(sql, productId, volumeGb, durationDays, price, nowIso()); }
  catch (error) {
    if (!missingTable(error)) throw error;
    await ensureVpnPlansTable(env);
    await db(env).run(sql, productId, volumeGb, durationDays, price, nowIso());
  }
  return true;
}

export async function deleteVpnPlan(env, productId, planId) {
  await db(env).run('DELETE FROM vpn_plans WHERE id = ? AND product_id = ?', planId, productId);
}

async function ensureVpnPricingTable(env) {
  await db(env).run(`CREATE TABLE IF NOT EXISTS vpn_pricing (
    product_id INTEGER PRIMARY KEY,
    min_volume_gb INTEGER NOT NULL CHECK (min_volume_gb > 0),
    max_volume_gb INTEGER NOT NULL CHECK (max_volume_gb >= min_volume_gb),
    min_duration_days INTEGER NOT NULL CHECK (min_duration_days > 0),
    max_duration_days INTEGER NOT NULL CHECK (max_duration_days >= min_duration_days),
    price_per_gb INTEGER NOT NULL CHECK (price_per_gb > 0),
    updated_at TEXT NOT NULL
  )`);
}

async function ensureVpnServerTable(env) {
  await db(env).run(`CREATE TABLE IF NOT EXISTS vpn_servers (
    product_id INTEGER PRIMARY KEY,
    dedicated INTEGER NOT NULL DEFAULT 0,
    english_name TEXT NOT NULL DEFAULT '',
    english_description TEXT NOT NULL DEFAULT '',
    icon TEXT NOT NULL DEFAULT '🌐',
    daily_fee INTEGER NOT NULL DEFAULT 0 CHECK (daily_fee >= 0),
    base_fee INTEGER NOT NULL DEFAULT 0 CHECK (base_fee >= 0),
    min_volume_gb INTEGER NOT NULL DEFAULT 10 CHECK (min_volume_gb > 0),
    max_volume_gb INTEGER NOT NULL DEFAULT 1000 CHECK (max_volume_gb >= min_volume_gb),
    min_duration_days INTEGER NOT NULL DEFAULT 1 CHECK (min_duration_days > 0),
    max_duration_days INTEGER NOT NULL DEFAULT 30 CHECK (max_duration_days >= min_duration_days),
    updated_at TEXT NOT NULL
  )`);
}

async function readVpnServerRow(env, productId) {
  return await read(env, 'SELECT * FROM vpn_servers WHERE product_id = ?', productId);
}

async function syncVpnServerRanges(env, productId, ranges) {
  const row = await readVpnServerRow(env, productId);
  if (!row) return;
  await db(env).run(
    'UPDATE vpn_servers SET min_volume_gb = ?, max_volume_gb = ?, min_duration_days = ?, max_duration_days = ?, updated_at = ? WHERE product_id = ?',
    ranges.min_volume_gb, ranges.max_volume_gb, ranges.min_duration_days, ranges.max_duration_days, nowIso(), productId
  );
}

export async function getVpnPricing(env, productId) {
  let row;
  try {
    row = await db(env).first('SELECT * FROM vpn_pricing WHERE product_id = ?', productId);
  } catch (error) {
    if (!missingTable(error)) throw error;
    await ensureVpnPricingTable(env);
    return null;
  }
  if (!row) return null;
  const server = await readVpnServerRow(env, productId);
  return {
    ...row,
    min_volume_gb: Number(row.min_volume_gb),
    max_volume_gb: Number(row.max_volume_gb),
    min_duration_days: Number(row.min_duration_days),
    max_duration_days: Number(row.max_duration_days),
    price_per_gb: Number(row.price_per_gb),
    daily_fee: Number(server && server.daily_fee) || 0,
    base_fee: Number(server && server.base_fee) || 0,
  };
}

export async function saveVpnPricing(env, productId, pricing) {
  const minVolume = Number(pricing.min_volume_gb);
  const maxVolume = Number(pricing.max_volume_gb);
  const minDuration = Number(pricing.min_duration_days);
  const maxDuration = Number(pricing.max_duration_days);
  const rate = Number(pricing.price_per_gb);
  const server = await readVpnServerRow(env, productId);
  const dailyFee = Number(server && server.daily_fee) || 0;
  const baseFee = Number(server && server.base_fee) || 0;
  if (![minVolume, maxVolume, minDuration, maxDuration, rate].every(Number.isSafeInteger)) return false;
  if (minVolume <= 0 || maxVolume < minVolume || minDuration <= 0 || maxDuration < minDuration || rate <= 0) return false;
  if (!Number.isSafeInteger(maxVolume * rate + maxDuration * dailyFee + baseFee)) return false;
  await ensureVpnPricingTable(env);
  await db(env).run(
    `INSERT INTO vpn_pricing (product_id, min_volume_gb, max_volume_gb, min_duration_days, max_duration_days, price_per_gb, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?)
     ON CONFLICT(product_id) DO UPDATE SET min_volume_gb = excluded.min_volume_gb, max_volume_gb = excluded.max_volume_gb,
       min_duration_days = excluded.min_duration_days, max_duration_days = excluded.max_duration_days,
       price_per_gb = excluded.price_per_gb, updated_at = excluded.updated_at`,
    productId, minVolume, maxVolume, minDuration, maxDuration, rate, nowIso()
  );
  await syncVpnServerRanges(env, productId, { min_volume_gb: minVolume, max_volume_gb: maxVolume, min_duration_days: minDuration, max_duration_days: maxDuration });
  return true;
}

export async function deleteVpnPricing(env, productId) {
  await ensureVpnPricingTable(env);
  await db(env).run('DELETE FROM vpn_pricing WHERE product_id = ?', productId);
}

export async function getVpnServer(env, productId, create = false) {
  if (!productId) return null;
  let row = await readVpnServerRow(env, productId);
  if (!row && create) {
    const product = await db(env).first('SELECT id FROM products WHERE id = ?', productId);
    if (!product) return null;
    await ensureVpnServerTable(env);
    const pricing = await getVpnPricing(env, productId);
    const ranges = pricing || VPN_SERVER_DEFAULTS;
    await db(env).run(
      `INSERT INTO vpn_servers (product_id, min_volume_gb, max_volume_gb, min_duration_days, max_duration_days, updated_at)
       VALUES (?, ?, ?, ?, ?, ?) ON CONFLICT(product_id) DO NOTHING`,
      productId, ranges.min_volume_gb, ranges.max_volume_gb, ranges.min_duration_days, ranges.max_duration_days, nowIso()
    );
    row = await readVpnServerRow(env, productId);
  }
  if (!row) return null;
  const pricing = await getVpnPricing(env, productId);
  return {
    ...row,
    dedicated: Number(row.dedicated) === 1,
    min_volume_gb: Number(pricing ? pricing.min_volume_gb : row.min_volume_gb),
    max_volume_gb: Number(pricing ? pricing.max_volume_gb : row.max_volume_gb),
    min_duration_days: Number(pricing ? pricing.min_duration_days : row.min_duration_days),
    max_duration_days: Number(pricing ? pricing.max_duration_days : row.max_duration_days),
    daily_fee: Number(row.daily_fee) || 0,
    base_fee: Number(row.base_fee) || 0,
    price_per_gb: pricing ? pricing.price_per_gb : null,
  };
}

export async function createVpnServer(env, title, categoryId = null) {
  const name = String(title || '').trim();
  if (!name || name.length > 100) return null;
  const d = db(env);
  if (!categoryId) {
    const ids = await ensureServiceCategories(env);
    categoryId = ids.vpn || null;
  }
  const sort = await d.first('SELECT MAX(sort_order) AS sort FROM products WHERE category_id = ?', categoryId);
  const res = await d.run(
    `INSERT INTO products (category_id, title, description, price, is_active, sort_order, created_at)
     VALUES (?, ?, '', 0, 0, ?, ?)`,
    categoryId, name, Math.max(0, Number(sort && sort.sort) || 0) + 1, nowIso()
  );
  const productId = lastIdOf(res);
  if (!productId) return null;
  await ensureVpnServerTable(env);
  await d.run('INSERT INTO vpn_servers (product_id, dedicated, updated_at) VALUES (?, 1, ?)', productId, nowIso());
  await setServiceOverride(env, 'product', productId, 'vpn');
  return productId;
}

const VPN_SERVER_TEXT_FIELDS = { english_name: 100, english_description: 1000, icon: 24 };
const VPN_SERVER_RANGE_FIELDS = ['min_volume_gb', 'max_volume_gb', 'min_duration_days', 'max_duration_days'];
const VPN_SERVER_FEE_FIELDS = ['daily_fee', 'base_fee'];

export async function saveVpnServerField(env, productId, field, value) {
  if (!productId) return false;
  const product = await db(env).first('SELECT * FROM products WHERE id = ?', productId);
  if (!product || (await getProductServiceType(env, product)) !== 'vpn') return false;
  const server = await getVpnServer(env, productId, true);
  if (!server) return false;
  if (field === 'title' || field === 'description') {
    const text = String(value || '').trim();
    if ((field === 'title' && !text) || text.length > (field === 'title' ? 100 : 1000)) return false;
    await db(env).run(`UPDATE products SET ${field} = ? WHERE id = ?`, text, productId);
    return true;
  }
  if (field === 'sort_order') {
    const sort = Number(value);
    if (!Number.isSafeInteger(sort) || sort < 0) return false;
    await db(env).run('UPDATE products SET sort_order = ? WHERE id = ?', sort, productId);
    return true;
  }
  if (Object.prototype.hasOwnProperty.call(VPN_SERVER_TEXT_FIELDS, field)) {
    const text = String(value || '').trim();
    if (Array.from(text).length > VPN_SERVER_TEXT_FIELDS[field]) return false;
    await db(env).run(`UPDATE vpn_servers SET ${field} = ?, updated_at = ? WHERE product_id = ?`, text, nowIso(), productId);
    return true;
  }
  const numeric = Number(value);
  if (!Number.isSafeInteger(numeric)) return false;
  if (field === 'price_per_gb') {
    if (numeric <= 0) return false;
    return saveVpnPricing(env, productId, { ...server, price_per_gb: numeric });
  }
  if (VPN_SERVER_RANGE_FIELDS.includes(field)) {
    if (numeric <= 0) return false;
    const ranges = {
      min_volume_gb: server.min_volume_gb, max_volume_gb: server.max_volume_gb,
      min_duration_days: server.min_duration_days, max_duration_days: server.max_duration_days,
      [field]: numeric,
    };
    if (ranges.max_volume_gb < ranges.min_volume_gb || ranges.max_duration_days < ranges.min_duration_days) return false;
    if (server.price_per_gb && !Number.isSafeInteger(ranges.max_volume_gb * server.price_per_gb + ranges.max_duration_days * server.daily_fee + server.base_fee)) return false;
    if (server.price_per_gb && !(await saveVpnPricing(env, productId, { ...ranges, price_per_gb: server.price_per_gb }))) return false;
    await syncVpnServerRanges(env, productId, ranges);
    return true;
  }
  if (VPN_SERVER_FEE_FIELDS.includes(field)) {
    if (numeric < 0) return false;
    const daily = field === 'daily_fee' ? numeric : server.daily_fee;
    const base = field === 'base_fee' ? numeric : server.base_fee;
    if (server.price_per_gb && !Number.isSafeInteger(server.max_volume_gb * server.price_per_gb + server.max_duration_days * daily + base)) return false;
    await db(env).run(`UPDATE vpn_servers SET ${field} = ?, updated_at = ? WHERE product_id = ?`, numeric, nowIso(), productId);
    return true;
  }
  return false;
}

export async function deleteVpnServerData(env, productId) {
  if (!productId) return;
  const d = db(env);
  for (const table of ['vpn_servers', 'vpn_pricing', 'vpn_plans', 'service_purchase_drafts']) {
    try { await d.run(`DELETE FROM ${table} WHERE product_id = ?`, productId); }
    catch (error) { if (!missingTable(error)) throw error; }
  }
  try { await d.run("DELETE FROM service_flows WHERE scope = 'product' AND entity_id = ?", productId); }
  catch (error) { if (!missingTable(error)) throw error; }
}

export function vpnPrice(pricing, volume, duration) {
  if (!pricing) return 0;
  return Number(volume) * Number(pricing.price_per_gb) + Number(duration) * (Number(pricing.daily_fee) || 0) + (Number(pricing.base_fee) || 0);
}

export function vpnStartingPrice(pricing) {
  return pricing ? vpnPrice(pricing, pricing.min_volume_gb, pricing.min_duration_days) : 0;
}

export function vpnSelectionAllowed(pricing, volume, duration) {
  if (!pricing) return true;
  return Number.isInteger(Number(volume)) && Number(volume) >= pricing.min_volume_gb && Number(volume) <= pricing.max_volume_gb &&
    Number.isInteger(Number(duration)) && Number(duration) >= pricing.min_duration_days && Number(duration) <= pricing.max_duration_days;
}

export function vpnPricingText(pricing) {
  if (!pricing) return '';
  return `📶 حجم مجاز: ${num(pricing.min_volume_gb)} تا ${num(pricing.max_volume_gb)} گیگابایت\n⏳ مدت مجاز: ${num(pricing.min_duration_days)} تا ${num(pricing.max_duration_days)} روز\n💵 قیمت هر گیگابایت: ${money(pricing.price_per_gb)}` +
    (pricing.daily_fee ? `\n📅 هزینه هر روز: ${money(pricing.daily_fee)}` : '') +
    (pricing.base_fee ? `\n💰 هزینه پایه: ${money(pricing.base_fee)}` : '');
}

function parseSelection(value) {
  if (!value) return null;
  try {
    const parsed = typeof value === 'string' ? JSON.parse(value) : value;
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? parsed : null;
  } catch {
    return null;
  }
}

export async function getPurchaseDraft(env, chatId, productId) {
  const row = await read(env, 'SELECT service_type, selection FROM service_purchase_drafts WHERE chat_id = ? AND product_id = ?', chatId, productId);
  const selection = row && parseSelection(row.selection);
  return selection ? { ...selection, service_type: row.service_type } : null;
}

async function ensurePurchaseDraftTable(env) {
  await db(env).run(`CREATE TABLE IF NOT EXISTS service_purchase_drafts (
    chat_id INTEGER NOT NULL, product_id INTEGER NOT NULL, service_type TEXT NOT NULL,
    selection TEXT NOT NULL, updated_at TEXT NOT NULL, PRIMARY KEY (chat_id, product_id)
  )`);
}

export async function savePurchaseDraft(env, chatId, productId, selection) {
  if (!selection || !validServiceType(selection.service_type)) return false;
  const sql = `INSERT INTO service_purchase_drafts (chat_id, product_id, service_type, selection, updated_at) VALUES (?, ?, ?, ?, ?)
     ON CONFLICT(chat_id, product_id) DO UPDATE SET service_type = excluded.service_type, selection = excluded.selection, updated_at = excluded.updated_at`;
  try { await db(env).run(sql, chatId, productId, selection.service_type, JSON.stringify(selection), nowIso()); }
  catch (error) {
    if (!missingTable(error)) throw error;
    await ensurePurchaseDraftTable(env);
    await db(env).run(sql, chatId, productId, selection.service_type, JSON.stringify(selection), nowIso());
  }
  return true;
}

export async function clearPurchaseDraft(env, chatId, productId) {
  try { await db(env).run('DELETE FROM service_purchase_drafts WHERE chat_id = ? AND product_id = ?', chatId, productId); }
  catch (error) { if (!missingTable(error)) throw error; }
}

async function ensureOrderSelectionTable(env) {
  await db(env).run(`CREATE TABLE IF NOT EXISTS order_service_selections (
    order_id INTEGER PRIMARY KEY, service_type TEXT NOT NULL, selection TEXT NOT NULL, created_at TEXT NOT NULL
  )`);
}

export async function saveOrderSelection(env, orderId, selection) {
  if (!selection || !validServiceType(selection.service_type) || selection.service_type === 'standard') return;
  const sql = `INSERT INTO order_service_selections (order_id, service_type, selection, created_at) VALUES (?, ?, ?, ?)
     ON CONFLICT(order_id) DO UPDATE SET service_type = excluded.service_type, selection = excluded.selection`;
  try { await db(env).run(sql, orderId, selection.service_type, JSON.stringify(selection), nowIso()); }
  catch (error) {
    if (!missingTable(error)) throw error;
    await ensureOrderSelectionTable(env);
    await db(env).run(sql, orderId, selection.service_type, JSON.stringify(selection), nowIso());
  }
}

export async function getOrderSelection(env, orderId) {
  const row = await read(env, 'SELECT service_type, selection FROM order_service_selections WHERE order_id = ?', orderId);
  const selection = row && parseSelection(row.selection);
  return selection ? { ...selection, service_type: row.service_type } : null;
}

export function selectionComplete(type, selection) {
  if (!selection || selection.service_type !== type) return false;
  if (type === 'vpn') return selection.volume_gb !== null && selection.volume_gb !== '' && Number.isInteger(Number(selection.volume_gb)) && Number(selection.volume_gb) >= 0 && selection.duration_days !== null && selection.duration_days !== '' && Number.isInteger(Number(selection.duration_days)) && Number(selection.duration_days) > 0;
  if (type === 'virtual_number') return !!virtualNumberCountry(selection.country) && virtualNumberQuantity(selection.quantity) !== null;
  if (type === 'telegram') return selection.kind && Object.prototype.hasOwnProperty.call(TELEGRAM_KINDS, selection.kind) ? telegramSelectionComplete(selection.kind, selection) : !!String(selection.service || '').trim();
  return type === 'standard';
}

export async function purchaseDetails(env, product, chatId) {
  const type = await getProductServiceType(env, product);
  const base = { type, selection: null, price: Number(product.price) || 0, ready: true };
  if (type === 'standard') return base;
  const pricing = type === 'vpn' ? await getVpnPricing(env, product.id) : null;
  if (type === 'vpn' && !pricing) {
    const server = await getVpnServer(env, product.id);
    if (server && server.dedicated && !(await getVpnPlans(env, product.id)).length) {
      return { ...base, ready: false, reason: 'server_unconfigured' };
    }
  }
  const selection = await getPurchaseDraft(env, chatId, product.id);
  if (type === 'telegram') {
    const kind = await getTelegramKind(env, product);
    if (kind) {
      if (!selection || selection.kind !== kind || !telegramSelectionComplete(kind, selection)) return { ...base, ready: false };
      const price = await telegramQuote(env, product, kind, selection);
      if (price === null) return { ...base, ready: false, reason: kind === 'stars' && (await getStarsUnitHundredths(env, product)) > 0 ? 'telegram_quantity_limit' : 'telegram_unavailable' };
      let changed = false;
      if (kind === 'stars') {
        const unit = await getStarsUnitHundredths(env, product);
        if (selection.unit_hundredths !== unit) {
          if (selection.unit_hundredths && selection.confirmed) selection.confirmed = false;
          selection.unit_hundredths = unit;
          changed = true;
        }
      }
      if (!selection.tracking_code) {
        selection.tracking_code = await uniqueTelegramTrackingCode(env);
        changed = true;
      }
      if (kind === 'gift') {
        const gift = await getTelegramGift(env, selection.gift_id);
        if (gift && (selection.gift_title !== gift.title || selection.gift_icon !== gift.icon || selection.gift_stars !== gift.stars)) {
          Object.assign(selection, { gift_title: gift.title, gift_icon: gift.icon, gift_stars: gift.stars });
          changed = true;
        }
      }
      if (changed) await savePurchaseDraft(env, chatId, product.id, selection);
      return { type, selection, price, ready: true };
    }
  }
  if (!selectionComplete(type, selection)) return { ...base, ready: false };
  if (type === 'virtual_number') {
    const fixedCountry = await getVirtualNumberCountry(env, product);
    if (fixedCountry && selection.country !== fixedCountry) return { ...base, ready: false };
    const unitPrice = Number(product.price);
    if (!Number.isSafeInteger(unitPrice) || unitPrice < 0) return { ...base, ready: false, reason: 'virtual_price_invalid' };
    const quantity = virtualNumberQuantity(selection.quantity);
    const price = virtualNumberTotal(unitPrice, quantity);
    if (price === null) return { ...base, ready: false, reason: 'virtual_quantity_limit' };
    return { type, selection: { ...selection, country: fixedCountry || virtualNumberCountry(selection.country), quantity, unit_price: unitPrice }, price, ready: true };
  }
  if (type === 'vpn') {
    if (pricing) {
      if (selection.plan_id) return { ...base, ready: false, reason: 'pricing_required' };
      if (!vpnSelectionAllowed(pricing, selection.volume_gb, selection.duration_days)) return { ...base, ready: false, reason: 'range_changed' };
      const volume = Number(selection.volume_gb);
      const duration = Number(selection.duration_days);
      const price = vpnPrice(pricing, volume, duration);
      if (!Number.isSafeInteger(price)) return { ...base, ready: false, reason: 'range_changed' };
      return {
        type,
        selection: { service_type: 'vpn', volume_gb: volume, duration_days: duration, price_per_gb: pricing.price_per_gb, daily_fee: pricing.daily_fee, base_fee: pricing.base_fee },
        price,
        ready: true,
      };
    }
    if (selection.price_per_gb) return { ...base, ready: false, reason: 'pricing_removed' };
    if (selection.plan_id) {
      const plan = await getVpnPlan(env, product.id, Number(selection.plan_id));
      if (!plan) return { ...base, ready: false, reason: 'plan_missing' };
      return {
        type,
        selection: { service_type: 'vpn', plan_id: plan.id, volume_gb: plan.volume_gb, duration_days: plan.duration_days },
        price: plan.price,
        ready: true,
      };
    }
    const plans = await getVpnPlans(env, product.id);
    if (plans.length) return { ...base, ready: false, reason: 'plan_required' };
  }
  return { ...base, selection, ready: true };
}

export function volumeLabel(value) {
  return Number(value) === 0 ? 'نامحدود' : `${num(value)} گیگابایت`;
}

export function durationLabel(value) {
  const days = Number(value) || 0;
  if (days === 30) return '۱ ماه (۳۰ روز)';
  if (days === 60) return '۲ ماه (۶۰ روز)';
  if (days === 90) return '۳ ماه (۹۰ روز)';
  if (days === 365) return '۱ سال (۳۶۵ روز)';
  return `${num(days)} روز`;
}

export function planLabel(plan) {
  return `${volumeLabel(plan.volume_gb)} | ${durationLabel(plan.duration_days)} — ${money(plan.price)}`;
}

export function selectionText(selection, env = null) {
  if (!selection) return '';
  if (selection.service_type === 'vpn') {
    const rate = Number(selection.price_per_gb) || 0;
    const daily = Number(selection.daily_fee) || 0;
    const base = Number(selection.base_fee) || 0;
    const formula = `${num(selection.volume_gb)} × ${num(rate)}` +
      (daily ? ` + ${num(selection.duration_days)} × ${num(daily)}` : '') + (base ? ` + ${num(base)}` : '');
    return `📶 حجم: <b>${esc(volumeLabel(selection.volume_gb))}</b>\n⏳ مدت: <b>${esc(durationLabel(selection.duration_days))}</b>` +
      (rate > 0 ? `\n💵 قیمت هر گیگابایت: <b>${money(rate)}</b>` +
        (daily ? `\n📅 هزینه هر روز: <b>${money(daily)}</b>` : '') +
        (base ? `\n💰 هزینه پایه: <b>${money(base)}</b>` : '') +
        `\n🧮 محاسبه: ${formula} = <b>${money(vpnPrice({ price_per_gb: rate, daily_fee: daily, base_fee: base }, selection.volume_gb, selection.duration_days))}</b>` : '');
  }
  if (selection.service_type === 'virtual_number') {
    const quantity = virtualNumberQuantity(selection.quantity);
    const unit = Number(selection.unit_price);
    const hasUnit = selection.unit_price !== undefined && selection.unit_price !== null && Number.isSafeInteger(unit) && unit >= 0;
    const total = hasUnit && quantity !== null ? virtualNumberTotal(unit, quantity) : null;
    return `🌍 کشور: <b>${esc(selection.country)}</b>` +
      (selection.platform ? `\n📱 سرویس: <b>${esc(selection.platform)}</b>` : '') +
      (quantity !== null ? `\n🔢 تعداد: <b>${num(quantity)} شماره</b>` : '') +
      (hasUnit ? `\n💵 قیمت هر شماره: <b>${money(unit)}</b>` : '') +
      (total !== null ? `\n🧮 محاسبه: ${num(quantity)} × ${num(unit)} = <b>${money(total)}</b>` : '');
  }
  if (selection.service_type === 'telegram') {
    if (selection.kind) return telegramSelectionText(selection);
    return `💬 خدمت: <b>${esc(selection.service)}</b>${selection.target ? `\n🔗 مقصد: <b>${esc(selection.target)}</b>` : ''}`;
  }
  return '';
}
