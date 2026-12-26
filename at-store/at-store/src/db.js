// ─────────────────────────────────────────────────────────────
// AT STORE — لایه دیتابیس (Cloudflare D1)
// ─────────────────────────────────────────────────────────────

function norm(args) {
  return args.map((a) => {
    if (a === undefined) return null;
    if (typeof a === 'boolean') return a ? 1 : 0;
    return a;
  });
}

export function db(env) {
  const d1 = env.DB;
  return {
    async all(sql, ...args) {
      const r = await d1.prepare(sql).bind(...norm(args)).all();
      return r.results || [];
    },
    async first(sql, ...args) {
      const r = await d1.prepare(sql).bind(...norm(args)).first();
      return r || null;
    },
    async run(sql, ...args) {
      return await d1.prepare(sql).bind(...norm(args)).run();
    },
    async batch(stmts) {
      return await d1.batch(stmts);
    },
  };
}

/** تعداد رکوردهای تغییر یافته در اجرای قبلی */
export function changesOf(res) {
  return (res && res.meta && Number(res.meta.changes)) || 0;
}

export function lastIdOf(res) {
  return (res && res.meta && Number(res.meta.last_row_id)) || 0;
}

// ── تنظیمات ────────────────────────────────────────────────
export const SETTING_DEFAULTS = {
  store_name: 'AT STORE',
  store_desc: 'فروشگاه دیجیتال AT STORE — محصولات، آموزش و اپلیکیشن',
  welcome_text:
    'به فروشگاه <b>AT STORE</b> خوش آمدید 🖤\nاز منوی زیر بخش مورد نظر خود را انتخاب کنید.',
  card_number: '—',
  card_owner: '—',
  payment_note: 'پس از واریز مبلغ، تصویر رسید پرداخت را در همین چت ارسال کنید.',
  support_id: '—',
  ref_percent: '10',
  min_charge: '10000',
  bot_enabled: '1',
  shop_enabled: '1',
  edu_enabled: '1',
  apps_enabled: '1',
  ref_enabled: '1',
  force_join: '0',
  gateway_note: 'درگاه پرداخت آنلاین فعال نیست؛ پرداخت به صورت کارت‌به‌کارت انجام می‌شود.',
  bot_username: '',
};

export async function getSettings(env) {
  const rows = await db(env).all('SELECT key, value FROM settings');
  const out = { ...SETTING_DEFAULTS };
  for (const r of rows) out[r.key] = r.value;
  return out;
}

export async function getSetting(env, key, def = '') {
  const row = await db(env).first('SELECT value FROM settings WHERE key = ?', key);
  if (row && row.value !== null && row.value !== undefined) return row.value;
  if (key in SETTING_DEFAULTS) return SETTING_DEFAULTS[key];
  return def;
}

export async function setSetting(env, key, value) {
  await db(env).run(
    'INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value',
    key,
    value === null || value === undefined ? '' : String(value)
  );
}

// ── سشن (وضعیت گفتگو) ──────────────────────────────────────
export async function getSession(env, chatId) {
  const row = await db(env).first('SELECT state, data FROM sessions WHERE chat_id = ?', chatId);
  if (!row) return { state: null, data: {} };
  let data = {};
  try {
    data = row.data ? JSON.parse(row.data) : {};
  } catch {
    data = {};
  }
  return { state: row.state || null, data: data || {} };
}

export async function setSession(env, chatId, state, data = {}) {
  await db(env).run(
    `INSERT INTO sessions (chat_id, state, data, updated_at) VALUES (?, ?, ?, ?)
     ON CONFLICT(chat_id) DO UPDATE SET state = excluded.state, data = excluded.data, updated_at = excluded.updated_at`,
    chatId,
    state || '',
    JSON.stringify(data || {}),
    new Date().toISOString()
  );
}

export async function clearSession(env, chatId) {
  await db(env).run('DELETE FROM sessions WHERE chat_id = ?', chatId);
}

// ── کاربران ────────────────────────────────────────────────
export async function getUser(env, id) {
  return await db(env).first('SELECT * FROM users WHERE id = ?', id);
}

/** خروجی: { user, isNew } */
export async function upsertUser(env, from) {
  if (!from || !from.id) return { user: null, isNew: false };
  const now = new Date().toISOString();
  const existing = await getUser(env, from.id);
  if (!existing) {
    await db(env).run(
      `INSERT INTO users (id, username, first_name, last_name, joined_at, last_seen)
       VALUES (?, ?, ?, ?, ?, ?)`,
      from.id,
      from.username || null,
      from.first_name || null,
      from.last_name || null,
      now,
      now
    );
    return { user: await getUser(env, from.id), isNew: true };
  }
  await db(env).run(
    'UPDATE users SET username = ?, first_name = ?, last_name = ?, last_seen = ? WHERE id = ?',
    from.username || null,
    from.first_name || null,
    from.last_name || null,
    now,
    from.id
  );
  return { user: await getUser(env, from.id), isNew: false };
}

export async function isAdmin(env, userId) {
  const envAdmin = env.ADMIN_ID ? String(env.ADMIN_ID).trim() : '';
  if (envAdmin && envAdmin === String(userId)) return true;
  const dbAdmin = await getSetting(env, 'admin_id', '');
  return !!dbAdmin && String(dbAdmin) === String(userId);
}

/** شناسه چت مالک ربات (از secret یا تنظیمات) */
export async function getAdminChatId(env) {
  const id = (env.ADMIN_ID || '').toString().trim();
  if (id) return Number(id) || null;
  const fromDb = await getSetting(env, 'admin_id', '');
  return fromDb ? Number(fromDb) || null : null;
}

export async function logAdmin(env, adminId, action, details = '') {
  try {
    await db(env).run(
      'INSERT INTO admin_logs (admin_id, action, details, created_at) VALUES (?, ?, ?, ?)',
      adminId,
      action,
      String(details || '').slice(0, 900),
      new Date().toISOString()
    );
  } catch (e) {
    console.error('logAdmin failed', e && e.message);
  }
}

// ── کیف پول / تراکنش ───────────────────────────────────────
/** تغییر موجودی به صورت اتمیک و ثبت تراکنش. مقدار مثبت = افزایش، منفی = کاهش */
export async function changeBalance(env, userId, amount, type, note = '', ref = null) {
  const amt = Math.trunc(Number(amount) || 0);
  if (!amt) return false;
  const d = db(env);
  if (amt < 0) {
    const res = await d.run('UPDATE users SET balance = balance + ? WHERE id = ? AND balance >= ?', amt, userId, -amt);
    if (changesOf(res) === 0) return false;
  } else {
    const res = await d.run('UPDATE users SET balance = balance + ? WHERE id = ?', amt, userId);
    if (changesOf(res) === 0) return false;
  }
  const u = await d.first('SELECT balance FROM users WHERE id = ?', userId);
  await d.run(
    `INSERT INTO transactions (user_id, amount, type, status, ref, note, balance_after, created_at)
     VALUES (?, ?, ?, 'done', ?, ?, ?, ?)`,
    userId,
    amt,
    type,
    ref === null ? null : String(ref),
    note,
    u ? u.balance : null,
    new Date().toISOString()
  );
  return true;
}
