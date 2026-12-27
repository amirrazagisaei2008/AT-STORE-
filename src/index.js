// ─────────────────────────────────────────────────────────────
// AT STORE — نقطه ورود Worker (webhook تلگرام)
// ─────────────────────────────────────────────────────────────

import { handleUpdate } from './router.js';
import { makeTg } from './telegram.js';
import { db, setSetting } from './db.js';
import SCHEMA from './schema.js';
import { ensureTelegramProducts } from './services.js';

const COMMANDS = [
  { command: 'start', description: 'شروع / منوی اصلی' },
  { command: 'help', description: 'راهنما' },
  { command: 'cancel', description: 'لغو عملیات جاری' },
];

function json(obj, status = 200) {
  return new Response(JSON.stringify(obj, null, 2), {
    status,
    headers: { 'content-type': 'application/json; charset=utf-8' },
  });
}

function text(body, status = 200) {
  return new Response(body, { status, headers: { 'content-type': 'text/plain; charset=utf-8' } });
}

/** اجرای فایل schema روی دیتابیس (برای راه‌اندازی بدون CLI) */
async function initSchema(env) {
  const statements = SCHEMA.split('\n')
    .filter((line) => !line.trimStart().startsWith('--'))
    .join('\n')
    .split(';')
    .map((s) => s.trim())
    .filter(Boolean);
  const results = [];
  const d1 = env.DB;
  // اجرای دسته‌ای
  for (let i = 0; i < statements.length; i += 40) {
    const chunk = statements.slice(i, i + 40);
    try {
      await d1.batch(chunk.map((sql) => d1.prepare(sql)));
      results.push({ batch: i / 40, ok: true, statements: chunk.length });
    } catch (e) {
      results.push({ batch: i / 40, ok: false, error: String((e && e.message) || e) });
    }
  }
  return results;
}

async function setup(request, env, url) {
  const key = url.searchParams.get('key') || '';
  const expected = String(env.SETUP_SECRET || env.ADMIN_ID || '');
  if (!expected) return json({ ok: false, error: 'SETUP_SECRET یا ADMIN_ID تنظیم نشده است.' }, 500);
  if (String(key) !== expected) return json({ ok: false, error: 'کلید راه‌اندازی نامعتبر است.' }, 403);

  const out = { ok: true, steps: [] };
  const tg = makeTg(env);

  // ۱) ساخت جداول
  const action = url.searchParams.get('action') || 'all';
  if (action === 'init' || action === 'all') {
    try {
      const res = await initSchema(env);
      out.steps.push({ step: 'init_db', result: res });
      if (res.some((batch) => !batch.ok)) out.ok = false;
      if (out.ok) await ensureTelegramProducts(env);
    } catch (e) {
      out.steps.push({ step: 'init_db', error: String((e && e.message) || e) });
      out.ok = false;
      return json(out, 500);
    }
  }

  // ۲) بررسی توکن و ذخیره یوزرنیم
  const me = await tg.getMe();
  if (!me || !me.ok) {
    out.steps.push({ step: 'getMe', ok: false, error: (me && me.description) || 'BOT_TOKEN نامعتبر است' });
    out.ok = false;
    return json(out, 400);
  }
  out.bot = { id: me.result.id, username: me.result.username, name: me.result.first_name };
  if (me.result.username) {
    try {
      await setSetting(env, 'bot_username', me.result.username);
    } catch (e) {
      out.steps.push({ step: 'save_bot_username', error: String((e && e.message) || e) });
    }
  }

  // ۳) تنظیم webhook
  if (action === 'webhook' || action === 'all') {
    const base = url.searchParams.get('url') || url.origin;
    const hookUrl = `${base.replace(/\/$/, '')}/webhook`;
    const payload = { drop_pending_updates: false, allowed_updates: ['message', 'callback_query'] };
    if (env.WEBHOOK_SECRET) payload.secret_token = env.WEBHOOK_SECRET;
    const wh = await tg.setWebhook(hookUrl, payload);
    out.steps.push({ step: 'setWebhook', url: hookUrl, ok: !!(wh && wh.ok), description: wh && wh.description });
    if (!wh || !wh.ok) out.ok = false;
  }

  // ۴) ثبت دستورات
  const cmds = await tg.setMyCommands(COMMANDS);
  out.steps.push({ step: 'setMyCommands', ok: !!(cmds && cmds.ok) });

  // ۵) بررسی دیتابیس
  try {
    const row = await db(env).first('SELECT COUNT(*) AS c FROM users');
    out.steps.push({ step: 'db_check', users: row ? row.c : 0, ok: true });
  } catch (e) {
    out.steps.push({ step: 'db_check', ok: false, error: String((e && e.message) || e) });
    out.ok = false;
  }

  out.webhook_url = `${(url.searchParams.get('url') || url.origin).replace(/\/$/, '')}/webhook`;
  out.admin_hint = 'برای دسترسی به پنل مدیریت، دستور /admin را در ربات ارسال کنید.';
  return json(out, out.ok ? 200 : 500);
}

export default {
  async fetch(request, env, ctx) {
    const url = new URL(request.url);

    if (request.method === 'GET' || request.method === 'HEAD') {
      if (url.pathname === '/') {
        return text('🖤 AT STORE bot is running.\nwebhook: POST /webhook\nsetup: GET /setup?key=ADMIN_ID&action=all');
      }
      if (url.pathname === '/health') {
        try {
          const row = await db(env).first('SELECT COUNT(*) AS c FROM users');
          const u = await db(env).first('SELECT COUNT(*) AS c FROM products');
          return json({ ok: true, users: row ? row.c : 0, products: u ? u.c : 0, ts: new Date().toISOString() });
        } catch (e) {
          return json({ ok: false, error: String((e && e.message) || e) }, 500);
        }
      }
      if (url.pathname === '/setup') return await setup(request, env, url);
      return text('not found', 404);
    }

    if (request.method === 'POST' && url.pathname === '/webhook') {
      if (env.WEBHOOK_SECRET) {
        const token = request.headers.get('x-telegram-bot-api-secret-token');
        if (token !== env.WEBHOOK_SECRET) return text('forbidden', 403);
      }
      let update;
      try {
        update = await request.json();
      } catch {
        return text('bad request', 400);
      }
      const tg = makeTg(env);
      // پردازش در پس‌زمینه تا تلگرام سریع پاسخ بگیرد
      const work = handleUpdate(env, update, ctx, tg).catch((e) => {
        console.error('WORKER_UPDATE_FAIL', (e && e.stack) || e);
      });
      if (ctx && typeof ctx.waitUntil === 'function') ctx.waitUntil(work);
      else await work;
      return text('ok');
    }

    return text('not found', 404);
  },
};
