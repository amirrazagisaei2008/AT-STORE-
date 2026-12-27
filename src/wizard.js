// ─────────────────────────────────────────────────────────────
// AT STORE — موتور فرم‌های چند مرحله‌ای (Wizard)
// ─────────────────────────────────────────────────────────────

import { getSession, setSession, clearSession } from './db.js';
import { btn, kb } from './ui.js';
import { toInt, cut, esc } from './util.js';

const registry = new Map();

export function defineWizard(name, def) {
  registry.set(name, def);
}

export function getWizard(name) {
  return registry.get(name) || null;
}

function stepPrompt(step, data) {
  let p = typeof step.prompt === 'function' ? step.prompt(data) : step.prompt;
  if (step.optional) p += '\n\n<i>برای رد کردن این مرحله: /skip</i>';
  p += '\n<i>برای لغو: /cancel</i>';
  return p;
}

function promptKeyboard(step, data, extra) {
  if (typeof step.keyboard === 'function') return step.keyboard(data, extra);
  const rows = [];
  if (step.optional) rows.push([btn('⏭ رد کردن', 'w:skip')]);
  rows.push([btn('❌ لغو عملیات', 'w:cancel')]);
  return kb(...rows);
}

/** شروع یک فرم
 * opts: { prompt, title } برای نمایش پرامپت اختصاصی به‌جای پرامپت مرحله اول
 */
export async function startWizard(ctx, name, extra = {}, preset = {}, opts = {}) {
  const def = registry.get(name);
  if (!def) {
    await ctx.error('فرم مورد نظر یافت نشد.');
    return;
  }
  const data = { ...preset };
  await setSession(ctx.env, ctx.chatId, 'wizard', { wizard: name, step: 0, data, extra });
  if (opts && opts.prompt) {
    const title = opts.title ? `🧩 <b>${esc(opts.title)}</b>\n` : '';
    await ctx.reply(`${title}${opts.prompt}\n\n<i>برای لغو: /cancel</i>`, promptKeyboard(def.steps[0], data, extra));
    return;
  }
  await sendPrompt(ctx, def, 0, data, extra);
}

/** دکمه‌های «رد کردن» و «لغو» فرم */
export async function wizardControl(ctx, action) {
  const env = ctx.env;
  const session = await getSession(env, ctx.chatId);
  if (session.state !== 'wizard' || !session.data || !session.data.wizard) {
    await ctx.answer('فرمی فعال نیست');
    return;
  }
  const def = registry.get(session.data.wizard);
  if (!def) {
    await clearSession(env, ctx.chatId);
    await ctx.answer('فرم منقضی شده است');
    return;
  }
  if (action === 'cancel') {
    await clearSession(env, ctx.chatId);
    await ctx.answer('لغو شد');
    await ctx.reply('❎ عملیات لغو شد.');
    return;
  }
  const idx = Number(session.data.step) || 0;
  const step = def.steps[idx];
  if (!step.optional) {
    await ctx.answer('این مرحله اجباری است');
    return;
  }
  await ctx.answer('رد شد ⏭');
  await advance(
    ctx,
    session.data.wizard,
    def,
    idx,
    session.data.data || {},
    session.data.extra || {},
    step.skipValue !== undefined ? step.skipValue : null
  );
}

async function sendPrompt(ctx, def, index, data, extra) {
  const step = def.steps[index];
  const title = def.title ? `🧩 <b>${esc(def.title)}</b>\n` : '';
  const progress = def.steps.length > 1 ? `\n\n<i>مرحله ${index + 1} از ${def.steps.length}</i>` : '';
  await ctx.reply(`${title}${stepPrompt(step, data)}${progress}`, promptKeyboard(step, data, extra));
}

function extractFile(msg) {
  if (msg.document) {
    const d = msg.document;
    return {
      file_id: d.file_id,
      file_type: isImage(d.mime_type) ? 'photo' : isVideo(d.mime_type) ? 'video' : 'document',
      file_name: d.file_name || null,
      file_size: d.file_size || null,
    };
  }
  if (msg.video) {
    return { file_id: msg.video.file_id, file_type: 'video', file_name: msg.video.file_name || null, file_size: msg.video.file_size || null };
  }
  if (msg.animation) {
    return { file_id: msg.animation.file_id, file_type: 'video', file_name: msg.animation.file_name || null, file_size: msg.animation.file_size || null };
  }
  if (msg.audio) {
    return { file_id: msg.audio.file_id, file_type: 'audio', file_name: msg.audio.file_name || null, file_size: msg.audio.file_size || null };
  }
  if (msg.photo && msg.photo.length) {
    const best = msg.photo[msg.photo.length - 1];
    return { file_id: best.file_id, file_type: 'photo', file_name: null, file_size: best.file_size || null };
  }
  if (msg.voice) {
    return { file_id: msg.voice.file_id, file_type: 'document', file_name: null, file_size: msg.voice.file_size || null };
  }
  return null;
}

function isImage(mime) {
  return typeof mime === 'string' && mime.startsWith('image/');
}
function isVideo(mime) {
  return typeof mime === 'string' && mime.startsWith('video/');
}

