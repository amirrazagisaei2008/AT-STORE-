// ─────────────────────────────────────────────────────────────
// AT STORE — مسیرهای خرید خدمات و پلن‌های VPN
// ─────────────────────────────────────────────────────────────

import { db } from './db.js';
import { esc, money, nowIso, num } from './util.js';

export const SERVICE_TYPES = {
  standard: { label: 'محصول معمولی', icon: '📦' },
  vpn: { label: 'VPN', icon: '🌐' },
  virtual_number: { label: 'خدمات شماره مجازی', icon: '📱' },
  telegram: { label: 'خدمات تلگرام', icon: '💬' },
};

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

export async function getServiceOverride(env, scope, id) {
  if (!id || !['product', 'category'].includes(scope)) return null;
  const row = await read(env, 'SELECT service_type FROM service_flows WHERE scope = ? AND entity_id = ?', scope, id);
  return row && validServiceType(row.service_type) ? row.service_type : null;
}

export async function setServiceOverride(env, scope, id, type) {
  if (!id || !['product', 'category'].includes(scope)) return false;
  if (type === 'auto') {
    await db(env).run('DELETE FROM service_flows WHERE scope = ? AND entity_id = ?', scope, id);
    return true;
  }
  if (!validServiceType(type)) return false;
  await db(env).run(
    `INSERT INTO service_flows (scope, entity_id, service_type) VALUES (?, ?, ?)
     ON CONFLICT(scope, entity_id) DO UPDATE SET service_type = excluded.service_type`,
    scope, id, type
  );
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

export async function saveVpnPlan(env, productId, volumeGb, durationDays, price) {
  if (!Number.isInteger(volumeGb) || volumeGb < 0 || !Number.isInteger(durationDays) || durationDays <= 0 || !Number.isInteger(price) || price < 0) return false;
  await db(env).run(
    `INSERT INTO vpn_plans (product_id, volume_gb, duration_days, price, is_active, created_at) VALUES (?, ?, ?, ?, 1, ?)
     ON CONFLICT(product_id, volume_gb, duration_days) DO UPDATE SET price = excluded.price, is_active = 1`,
    productId, volumeGb, durationDays, price, nowIso()
  );
  return true;
}

export async function deleteVpnPlan(env, productId, planId) {
  await db(env).run('DELETE FROM vpn_plans WHERE id = ? AND product_id = ?', planId, productId);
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

export async function savePurchaseDraft(env, chatId, productId, selection) {
  if (!selection || !validServiceType(selection.service_type)) return false;
  await db(env).run(
    `INSERT INTO service_purchase_drafts (chat_id, product_id, service_type, selection, updated_at) VALUES (?, ?, ?, ?, ?)
     ON CONFLICT(chat_id, product_id) DO UPDATE SET service_type = excluded.service_type, selection = excluded.selection, updated_at = excluded.updated_at`,
    chatId, productId, selection.service_type, JSON.stringify(selection), nowIso()
  );
  return true;
}

export async function clearPurchaseDraft(env, chatId, productId) {
  await db(env).run('DELETE FROM service_purchase_drafts WHERE chat_id = ? AND product_id = ?', chatId, productId);
}

export async function saveOrderSelection(env, orderId, selection) {
  if (!selection || !validServiceType(selection.service_type) || selection.service_type === 'standard') return;
  await db(env).run(
    `INSERT INTO order_service_selections (order_id, service_type, selection, created_at) VALUES (?, ?, ?, ?)
     ON CONFLICT(order_id) DO UPDATE SET service_type = excluded.service_type, selection = excluded.selection`,
    orderId, selection.service_type, JSON.stringify(selection), nowIso()
  );
}

export async function getOrderSelection(env, orderId) {
  const row = await read(env, 'SELECT service_type, selection FROM order_service_selections WHERE order_id = ?', orderId);
  const selection = row && parseSelection(row.selection);
  return selection ? { ...selection, service_type: row.service_type } : null;
}

export function selectionComplete(type, selection) {
  if (!selection || selection.service_type !== type) return false;
  if (type === 'vpn') return selection.volume_gb !== null && selection.volume_gb !== '' && Number.isInteger(Number(selection.volume_gb)) && Number(selection.volume_gb) >= 0 && selection.duration_days !== null && selection.duration_days !== '' && Number.isInteger(Number(selection.duration_days)) && Number(selection.duration_days) > 0;
  if (type === 'virtual_number') return !!String(selection.country || '').trim() && !!String(selection.platform || '').trim();
  if (type === 'telegram') return !!String(selection.service || '').trim();
  return type === 'standard';
}

export async function purchaseDetails(env, product, chatId) {
  const type = await getProductServiceType(env, product);
  const base = { type, selection: null, price: Number(product.price) || 0, ready: true };
  if (type === 'standard') return base;
  const selection = await getPurchaseDraft(env, chatId, product.id);
  if (!selectionComplete(type, selection)) return { ...base, ready: false };
  if (type === 'vpn') {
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

export function selectionText(selection) {
  if (!selection) return '';
  if (selection.service_type === 'vpn') {
    return `📶 حجم: <b>${esc(volumeLabel(selection.volume_gb))}</b>\n⏳ مدت: <b>${esc(durationLabel(selection.duration_days))}</b>`;
  }
  if (selection.service_type === 'virtual_number') {
    return `🌍 کشور: <b>${esc(selection.country)}</b>\n📱 سرویس: <b>${esc(selection.platform)}</b>`;
  }
  if (selection.service_type === 'telegram') {
    return `💬 خدمت: <b>${esc(selection.service)}</b>${selection.target ? `\n🔗 مقصد: <b>${esc(selection.target)}</b>` : ''}`;
  }
  return '';
}
