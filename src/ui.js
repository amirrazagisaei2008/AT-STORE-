// ─────────────────────────────────────────────────────────────
// AT STORE — رابط کاربری (کیبورد و پیام‌ها)
// ─────────────────────────────────────────────────────────────

import { esc, money, num, cut } from './util.js';

export const btn = (text, data) => ({ text, callback_data: data });
export const urlBtn = (text, url) => ({ text, url });
export const kb = (...rows) => ({ inline_keyboard: rows.filter((r) => r && r.length) });

export const SEP = '━━━━━━━━━━━━━━━';

/** هدر برند */
export function header(title) {
  return `⚫️🔵🟡 <b>AT STORE</b>${title ? `\n${SEP}\n${title}` : ''}`;
}

/** منوی اصلی بر اساس تنظیمات و دسترسی */
export function mainMenuKb(settings, admin = false) {
  const rows = [];
  if (settings.shop_enabled !== '0') rows.push([btn('🛒 خرید', 'm:shop')]);
  if (settings.edu_enabled !== '0') rows.push([btn('📚 آموزش', 'm:edu'), btn('📲 دریافت اپلیکیشن', 'm:apps')]);
  else rows.push([btn('📲 دریافت اپلیکیشن', 'm:apps')]);
  rows.push([btn('👤 پروفایل', 'm:profile'), btn('💰 کیف پول', 'm:wallet')]);
  if (settings.ref_enabled !== '0') rows.push([btn('👥 زیرمجموعه‌گیری', 'm:ref'), btn('📦 سفارشات من', 'm:orders')]);
  else rows.push([btn('📦 سفارشات من', 'm:orders')]);
  if (admin) rows.push([btn('🛠 پنل مدیریت', 'adm:home')]);
  return kb(...rows);
}

export function mainMenuText(settings, name) {
  const storeName = esc(settings.store_name || 'AT STORE');
  return (
    `⚫️🔵🟡 <b>${storeName}</b>\n` +
    `${SEP}\n` +
    `سلام ${esc(name || 'دوست')} عزیز 👋\n` +
    `${settings.welcome_text || 'به فروشگاه ما خوش آمدید.'}\n` +
    `${SEP}\n` +
    `🛒 خرید محصول | 💰 کیف پول | 📦 سفارشات\n` +
    `👇 یکی از گزینه‌های زیر را انتخاب کنید:`
  );
}

/** ساخت صفحه‌بندی ساده برای لیست‌های طولانی */
export function paginate(items, page, perPage = 8) {
  const total = items.length;
  const pages = Math.max(1, Math.ceil(total / perPage));
  const p = Math.min(Math.max(1, page || 1), pages);
  const slice = items.slice((p - 1) * perPage, p * perPage);
  return { slice, page: p, pages, total };
}

export function productCaption(p, startingPrice = null, priceLabel = 'قیمت', priceText = null) {
  const desc = p.description ? `\n\n📄 ${esc(cut(p.description, 700))}` : '';
  const price = startingPrice === null ? `${priceLabel}: <b>${priceText === null ? money(p.price) : esc(priceText)}</b>` : `قیمت از: <b>${money(startingPrice)}</b>`;
  return (
    `${header('🛍 جزئیات محصول')}\n\n` +
    `🏷 <b>${esc(p.title)}</b>${desc}\n\n` +
    `${SEP}\n💰 ${price}`
  );
}

// ─────────────────────────────────────────────────────────────
// Context — دسترسی راحت به تلگرام و اطلاعات آپدیت
// ─────────────────────────────────────────────────────────────
export function makeCtx({ env, tg, update, user, admin, settings }) {
  const cb = update.callback_query || null;
  const message = cb ? cb.message : update.message;
  const chatId = message && message.chat ? message.chat.id : null;
  const from = cb ? cb.from : update.message ? update.message.from : null;

  const ctx = {
    env,
    tg,
    update,
    cb,
    message,
    chatId,
    userId: from ? from.id : null,
    from,
    user,
    admin: !!admin,
    settings: settings || {},
    // برای هدایت ساده
    async reply(text, keyboard) {
      return await tg.sendMessage(chatId, text, keyboard ? { reply_markup: keyboard } : {});
    },
    async replyPhoto(photo, caption, keyboard) {
      return await tg.sendPhoto(chatId, photo, {
        caption: cut(caption, 1020),
        reply_markup: keyboard || undefined,
      });
    },
    async replyDocument(doc, caption, keyboard) {
      return await tg.sendDocument(chatId, doc, {
        caption: cut(caption, 1020),
        reply_markup: keyboard || undefined,
      });
    },
    async replyVideo(video, caption, keyboard) {
      return await tg.sendVideo(chatId, video, {
        caption: cut(caption, 1020),
        reply_markup: keyboard || undefined,
      });
    },
    /** نمایش صفحه: اگر از دکمه آمده، پیام قبلی ویرایش می‌شود */
    async show(text, keyboard) {
      const m = cb && cb.message;
      if (!m) return await ctx.reply(text, keyboard);
      const isMedia = !!(m.photo || m.video || m.document || m.animation || m.audio);
      let res;
      if (isMedia) {
        res = await tg.editMessageCaption(chatId, m.message_id, cut(text, 1000), {
          reply_markup: keyboard || undefined,
        });
      } else {
        res = await tg.editMessageText(chatId, m.message_id, text, {
          reply_markup: keyboard || undefined,
        });
      }
      if (res && res.ok) return res;
      if (res && res.description && res.description.includes('message is not modified')) return res;
      // پیام قابل ویرایش نبود → حذف و ارسال تازه
      if (isMedia) await tg.deleteMessage(chatId, m.message_id);
      return await ctx.reply(text, keyboard);
    },
    /** نمایش با تصویر: پیام منوی قبلی حذف و عکس جدید ارسال می‌شود */
    async showPhoto(photo, caption, keyboard) {
      const m = cb && cb.message;
      if (m) await tg.deleteMessage(chatId, m.message_id);
      return await ctx.replyPhoto(photo, caption, keyboard);
    },
    async answer(text, extra = {}) {
      if (!cb) return;
      return await tg.answerCallbackQuery(cb.id, text || undefined, extra);
    },
    /** پیام خطای استاندارد */
    async error(text) {
      return await ctx.reply(`❌ ${text}`);
    },
    async notFound(text = 'موردی یافت نشد.') {
      return await ctx.reply(`🔍 ${text}`);
    },
  };
  return ctx;
}

/** پیام اصلی «بخش غیرفعال است» */
export function disabledText() {
  return `${header()}\n\n🚫 این بخش در حال حاضر توسط مدیریت غیرفعال شده است.`;
}

/** لینک بازگشت */
export function backTo(data, label = '🔙 بازگشت') {
  return [btn(label, data)];
}

export function digitsRow(prefix, items, labelFn) {
  return items.map((it) => [btn(labelFn(it), `${prefix}${it.id}`)]);
}

export { num, money, esc };