function parseStep(step, msg, data = {}) {
  const type = step.type || 'text';
  if (type === 'text') {
    const t = (msg.text || msg.caption || '').trim();
    if (!t) return { ok: false, error: 'لطفاً یک متن ارسال کنید.' };
    return { ok: true, value: t };
  }
  if (type === 'int' || type === 'positive_int') {
    const t = (msg.text || '').trim();
    const v = toInt(t);
    if (v === null) return { ok: false, error: 'لطفاً فقط عدد ارسال کنید.' };
    if (type === 'positive_int' && v <= 0) return { ok: false, error: 'مقدار باید بزرگ‌تر از صفر باشد.' };
    const min = typeof step.min === 'function' ? step.min(data) : step.min;
    const max = typeof step.max === 'function' ? step.max(data) : step.max;
    if (min !== undefined && min !== null && v < min) return { ok: false, error: `حداقل مقدار مجاز ${min} است.` };
    if (max !== undefined && max !== null && v > max) return { ok: false, error: `حداکثر مقدار مجاز ${max} است.` };
    return { ok: true, value: v };
  }
  if (type === 'percent') {
    const v = toInt((msg.text || '').trim());
    if (v === null || v < 0 || v > 100) return { ok: false, error: 'درصد باید عددی بین ۰ تا ۱۰۰ باشد.' };
    return { ok: true, value: v };
  }
  if (type === 'photo') {
    const f = extractFile(msg);
    if (!f) return { ok: false, error: 'لطفاً یک تصویر ارسال کنید.' };
    if (f.file_type === 'video' || f.file_type === 'document') {
      if (!isImage(msg.document && msg.document.mime_type)) {
        return { ok: false, error: 'فایل ارسالی تصویر نیست. لطفاً عکس بفرستید.' };
      }
    }
    return { ok: true, value: f.file_id };
  }
  if (type === 'file') {
    const f = extractFile(msg);
    if (!f) return { ok: false, error: 'لطفاً یک فایل/ویدیو/عکس ارسال کنید یا /skip را بزنید.' };
    return { ok: true, value: f };
  }
  if (type === 'any') {
    const t = (msg.text || '').trim();
    if (t) return { ok: true, value: { kind: 'text', text: t } };
    const f = extractFile(msg);
    if (f) return { ok: true, value: { kind: f.file_type, ...f } };
    return { ok: false, error: 'لطفاً متن یا فایل ارسال کنید.' };
  }
  return { ok: false, error: 'نوع ورودی پشتیبانی نمی‌شود.' };
}

/** پردازش ورودی کاربر وقتی در حالت فرم است. true = مصرف شد */
export async function wizardInput(ctx) {
  const env = ctx.env;
  const session = await getSession(env, ctx.chatId);
  if (session.state !== 'wizard' || !session.data || !session.data.wizard) return false;

  const def = registry.get(session.data.wizard);
  if (!def) {
    await clearSession(env, ctx.chatId);
    return false;
  }

  const msg = ctx.message || {};
  const rawText = (msg.text || '').trim();
  const stepIndex = Number(session.data.step) || 0;
  const step = def.steps[stepIndex];
  const data = session.data.data || {};
  const extra = session.data.extra || {};

  if (rawText === '/cancel') {
    await clearSession(env, ctx.chatId);
    await ctx.reply('❎ عملیات لغو شد.\nبرای ادامه از منو استفاده کنید.');
    return true;
  }
  if (rawText === '/skip') {
    if (!step.optional) {
      await ctx.reply('⚠️ این مرحله اجباری است.');
      return true;
    }
    return await advance(ctx, session.data.wizard, def, stepIndex, data, extra, step.skipValue !== undefined ? step.skipValue : null);
  }

  const parsed = parseStep(step, msg, data);
  if (!parsed.ok) {
    await ctx.reply(`⚠️ ${parsed.error}`);
    return true;
  }
  if (typeof step.validate === 'function') {
    const error = step.validate(parsed.value, data, extra, msg);
    if (error) {
      await ctx.reply(`⚠️ ${error}`);
      return true;
    }
  }
  data[step.key] = parsed.value;
  return await advance(ctx, session.data.wizard, def, stepIndex, data, extra, parsed.value);
}

async function advance(ctx, name, def, stepIndex, data, extra, value) {
  const env = ctx.env;
  const next = stepIndex + 1;
  if (next < def.steps.length) {
    await setSession(env, ctx.chatId, 'wizard', { wizard: name, step: next, data, extra });
    await sendPrompt(ctx, def, next, data, extra);
    return true;
  }
  await clearSession(env, ctx.chatId);
  try {
    if (typeof def.onDone === 'function') await def.onDone(ctx, data, extra, value);
  } catch (e) {
    console.error('WIZARD_ON_DONE_FAIL', e && e.message);
    await ctx.reply(`❌ خطا در ذخیره اطلاعات: ${esc(cut((e && e.message) || '', 300))}`);
  }
  return true;
}
