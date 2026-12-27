// ─────────────────────────────────────────────────────────────
// AT STORE — بخش کاربر
// ─────────────────────────────────────────────────────────────

import {
  db,
  changesOf,
  lastIdOf,
  getSettings,
  getSetting,
  setSetting,
  getUser,
  upsertUser,
  changeBalance,
  getSession,
  setSession,
  clearSession,
  getAdminChatId,
} from './db.js';
import { btn, kb, urlBtn, mainMenuKb, mainMenuText, SEP, header, productCaption, disabledText, backTo } from './ui.js';
import {
  money,
  num,
  esc,
  cut,
  nowIso,
  orderStatusText,
  txStatusText,
  TX_TYPE,
  orderCode,
  faDate,
  faDateOnly,
  tehranStartOfDayIso,
  tehranStartOfMonthIso,
} from './util.js';
import { startWizard, defineWizard, wizardInput } from './wizard.js';
import { getOrderDeliveryItems, markOrderDeliveryItemSent, sendOrderDeliveryItem } from './order-delivery.js';
import {
  SERVICE_TYPES, VIRTUAL_NUMBER_COUNTRIES, virtualNumberCountry, virtualNumberQuantity, virtualNumberTotal, getVirtualNumberCountry,
  getProductServiceType,
  getVpnPlans,
  getVpnPlan,
  getVpnPricing,
  getVpnServer,
  vpnStartingPrice,
  vpnSelectionAllowed,
  vpnPricingText,
  purchaseDetails,
  savePurchaseDraft,
  getPurchaseDraft,
  clearPurchaseDraft,
  saveOrderSelection,
  getOrderSelection,
  selectionText,
  planLabel,
  ensureServiceProducts,
} from './services.js';
import {
  TELEGRAM_KINDS, PREMIUM_PLANS, BOOST_PLANS, STARS_MIN_QUANTITY, getTelegramKind, getTelegramPrice, getTelegramGifts, getTelegramGift,
  getStarsUnitHundredths, starsUnitMoney, starsTotal, starsProductDescription, boostProductTitle, telegramQuantity, telegramUsername, telegramPublicLink, telegramStartingPrice, telegramGiftLabel, telegramSelectionComplete,
} from './telegram-services.js';

// ─────────────────────────────────────────────────────────────
// عضویت اجباری
// ─────────────────────────────────────────────────────────────
export async function checkMembership(env, tg, userId) {
  const d = db(env);
  const chans = await d.all('SELECT * FROM channels WHERE is_active = 1');
  if (!chans.length) return [];
  const missing = [];
  for (const ch of chans) {
    const r = await tg.getChatMember(ch.chat_id, userId);
    const status = r && r.ok && r.result ? r.result.status : null;
    if (!status) continue; // اگر ربات دسترسی ندارد، کاربر را بلاک نمی‌کنیم
    if (!['creator', 'administrator', 'member'].includes(status)) missing.push(ch);
  }
  return missing;
}

export async function showJoinGate(ctx, missing) {
  const rows = [];
  for (const ch of missing) {
    const link = ch.invite_link || (ch.username ? `https://t.me/${String(ch.username).replace('@', '')}` : null);
    if (link) rows.push([urlBtn(`📢 ${ch.title || 'عضویت در کانال'}`, link)]);
  }
  rows.push([btn('✅ عضو شدم', 'join')]);
  const text =
    `${header('📢 عضویت اجباری')}\n\n` +
    `برای استفاده از ربات ابتدا باید در کانال‌های زیر عضو شوید:\n\n` +
    missing.map((c, i) => `${i + 1}. ${esc(c.title || c.chat_id)}`).join('\n') +
    `\n\nسپس روی دکمه «✅ عضو شدم» بزنید.`;
  await ctx.show(text, kb(...rows));
}

// ─────────────────────────────────────────────────────────────
// شروع و منوی اصلی
// ─────────────────────────────────────────────────────────────
export async function onStart(ctx, payload) {
  const env = ctx.env;
  const d = db(env);
  let user = ctx.user;

  // ثبت‌نام (در صورت نبود) و ثبت معرف فقط برای کاربر جدید
  if (!user) {
    const now = nowIso();
    await d.run(
      `INSERT INTO users (id, username, first_name, last_name, joined_at, last_seen)
       VALUES (?, ?, ?, ?, ?, ?)`,
      ctx.userId,
      ctx.from.username || null,
      ctx.from.first_name || null,
      ctx.from.last_name || null,
      now,
      now
    );
    user = await getUser(env, ctx.userId);
    ctx.user = user;
  }

  if (ctx.isNew) {
    const m = /^ref_(\d+)$/.exec(String(payload || ''));
    if (m && user && !user.referrer_id) {
      const rid = Number(m[1]);
      if (rid && rid !== ctx.userId) {
        const refUser = await d.first('SELECT * FROM users WHERE id = ?', rid);
        if (refUser) {
          await d.run('UPDATE users SET referrer_id = ? WHERE id = ?', rid, ctx.userId);
          user.referrer_id = rid;
          await ctx.tg.sendMessage(
            rid,
            `🎉 <b>زیرمجموعه جدید!</b>\n${SEP}\n👤 ${esc(user.first_name || 'کاربر')} با لینک شما وارد ربات شد.\n👥 تعداد زیرمجموعه‌های شما افزایش یافت.`
          );
        }
      }
    }
    await d.run(
      'INSERT INTO admin_logs (admin_id, action, details, created_at) VALUES (?, ?, ?, ?)',
      0,
      'user_register',
      String(ctx.userId),
      nowIso()
    );
  } else {
    // کاربر قبلی: اگر بدون معرف بوده و حالا با لینک آمده، معرف ثبت نمی‌شود (جلوگیری از تقلب)
    await d.run('UPDATE users SET last_seen = ? WHERE id = ?', nowIso(), ctx.userId);
  }

  // ذخیره یوزرنیم ربات برای لینک دعوت
  let settings = await getSettings(env);
  if (!settings.bot_username) {
    const me = await ctx.tg.getMe();
    if (me && me.ok && me.result && me.result.username) {
      await setSetting(env, 'bot_username', me.result.username);
      settings.bot_username = me.result.username;
    }
  }
  ctx.settings = settings;

  if (settings.bot_enabled === '0' && !ctx.admin) {
    await ctx.reply(`${header()}\n\n🚫 فروشگاه در حال به‌روزرسانی است. لطفاً بعداً مراجعه کنید.`);
    return;
  }

  if (settings.force_join === '1' && !ctx.admin) {
    const missing = await checkMembership(env, ctx.tg, ctx.userId);
    if (missing.length) {
      await showJoinGate(ctx, missing);
      return;
    }
  }

  await ctx.reply(mainMenuText(settings, ctx.from.first_name), mainMenuKb(settings, ctx.admin));
}

export async function showMain(ctx) {
  const settings = ctx.settings && ctx.settings.store_name ? ctx.settings : await getSettings(ctx.env);
  ctx.settings = settings;
  await ctx.show(mainMenuText(settings, ctx.from.first_name), mainMenuKb(settings, ctx.admin));
}

export async function joinCheck(ctx) {
  const missing = await checkMembership(ctx.env, ctx.tg, ctx.userId);
  if (missing.length) {
    await ctx.answer('هنوز در همه کانال‌ها عضو نشده‌اید!');
    await showJoinGate(ctx, missing);
    return;
  }
  await ctx.answer('✅ عضویت تایید شد');
  await showMain(ctx);
}

// ─────────────────────────────────────────────────────────────
// فروشگاه
// ─────────────────────────────────────────────────────────────
export async function shop(ctx) {
  const env = ctx.env;
  const settings = ctx.settings || (await getSettings(env));
  if (settings.shop_enabled === '0') {
    await ctx.answer('بخش خرید غیرفعال است');
    await ctx.show(disabledText(), kb(backTo('m:home')));
    return;
  }
  await ensureServiceProducts(env);
  const d = db(env);
  const cats = await d.all(
    `SELECT c.*, (SELECT COUNT(*) FROM products p WHERE p.category_id = c.id AND p.is_active = 1) AS pc
     FROM categories c WHERE c.is_active = 1 ORDER BY c.sort_order, c.id`
  );
  if (!cats.length) {
    await ctx.show(
      `${header('🛒 فروشگاه')}\n\n📦 در حال حاضر دسته‌بندی فعالی وجود ندارد.\nکمی بعد سر بزنید.`,
      kb(backTo('m:home'))
    );
    return;
  }
  const rows = cats.map((c) => [btn(`${c.emoji || '📦'} ${c.title} (${num(c.pc)})`, `cat:${c.id}`)]);
  rows.push(backTo('m:home'));
  await ctx.show(`${header('🛒 فروشگاه')}\n\nدسته‌بندی مورد نظر را انتخاب کنید:`, kb(...rows));
}

export async function shopCategory(ctx, catId) {
  await ensureServiceProducts(ctx.env);
  const d = db(ctx.env);
  const cat = await d.first('SELECT * FROM categories WHERE id = ? AND is_active = 1', catId);
  if (!cat) {
    await ctx.answer('دسته‌بندی یافت نشد');
    await shop(ctx);
    return;
  }
  const products = await d.all(
    'SELECT * FROM products WHERE category_id = ? AND is_active = 1 ORDER BY sort_order, id',
    catId
  );
  if (!products.length) {
    await ctx.show(
      `${header(`${cat.emoji || '📦'} ${esc(cat.title)}`)}\n\n📭 در این دسته‌بندی محصولی موجود نیست.`,
      kb(backTo('m:shop', '🔙 بازگشت به دسته‌بندی‌ها'))
    );
    return;
  }
  const rows = await Promise.all(products.map(async (p) => {
    const type = await getProductServiceType(ctx.env, p);
    const pricing = type === 'vpn' ? await getVpnPricing(ctx.env, p.id) : null;
    const server = type === 'vpn' ? await getVpnServer(ctx.env, p.id) : null;
    const plans = type === 'vpn' && !pricing ? await getVpnPlans(ctx.env, p.id) : [];
    const kind = type === 'telegram' ? await getTelegramKind(ctx.env, p) : null;
    const telegramPrice = kind === 'stars' ? await getStarsUnitHundredths(ctx.env, p) : kind ? await telegramStartingPrice(ctx.env, p, kind) : null;
    const startingPrice = pricing ? vpnStartingPrice(pricing) : plans.length ? Math.min(...plans.map((plan) => plan.price)) : telegramPrice !== null && telegramPrice > 0 && ['premium', 'gift', 'boost'].includes(kind) ? telegramPrice : null;
    const price = startingPrice !== null ? `از ${money(startingPrice)}` : kind && !telegramPrice ? 'قیمت تعیین نشده' : kind === 'stars' ? `${starsUnitMoney(telegramPrice)} / استارز` : type === 'virtual_number' ? `${money(p.price)} / شماره` : money(p.price);
    const title = kind === 'boost' ? boostProductTitle(p.title) : p.title;
    const icon = server && server.icon ? server.icon : kind ? (title.includes(TELEGRAM_KINDS[kind].icon) ? '' : TELEGRAM_KINDS[kind].icon) : '🏷';
    return [btn(`${icon ? `${icon} ` : ''}${cut(title, 30)} — ${price}`, `prod:${p.id}`)];
  }));
  rows.push(backTo('m:shop', '🔙 بازگشت به دسته‌بندی‌ها'));
  await ctx.show(
    `${header(`${cat.emoji || '📦'} ${esc(cat.title)}`)}\n\n🛍 تعداد محصولات: ${num(products.length)}\nمحصول مورد نظر را انتخاب کنید:`,
    kb(...rows)
  );
}

export async function productView(ctx, pid) {
  const d = db(ctx.env);
  const p = await d.first('SELECT * FROM products WHERE id = ? AND is_active = 1', pid);
  if (!p) {
    await ctx.answer('محصول یافت نشد یا غیرفعال شده است');
    await shop(ctx);
    return;
  }
  const type = await getProductServiceType(ctx.env, p);
  const pricing = type === 'vpn' ? await getVpnPricing(ctx.env, p.id) : null;
  const server = type === 'vpn' ? await getVpnServer(ctx.env, p.id) : null;
  const plans = type === 'vpn' && !pricing ? await getVpnPlans(ctx.env, p.id) : [];
  const kind = type === 'telegram' ? await getTelegramKind(ctx.env, p) : null;
  const fixedCountry = type === 'virtual_number' ? await getVirtualNumberCountry(ctx.env, p) : null;
  const telegramPrice = kind === 'stars' ? await getStarsUnitHundredths(ctx.env, p) : kind ? await telegramStartingPrice(ctx.env, p, kind) : null;
  const startingPrice = pricing ? vpnStartingPrice(pricing) : plans.length ? Math.min(...plans.map((plan) => plan.price)) : telegramPrice !== null && telegramPrice > 0 && ['premium', 'gift', 'boost'].includes(kind) ? telegramPrice : null;
  const productTitle = kind === 'boost' ? boostProductTitle(p.title) : p.title;
  const label = type === 'standard' ? '💳 خرید محصول' : kind ? `${productTitle.includes(TELEGRAM_KINDS[kind].icon) ? '' : `${TELEGRAM_KINDS[kind].icon} `}خرید ${productTitle}` : fixedCountry ? `${SERVICE_TYPES[type].icon} خرید شماره مجازی ${fixedCountry}` : `${SERVICE_TYPES[type].icon} خرید ${SERVICE_TYPES[type].label}`;
  const keyboard = kb([btn(label, `buy:${p.id}`)], backTo(`cat:${p.category_id}`, '🔙 بازگشت به لیست'));
  const title = server && server.icon ? `${server.icon} ${p.title}` : productTitle;
  const english = server && (server.english_name || server.english_description)
    ? `\n\n${server.english_name ? `🇬🇧 <b>${esc(server.english_name)}</b>` : ''}${server.english_description ? `\n${esc(cut(server.english_description, 700))}` : ''}` : '';
  const caption = productCaption({ ...p, title, description: kind === 'stars' ? starsProductDescription(p.description) : p.description }, startingPrice, kind === 'stars' ? 'قیمت هر استارز' : type === 'virtual_number' ? 'قیمت هر شماره' : 'قیمت', kind === 'stars' ? telegramPrice ? starsUnitMoney(telegramPrice) : 'تعیین نشده' : null) + english + (pricing ? `\n\n${vpnPricingText(pricing)}` : '') + (fixedCountry ? `\n🌍 کشور: <b>${esc(fixedCountry)}</b>` : '') + (kind === 'stars' ? '\n💡 حداقل خرید ۵۰ استارز؛ مبلغ نهایی = تعداد × قیمت هر استارز.' : kind === 'reaction' ? '\n💡 قیمت بالا برای هر ری‌اکشن است.' : type === 'virtual_number' ? '\n💡 مبلغ نهایی = تعداد انتخابی × قیمت هر شماره.' : '');
  if (p.photo_file_id) await ctx.showPhoto(p.photo_file_id, caption, keyboard);
  else await ctx.show(caption, keyboard);
}

/** محاسبه قیمت نهایی با کد تخفیف ذخیره‌شده در سشن */
async function priceWithCoupon(env, chatId, p) {
  const session = await getSession(env, chatId);
  const coupons = (session.data && session.data.coupons) || {};
  const c = coupons[p.id];
  if (!c) return { price: Number(p.price), discount: 0, code: null, total: Number(p.price) };
  const d = db(env);
  const row = await d.first('SELECT * FROM coupons WHERE code = ? AND is_active = 1', c.code);
  const price = Number(p.price);
  if (!row) return { price, discount: 0, code: null, total: price };
  if (row.max_uses > 0 && row.used_count >= row.max_uses) return { price, discount: 0, code: null, total: price };
  if (row.expires_at && new Date(row.expires_at).getTime() < Date.now()) return { price, discount: 0, code: null, total: price };
  const discount = Math.min(price, Math.floor((price * Number(row.percent)) / 100));
  return { price, discount, code: row.code, percent: row.percent, total: price - discount };
}

export async function buyView(ctx, pid, fresh = false) {
  const env = ctx.env;
  const d = db(env);
  const p = await d.first('SELECT * FROM products WHERE id = ? AND is_active = 1', pid);
  if (!p) {
    await ctx.answer('محصول یافت نشد');
    await shop(ctx);
    return;
  }
  // ورود جدید از دکمه خرید؛ بازگشت داخلی فاکتور پیش‌نویس را حفظ می‌کند.
  if (fresh) {
    const type = await getProductServiceType(env, p);
    if (type === 'virtual_number' || (type === 'telegram' && (await getTelegramKind(env, p)) === 'stars')) await clearPurchaseDraft(env, ctx.chatId, pid);
  }
  const details = await purchaseDetails(env, p, ctx.chatId);
  if (!details.ready) {
    if (details.reason === 'virtual_quantity_limit') {
      await ctx.answer('تعداد شماره برای محاسبه مبلغ بیش از حد مجاز است');
      await ctx.show('⚠️ تعداد شماره برای محاسبه مبلغ بیش از حد مجاز است؛ لطفاً تعداد کمتری انتخاب کنید.', kb([btn('✏️ تغییر مشخصات', `sv:reset:${pid}`)], backTo(`prod:${pid}`, '🔙 بازگشت به محصول')));
      return;
    }
    if (details.reason === 'virtual_price_invalid') {
      await ctx.answer('قیمت این خدمت معتبر نیست');
      await ctx.show('⚠️ قیمت این خدمت معتبر نیست. لطفاً با پشتیبانی تماس بگیرید.', kb(backTo(`prod:${pid}`, '🔙 بازگشت به محصول')));
      return;
    }
    if (details.reason === 'telegram_quantity_limit') {
      await ctx.answer('تعداد استارز برای محاسبه مبلغ بیش از حد مجاز است');
      await ctx.show('⚠️ تعداد استارز برای محاسبه مبلغ بیش از حد مجاز است؛ لطفاً تعداد کمتری انتخاب کنید.', kb([btn('✏️ تغییر مشخصات', `sv:reset:${pid}`)], backTo(`prod:${pid}`, '🔙 بازگشت به محصول')));
      return;
    }
    if (details.reason === 'telegram_unavailable') {
      await ctx.answer('این قیمت یا آیتم در حال حاضر در دسترس نیست');
      await ctx.show('⚠️ قیمت یا آیتم انتخابی در حال حاضر در دسترس نیست. لطفاً با پشتیبانی تماس بگیرید یا مشخصات را تغییر دهید.', kb([btn('✏️ تغییر مشخصات', `sv:reset:${pid}`)], backTo(`prod:${pid}`, '🔙 بازگشت به محصول')));
      return;
    }
    if (details.reason === 'server_unconfigured') {
      await ctx.answer('قیمت این سرور هنوز تنظیم نشده است');
      await ctx.show('⚠️ این سرور هنوز قیمت‌گذاری نشده است و برای خرید در دسترس نیست.', kb(backTo(`prod:${pid}`, '🔙 بازگشت به محصول')));
      return;
    }
    if (details.reason === 'plan_missing') {
      await clearPurchaseDraft(env, ctx.chatId, pid);
      await ctx.answer('این پلن دیگر موجود نیست؛ دوباره انتخاب کنید');
    }
    if (['plan_required', 'pricing_required', 'range_changed', 'pricing_removed'].includes(details.reason)) {
      await clearPurchaseDraft(env, ctx.chatId, pid);
      if (details.reason === 'range_changed') await ctx.answer('محدوده خرید تغییر کرده؛ دوباره انتخاب کنید');
    }
    await servicePurchaseStart(ctx, p, details.type);
    return;
  }
  const u = await getUser(env, ctx.userId);
  const pr = await priceWithCoupon(env, ctx.chatId, { ...p, price: details.price });
  const canWallet = Number(u.balance) >= pr.total;
  const selection = await selectionText(details.selection, env);
  const kind = details.type === 'telegram' && details.selection && details.selection.kind;
  const productTitle = kind === 'boost' ? boostProductTitle(p.title) : p.title;
  const confirmed = !kind || details.selection.confirmed === true;
  const text =
    `${header(kind ? `🧾 فاکتور خرید ${TELEGRAM_KINDS[kind].title}` : '🧾 پیش‌فاکتور سفارش')}\n\n` +
    `🏷 محصول: <b>${esc(productTitle)}</b>\n` +
    (selection ? `${selection}\n` : '') +
    `💰 قیمت: ${money(pr.price)}\n` +
    (pr.discount ? `🎟 کد تخفیف (<code>${esc(pr.code)}</code> - ${num(pr.percent)}٪): -${money(pr.discount)}\n` : '') +
    `${SEP}\n` +
    `💵 مبلغ قابل پرداخت: <b>${money(pr.total)}</b>\n` +
    `👛 موجودی کیف پول: ${money(u.balance)}\n\n` +
    (kind && !confirmed ? 'اگر مشخصات درست است، روی «تایید» بزنید.' : 'روش پرداخت را انتخاب کنید:');
  const rows = [];
  if (kind && !confirmed) {
    rows.push([btn('✅ تایید', `tg:confirm:${p.id}`), btn('❌ لغو خرید', `tg:cancel:${p.id}`)]);
  } else {
    rows.push([btn(canWallet ? `👛 پرداخت با کیف پول (${money(pr.total)})` : '👛 موجودی کیف پول کافی نیست', canWallet ? `pay:w:${p.id}` : 'wl:charge')]);
    rows.push([btn('🏦 پرداخت کارت‌به‌کارت', `pay:c:${p.id}`)]);
  }
  if (kind === 'premium') rows.push(premiumMonthButtons(p.id, details.selection.months));
  if (!pr.discount) rows.push([btn('🎟 ثبت کد تخفیف', `cp:${p.id}`)]);
  else rows.push([btn('🧹 حذف کد تخفیف', `cprem:${p.id}`)]);
  if (kind === 'gift') rows.push([btn(`🔒 گیفت مخفی: ${details.selection.gift_hidden === false ? 'خیر' : 'بله'}`, `tg:hide:${p.id}`), btn('💬 پیام گیفت', `tg:message:${p.id}`)]);
  if (kind === 'gift') rows.push([btn('⏰ زمان ارسال', `tg:time:${p.id}`)]);
  if (kind === 'reaction') rows.push([btn('✨ تغییر ری‌اکشن', `tg:emoji:${p.id}`)]);
  if (details.type !== 'standard') rows.push([btn('✏️ تغییر مشخصات سفارش', `sv:reset:${p.id}`)]);
  if (kind && confirmed) rows.push([btn('❌ لغو خرید', `tg:cancel:${p.id}`)]);
  rows.push(backTo(`prod:${p.id}`, '🔙 بازگشت به محصول'));
  await ctx.show(text, kb(...rows));
}

async function servicePurchaseStart(ctx, p, type) {
  if (type === 'vpn') {
    const pricing = await getVpnPricing(ctx.env, p.id);
    if (pricing) return startWizard(ctx, 'vpn_purchase', { productId: p.id }, { pricing });
    const plans = await getVpnPlans(ctx.env, p.id);
    if (plans.length) return vpnPlansView(ctx, p.id, 1);
    return startWizard(ctx, 'vpn_purchase', { productId: p.id });
  }
  if (type === 'virtual_number') {
    const fixedCountry = await getVirtualNumberCountry(ctx.env, p);
    return startWizard(ctx, fixedCountry ? 'virtual_number_fixed_purchase' : 'virtual_number_purchase', { productId: p.id }, { unitPrice: Number(p.price) || 0, fixedCountry });
  }
  if (type === 'telegram') {
    const kind = await getTelegramKind(ctx.env, p);
    if (kind) return telegramFlow(ctx, p, kind);
    return startWizard(ctx, 'telegram_purchase', { productId: p.id });
  }
  return buyView(ctx, p.id);
}

export async function vpnPlansView(ctx, pid, page = 1) {
  const p = await db(ctx.env).first('SELECT * FROM products WHERE id = ? AND is_active = 1', pid);
  if (!p) {
    await ctx.answer('محصول یافت نشد');
    return shop(ctx);
  }
  const pricing = await getVpnPricing(ctx.env, pid);
  if (pricing) return servicePurchaseStart(ctx, p, 'vpn');
  const plans = await getVpnPlans(ctx.env, pid);
  if (!plans.length) return startWizard(ctx, 'vpn_purchase', { productId: pid });
  const per = 8;
  const pages = Math.max(1, Math.ceil(plans.length / per));
  const current = Math.min(Math.max(1, page), pages);
  const rows = plans.slice((current - 1) * per, current * per).map((plan) => [btn(planLabel(plan), `sv:plan:${pid}:${plan.id}`)]);
  const nav = [];
  if (current > 1) nav.push(btn('◀️', `sv:plans:${pid}:${current - 1}`));
  if (current < pages) nav.push(btn('▶️', `sv:plans:${pid}:${current + 1}`));
  if (nav.length) rows.push(nav);
  rows.push(backTo(`prod:${pid}`, '🔙 بازگشت به محصول'));
  await ctx.show(
    `${header('🌐 خرید VPN')}\n\n🏷 <b>${esc(p.title)}</b>\n\nحجم و مدت اشتراک را از پلن‌های زیر انتخاب کنید:`,
    kb(...rows)
  );
}

export async function selectVpnPlan(ctx, pid, planId) {
  const p = await db(ctx.env).first('SELECT * FROM products WHERE id = ? AND is_active = 1', pid);
  if (p && (await getVpnPricing(ctx.env, pid))) {
    await ctx.answer('این محصول قیمت‌گذاری خودکار دارد');
    return servicePurchaseStart(ctx, p, 'vpn');
  }
  const plan = await getVpnPlan(ctx.env, pid, planId);
  if (!p || !plan) {
    await ctx.answer('این پلن دیگر موجود نیست');
    return vpnPlansView(ctx, pid, 1);
  }
  await savePurchaseDraft(ctx.env, ctx.chatId, pid, {
    service_type: 'vpn', plan_id: plan.id, volume_gb: plan.volume_gb, duration_days: plan.duration_days,
  });
  await buyView(ctx, pid);
}

export async function resetServicePurchase(ctx, pid) {
  await clearPurchaseDraft(ctx.env, ctx.chatId, pid);
  await buyView(ctx, pid);
}

async function telegramDraft(ctx, product, kind) {
  const saved = await getPurchaseDraft(ctx.env, ctx.chatId, product.id);
  return saved && saved.kind === kind ? saved : { service_type: 'telegram', kind, service: TELEGRAM_KINDS[kind].title };
}

async function storeTelegramDraft(ctx, product, kind, changes = {}) {
  const draft = await telegramDraft(ctx, product, kind);
  const selection = { ...draft, ...changes };
  await savePurchaseDraft(ctx.env, ctx.chatId, product.id, selection);
  return selection;
}

function telegramBackButton(pid) {
  return backTo(`tg:back:${pid}`, '🔙 بازگشت');
}

function premiumMonthButtons(pid, selected) {
  return PREMIUM_PLANS.map((plan) => btn(`${String(selected) === plan.key ? '✅ ' : ''}${plan.key === '12' ? '۱۲ ماه' : plan.label}`, `tg:plan:${pid}:${plan.key}`));
}

async function telegramFlow(ctx, product, kind) {
  const pid = product.id;
  const draft = await telegramDraft(ctx, product, kind);
  const setStage = (stage) => storeTelegramDraft(ctx, product, kind, { stage });
  const title = TELEGRAM_KINDS[kind].title;
  if (kind === 'stars' || kind === 'premium' || kind === 'gift') {
    if (kind === 'stars' && telegramQuantity(draft.quantity, STARS_MIN_QUANTITY) === null) {
      const unitHundredths = await getStarsUnitHundredths(ctx.env, product);
      if (!unitHundredths) return ctx.show('⚠️ قیمت هر استارز هنوز تعیین نشده است. لطفاً با پشتیبانی تماس بگیرید.', kb(backTo(`prod:${pid}`, '🔙 بازگشت به محصول')));
      await setStage('quantity');
      return startWizard(ctx, 'telegram_stars_quantity', { productId: pid, kind }, { unitHundredths });
    }
    if (kind === 'premium' && !PREMIUM_PLANS.some((p) => p.key === String(draft.months))) {
      await setStage('plan');
      const rows = [];
      for (const plan of PREMIUM_PLANS) {
        const price = await getTelegramPrice(ctx.env, product, `premium:${plan.key}`);
        rows.push([btn(`${plan.label} — ${price ? money(price) : 'قیمت تعیین نشده'}`, `tg:plan:${pid}:${plan.key}`)]);
      }
      rows.push(telegramBackButton(pid));
      return ctx.show(`${header(title)}\n\n💎 مدت اشتراک پریمیوم را با دکمه‌های زیر انتخاب کنید:`, kb(...rows));
    }
    if (kind === 'gift') {
      if (!draft.category) {
        await setStage('category');
        return ctx.show(`${header(title)}\n\n🎁 دسته‌بندی گیفت را انتخاب کنید:`, kb(
          [btn('🎁 گیفت‌های عادی', `tg:category:${pid}:regular`)],
          [btn('🎉 گیفت‌های مناسبتی', `tg:category:${pid}:seasonal`)], telegramBackButton(pid)
        ));
      }
      if (!draft.gift_id) {
        await setStage('item');
        const gifts = await getTelegramGifts(ctx.env, draft.category);
        const rows = [];
        for (let i = 0; i < gifts.length; i += 2) rows.push(gifts.slice(i, i + 2).map((gift) => btn(telegramGiftLabel(gift), `tg:gift:${pid}:${gift.id}`)));
        rows.push(telegramBackButton(pid));
        return ctx.show(`${header(title)}\n\n${gifts.length ? 'گیفت مورد نظر را انتخاب کنید:' : '📭 در حال حاضر گیفت مناسبتی موجود نیست.'}`, kb(...rows));
      }
      const gift = await getTelegramGift(ctx.env, draft.gift_id);
      if (!gift || !gift.is_active) {
        await storeTelegramDraft(ctx, product, kind, { gift_id: null, quantity: null, recipient_type: null, recipient: null, confirmed: false, stage: 'item' });
        return telegramFlow(ctx, product, kind);
      }
      if (!draft.quantity) await storeTelegramDraft(ctx, product, kind, { quantity: 1, gift_hidden: true });
      if (draft.stage !== 'recipient' && !draft.recipient_type) {
        await setStage('quantity');
        const quantity = Number(draft.quantity) || 1;
        return ctx.show(`${header(title)}\n\n${esc(telegramGiftLabel(gift))}\nتعداد انتخاب شده: <b>${num(quantity)}</b>\nمبلغ: <b>${money(gift.price * quantity)}</b>`, kb(
          [btn('➖ کم کردن', `tg:q:${pid}:m1`), btn(`تعداد: ${num(quantity)}`, `tg:q:${pid}:same`), btn('➕ اضافه کردن', `tg:q:${pid}:p1`)],
          [btn('➖ ۱۰', `tg:q:${pid}:m10`), btn('➕ ۱۰', `tg:q:${pid}:p10`)],
          [btn('✅ ادامه', `tg:next:${pid}`)], telegramBackButton(pid)
        ));
      }
    }
    if (!draft.recipient_type) {
      await setStage('recipient');
      return startWizard(ctx, 'telegram_recipient', { productId: pid, kind, months: kind === 'premium' ? draft.months : undefined, name: ctx.from.first_name || ctx.from.username || 'من' });
    }
  }
  if (kind === 'boost') {
    if (!draft.guarantee) {
      await setStage('mode');
      return ctx.show(`${header(title)}\n\n🚀 نوع بوست را انتخاب کنید:\nکانال باید عمومی (Public) باشد.`, kb(
        [btn('🛡 با جبران ریزش (تضمینی)', `tg:mode:${pid}:yes`)],
        [btn('🚀 بدون جبران ریزش (بدون تضمین)', `tg:mode:${pid}:no`)], telegramBackButton(pid)
      ));
    }
    if (draft.guarantee === 'yes' && !BOOST_PLANS.some((p) => p.key === draft.range)) {
      await setStage('range');
      const rows = [];
      for (const plan of BOOST_PLANS) {
        const price = await getTelegramPrice(ctx.env, product, `boost:${plan.key}`);
        rows.push([btn(`${plan.label} (تضمینی) — ${price ? `${money(price)} / بوست` : 'قیمت تعیین نشده'}`, `tg:range:${pid}:${plan.key}`)]);
      }
      rows.push(telegramBackButton(pid));
      return ctx.show(`${header(title)}\n\n🛡 بازه تضمین را انتخاب کنید:`, kb(...rows));
    }
    if (telegramQuantity(draft.quantity, 1, 20000) === null) {
      await setStage('quantity');
      return startWizard(ctx, 'telegram_boost_quantity', { productId: pid, kind });
    }
    if (!telegramPublicLink(draft.target)) {
      await setStage('link');
      return startWizard(ctx, 'telegram_channel', { productId: pid, kind });
    }
  }
  if (kind === 'reaction') {
    if (telegramQuantity(draft.quantity) === null) {
      await setStage('quantity');
      return startWizard(ctx, 'telegram_reaction_quantity', { productId: pid, kind });
    }
    if (!telegramPublicLink(draft.target, true)) {
      await setStage('link');
      return startWizard(ctx, 'telegram_post', { productId: pid, kind });
    }
  }
  return buyView(ctx, pid);
}

export async function telegramAction(ctx, action, pid, value = '') {
  const product = await db(ctx.env).first('SELECT * FROM products WHERE id = ? AND is_active = 1', pid);
  if (!product || (await getProductServiceType(ctx.env, product)) !== 'telegram') return ctx.answer('خدمت در دسترس نیست');
  const kind = await getTelegramKind(ctx.env, product);
  if (!kind) return ctx.answer('خدمت نامعتبر است');
  let draft = await telegramDraft(ctx, product, kind);
  if (action === 'cancel') {
    await clearSession(ctx.env, ctx.chatId);
    await clearPurchaseDraft(ctx.env, ctx.chatId, pid);
    await ctx.answer('خرید لغو شد');
    return productView(ctx, pid);
  }
  if (action === 'confirm') {
    if (!telegramSelectionComplete(kind, draft)) return telegramFlow(ctx, product, kind);
    await storeTelegramDraft(ctx, product, kind, { confirmed: true });
    return buyView(ctx, pid);
  }
  if (action === 'self') {
    await clearSession(ctx.env, ctx.chatId);
    await storeTelegramDraft(ctx, product, kind, { recipient_type: 'self', recipient: ctx.from.username || null, recipient_user_id: ctx.userId, confirmed: false });
    return buyView(ctx, pid);
  }
  if (action === 'back') {
    await clearSession(ctx.env, ctx.chatId);
    const stage = draft.stage;
    if (kind === 'stars' && stage === 'recipient') await storeTelegramDraft(ctx, product, kind, { quantity: null, recipient_type: null, recipient: null, confirmed: false, stage: 'quantity' });
    else if (kind === 'premium' && stage === 'recipient') await storeTelegramDraft(ctx, product, kind, { months: null, recipient_type: null, recipient: null, confirmed: false, stage: 'plan' });
    else if (kind === 'gift' && stage === 'recipient') await storeTelegramDraft(ctx, product, kind, { recipient_type: null, recipient: null, confirmed: false, stage: 'quantity' });
    else if (kind === 'gift' && stage === 'quantity') await storeTelegramDraft(ctx, product, kind, { gift_id: null, quantity: null, confirmed: false, stage: 'item' });
    else if (kind === 'gift' && stage === 'item') await storeTelegramDraft(ctx, product, kind, { category: null, gift_id: null, confirmed: false, stage: 'category' });
    else if (kind === 'boost' && stage === 'link') await storeTelegramDraft(ctx, product, kind, { target: null, quantity: null, confirmed: false, stage: 'quantity' });
    else if (kind === 'boost' && stage === 'quantity') await storeTelegramDraft(ctx, product, kind, { quantity: null, range: null, range_label: null, guarantee: draft.guarantee === 'yes' ? 'yes' : null, confirmed: false, stage: draft.guarantee === 'yes' ? 'range' : 'mode' });
    else if (kind === 'boost' && stage === 'range') await storeTelegramDraft(ctx, product, kind, { guarantee: null, range: null, range_label: null, confirmed: false, stage: 'mode' });
    else if (kind === 'reaction' && stage === 'link') await storeTelegramDraft(ctx, product, kind, { target: null, quantity: null, confirmed: false, stage: 'quantity' });
    else {
      await clearPurchaseDraft(ctx.env, ctx.chatId, pid);
      return productView(ctx, pid);
    }
    return telegramFlow(ctx, product, kind);
  }
  if (action === 'plan' && kind === 'premium') {
    if (!PREMIUM_PLANS.some((p) => p.key === value)) return ctx.answer('پلن نامعتبر است');
    const price = await getTelegramPrice(ctx.env, product, `premium:${value}`);
    if (!price) return ctx.answer('این پلن قیمت‌گذاری نشده است');
    if (String(draft.months) === value && draft.recipient_type) return buyView(ctx, pid);
    await clearSession(ctx.env, ctx.chatId);
    await storeTelegramDraft(ctx, product, kind, { months: value, confirmed: false });
    return telegramFlow(ctx, product, kind);
  }
  if (action === 'category' && kind === 'gift') {
    if (!['regular', 'seasonal'].includes(value)) return ctx.answer('دسته نامعتبر است');
    await storeTelegramDraft(ctx, product, kind, { category: value, gift_id: null, quantity: null, recipient_type: null, recipient: null, confirmed: false });
    return telegramFlow(ctx, product, kind);
  }
  if (action === 'gift' && kind === 'gift') {
    const gift = await getTelegramGift(ctx.env, value);
    if (!gift || !gift.is_active || gift.category !== draft.category) return ctx.answer('این گیفت در دسترس نیست');
    await storeTelegramDraft(ctx, product, kind, { gift_id: gift.id, gift_title: gift.title, gift_icon: gift.icon, gift_stars: gift.stars, quantity: 1, gift_hidden: true, recipient_type: null, recipient: null, confirmed: false, stage: 'quantity' });
    return telegramFlow(ctx, product, kind);
  }
  if (action === 'q' && kind === 'gift') {
    const delta = { m1: -1, p1: 1, m10: -10, p10: 10 }[value];
    if (value === 'same') return ctx.answer(`تعداد: ${num(draft.quantity || 1)}`);
    if (!delta) return ctx.answer('مقدار نامعتبر است');
    const gift = await getTelegramGift(ctx.env, draft.gift_id);
    if (!gift) return ctx.answer('ابتدا گیفت را انتخاب کنید');
    const quantity = Math.max(1, (Number(draft.quantity) || 1) + delta);
    if (!Number.isSafeInteger(quantity) || !Number.isSafeInteger(gift.price * quantity)) return ctx.answer('تعداد بیش از حد مجاز است');
    await storeTelegramDraft(ctx, product, kind, { quantity, confirmed: false });
    return telegramFlow(ctx, product, kind);
  }
  if (action === 'next' && kind === 'gift') {
    await storeTelegramDraft(ctx, product, kind, { stage: 'recipient' });
    return telegramFlow(ctx, product, kind);
  }
  if (action === 'hide' && kind === 'gift') {
    await storeTelegramDraft(ctx, product, kind, { gift_hidden: draft.gift_hidden === false, confirmed: false });
    return buyView(ctx, pid);
  }
  if (action === 'message' && kind === 'gift') return startWizard(ctx, 'telegram_gift_message', { productId: pid, kind });
  if (action === 'time' && kind === 'gift') return ctx.show(`${header('⏰ زمان ارسال گیفت')}\n\nزمان ارسال را انتخاب کنید. ارسال زمان‌بندی‌شده توسط مدیریت انجام می‌شود.`, kb(
    [btn('⚡ آنی', `tg:instant:${pid}`)], [btn('📅 زمان دلخواه', `tg:schedule:${pid}`)], backTo(`buy:${pid}`, '🔙 بازگشت به فاکتور')
  ));
  if (action === 'instant' && kind === 'gift') {
    await storeTelegramDraft(ctx, product, kind, { gift_time: null, confirmed: false });
    return buyView(ctx, pid);
  }
  if (action === 'schedule' && kind === 'gift') return startWizard(ctx, 'telegram_gift_time', { productId: pid, kind });
  if (action === 'emoji' && kind === 'reaction') return startWizard(ctx, 'telegram_reaction_emoji', { productId: pid, kind });
  if (action === 'mode' && kind === 'boost') {
    if (!['yes', 'no'].includes(value)) return ctx.answer('گزینه نامعتبر است');
    await storeTelegramDraft(ctx, product, kind, { guarantee: value, range: null, range_label: null, quantity: null, target: null, confirmed: false });
    return telegramFlow(ctx, product, kind);
  }
  if (action === 'range' && kind === 'boost') {
    const plan = BOOST_PLANS.find((p) => p.key === value);
    if (!plan) return ctx.answer('بازه نامعتبر است');
    const price = await getTelegramPrice(ctx.env, product, `boost:${value}`);
    if (!price) return ctx.answer('این پلن قیمت‌گذاری نشده است');
    await storeTelegramDraft(ctx, product, kind, { range: value, range_label: plan.label, quantity: null, target: null, confirmed: false });
    return telegramFlow(ctx, product, kind);
  }
  await ctx.answer('دکمه نامعتبر است');
}

export async function couponStart(ctx, pid) {
  await startWizard(
    {
      ...ctx,
      reply: ctx.reply.bind(ctx),
    },
    'coupon_code',
    { productId: pid }
  );
}

export async function couponRemove(ctx, pid) {
  const env = ctx.env;
  const session = await getSession(env, ctx.chatId);
  const coupons = { ...((session.data && session.data.coupons) || {}) };
  delete coupons[pid];
  await setSession(env, ctx.chatId, session.state || 'idle', { ...session.data, coupons });
  await ctx.answer('کد تخفیف حذف شد');
  await buyView(ctx, pid);
}

export async function payWalletStart(ctx, pid) {
  const env = ctx.env;
  const d = db(env);
  const p = await d.first('SELECT * FROM products WHERE id = ? AND is_active = 1', pid);
  if (!p) {
    await ctx.answer('محصول یافت نشد');
    return;
  }
  const details = await purchaseDetails(env, p, ctx.chatId);
  if (!details.ready) return buyView(ctx, pid);
  if (details.selection && details.selection.kind && !details.selection.confirmed) {
    await ctx.answer('ابتدا فاکتور را تایید کنید');
    return buyView(ctx, pid);
  }
  const pr = await priceWithCoupon(env, ctx.chatId, { ...p, price: details.price });
  const productTitle = details.selection && details.selection.kind === 'boost' ? boostProductTitle(p.title) : p.title;
  const res = await d.run(
    'UPDATE users SET balance = balance - ? WHERE id = ? AND balance >= ?',
    pr.total,
    ctx.userId,
    pr.total
  );
  if (changesOf(res) === 0) {
    await ctx.answer('موجودی کافی نیست');
    await ctx.reply(
      `${header('👛 موجودی ناکافی')}\n\nبرای پرداخت این سفارش موجودی کیف پول شما کافی نیست.\n💰 مبلغ لازم: <b>${money(pr.total)}</b>\n👛 موجودی شما: <b>${money((await getUser(env, ctx.userId)).balance)}</b>`,
      kb([btn('💳 شارژ کیف پول', 'wl:charge')], backTo(`prod:${p.id}`, '🔙 بازگشت'))
    );
    return;
  }
  const now = nowIso();
  const orderRes = await d.run(
    `INSERT INTO orders (user_id, product_id, product_title, price, discount, total, coupon_code, payment_method, status, paid_at, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, 'wallet', 'paid', ?, ?)`,
    ctx.userId,
    p.id,
    productTitle,
    pr.price,
    pr.discount,
    pr.total,
    pr.code,
    now,
    now
  );
  const orderId = lastIdOf(orderRes);
  if (details.selection) {
    await saveOrderSelection(env, orderId, details.selection);
    await clearPurchaseDraft(env, ctx.chatId, pid);
  }
  await d.run(
    `INSERT INTO transactions (user_id, amount, type, status, ref, note, balance_after, created_at)
     VALUES (?, ?, 'purchase', 'done', ?, ?, (SELECT balance FROM users WHERE id = ?), ?)`,
    ctx.userId,
    -pr.total,
    `order:${orderId}`,
    `پرداخت سفارش ${orderCode(orderId)}`,
    ctx.userId,
    now
  );
  if (pr.code) await d.run('UPDATE coupons SET used_count = used_count + 1 WHERE code = ?', pr.code);
  // پاک کردن کد تخفیف مصرف‌شده
  const session = await getSession(env, ctx.chatId);
  if (session.data && session.data.coupons) {
    const coupons = { ...session.data.coupons };
    delete coupons[pid];
    await setSession(env, ctx.chatId, session.state || 'idle', { ...session.data, coupons });
  }
  await ctx.answer('پرداخت با موفقیت انجام شد ✅');
  await ctx.reply(
    `${header('✅ پرداخت موفق')}\n\n🧾 شماره سفارش: <code>${orderCode(orderId)}</code>\n💰 مبلغ: ${money(pr.total)}\n👛 موجودی جدید: ${money((await getUser(env, ctx.userId)).balance)}\n\n⏳ سفارش شما در انتظار تحویل توسط مدیریت است؛ پس از تحویل به شما اطلاع داده می‌شود.`
  );
  await notifyAdminSale(env, ctx.tg, orderId);
  await ctx.reply(
    `برای مشاهده سفارش‌ها از بخش «📦 سفارشات من» استفاده کنید.`,
    kb([btn('📦 سفارشات من', 'm:orders'), btn('🏠 منوی اصلی', 'm:home')])
  );
}

export async function payCardStart(ctx, pid) {
  const env = ctx.env;
  const d = db(env);
  const settings = await getSettings(env);
  const p = await d.first('SELECT * FROM products WHERE id = ? AND is_active = 1', pid);
  if (!p) {
    await ctx.answer('محصول یافت نشد');
    return;
  }
  const details = await purchaseDetails(env, p, ctx.chatId);
  if (!details.ready) return buyView(ctx, pid);
  if (details.selection && details.selection.kind && !details.selection.confirmed) {
    await ctx.answer('ابتدا فاکتور را تایید کنید');
    return buyView(ctx, pid);
  }
  const pr = await priceWithCoupon(env, ctx.chatId, { ...p, price: details.price });
  const productTitle = details.selection && details.selection.kind === 'boost' ? boostProductTitle(p.title) : p.title;
  const now = nowIso();
  const res = await d.run(
    `INSERT INTO orders (user_id, product_id, product_title, price, discount, total, coupon_code, payment_method, status, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, 'card', 'awaiting_payment', ?)`,
    ctx.userId,
    p.id,
    productTitle,
    pr.price,
    pr.discount,
    pr.total,
    pr.code,
    now
  );
  const orderId = lastIdOf(res);
  if (details.selection) {
    await saveOrderSelection(env, orderId, details.selection);
    await clearPurchaseDraft(env, ctx.chatId, pid);
  }
  await setSession(env, ctx.chatId, 'receipt:order', { order_id: orderId });
  const selection = await selectionText(details.selection, env);
  const text =
    `${header('🏦 پرداخت کارت‌به‌کارت')}\n\n` +
    `🧾 شماره سفارش: <code>${orderCode(orderId)}</code>\n` +
    `🏷 محصول: <b>${esc(productTitle)}</b>\n` +
    (selection ? `${selection}\n` : '') +
    `💵 مبلغ قابل پرداخت: <b>${money(pr.total)}</b>\n\n` +
    `${SEP}\n` +
    `💳 شماره کارت:\n<code>${esc(settings.card_number)}</code>\n` +
    `👤 به نام: <b>${esc(settings.card_owner)}</b>\n` +
    `${SEP}\n` +
    `${settings.payment_note || ''}\n\n` +
    `📸 پس از واریز، <b>تصویر رسید پرداخت</b> را همین‌جا ارسال کنید.`;
  await ctx.show(text, kb([btn('❌ لغو سفارش', `ordcancel:${orderId}`)], backTo(`prod:${p.id}`, '🔙 بازگشت')));
}

export async function cancelOrder(ctx, orderId) {
  const env = ctx.env;
  const d = db(env);
  const o = await d.first('SELECT * FROM orders WHERE id = ? AND user_id = ?', orderId, ctx.userId);
  if (!o) {
    await ctx.answer('سفارش یافت نشد');
    return;
  }
  if (!['awaiting_payment', 'awaiting_review'].includes(o.status)) {
    await ctx.answer('این سفارش قابل لغو نیست');
    return;
  }
  await d.run("UPDATE orders SET status = 'canceled' WHERE id = ?", orderId);
  await clearSession(env, ctx.chatId);
  await ctx.answer('سفارش لغو شد');
  await ctx.show(
    `${header('🚫 سفارش لغو شد')}\n\n🧾 ${orderCode(orderId)}\nاگر مبلغی واریز کرده‌اید با پشتیبانی تماس بگیرید.`,
    kb([btn('📦 سفارشات من', 'm:orders'), btn('🏠 منوی اصلی', 'm:home')])
  );
}

// ─────────────────────────────────────────────────────────────
// تحویل محصول و پورسانت
// ─────────────────────────────────────────────────────────────
export async function deliverOrder(env, tg, orderId) {
  const d = db(env);
  const o = await d.first('SELECT * FROM orders WHERE id = ?', orderId);
  if (!o) return { ok: false, reason: 'not_found' };
  if (!['paid', 'delivered'].includes(o.status)) return { ok: false, reason: 'unpaid' };
  const p = o.product_id ? await d.first('SELECT * FROM products WHERE id = ?', o.product_id) : null;
  const selection = await selectionText(await getOrderSelection(env, orderId), env);
  const cap =
    `✅ <b>سفارش شما تحویل داده شد</b>\n${SEP}\n` +
    `🧾 شماره سفارش: <code>${orderCode(o.id)}</code>\n` +
    `🏷 محصول: <b>${esc(o.product_title)}</b>\n` +
    (selection ? `${selection}\n` : '') +
    `💰 مبلغ: ${money(o.total)}\n\n` +
    `از خرید شما سپاسگزاریم 🖤 <b>AT STORE</b>`;

  const failed = (result) => result && result.ok === false;
  const items = await getOrderDeliveryItems(env, orderId);
  for (const item of items) {
    if (o.status === 'paid' && item.sent_at) continue;
    try {
      if (!(await sendOrderDeliveryItem(tg, o.user_id, item))) return { ok: false, reason: 'send_failed' };
    } catch { return { ok: false, reason: 'send_failed' }; }
    if (o.status === 'paid') await markOrderDeliveryItemSent(env, orderId, item.id);
  }
  if (p && p.file_file_id) {
    const opts = { caption: cut(cap, 1000) };
    let result;
    if (p.file_type === 'video') result = await tg.sendVideo(o.user_id, p.file_file_id, opts);
    else if (p.file_type === 'photo') result = await tg.sendPhoto(o.user_id, p.file_file_id, opts);
    else if (p.file_type === 'audio') {
      result = await tg.sendAudio(o.user_id, p.file_file_id, {});
      if (!failed(result)) result = await tg.sendMessage(o.user_id, cap);
    } else result = await tg.sendDocument(o.user_id, p.file_file_id, opts);
    if (failed(result)) return { ok: false, reason: 'send_failed' };
  } else if (failed(await tg.sendMessage(o.user_id, cap))) return { ok: false, reason: 'send_failed' };

  if (p && p.delivery_text) {
    const result = await tg.sendMessage(
      o.user_id,
      `🔑 <b>اطلاعات تحویل سفارش ${orderCode(o.id)}</b>\n\n<code>${esc(p.delivery_text)}</code>`
    );
    if (failed(result)) return { ok: false, reason: 'send_failed' };
  }

  if (o.status !== 'delivered') {
    const now = nowIso();
    await d.run(
      "UPDATE orders SET status = 'delivered', delivered_at = ?, paid_at = COALESCE(paid_at, ?) WHERE id = ? AND status = 'paid'",
      now,
      now,
      o.id
    );
  }
  await payCommission(env, tg, o);
  return { ok: true };
}

export async function payCommission(env, tg, order) {
  const d = db(env);
  const o = await d.first('SELECT * FROM orders WHERE id = ?', order.id);
  if (!o || o.status !== 'delivered' || o.commission_paid) return;
  const claimed = await d.run("UPDATE orders SET commission_paid = 1 WHERE id = ? AND commission_paid = 0 AND status = 'delivered'", o.id);
  if (!changesOf(claimed)) return;
  const buyer = await d.first('SELECT * FROM users WHERE id = ?', o.user_id);
  if (!buyer || !buyer.referrer_id) return;
  const pct = Number(await getSetting(env, 'ref_percent', '10')) || 0;
  if (pct <= 0) return;
  const amount = Math.floor((Number(o.total) * pct) / 100);
  if (amount <= 0) return;
  const ok = await changeBalance(
    env,
    buyer.referrer_id,
    amount,
    'commission',
    `پورسانت خرید ${orderCode(o.id)}`,
    `order:${o.id}`
  );
  if (ok) {
    await tg.sendMessage(
      buyer.referrer_id,
      `🎁 <b>پورسانت جدید!</b>\n${SEP}\n👤 یکی از زیرمجموعه‌های شما خرید کرد.\n🧾 سفارش: <code>${orderCode(o.id)}</code>\n💰 مبلغ خرید: ${money(o.total)}\n🎯 پورسانت شما (${num(pct)}٪): <b>${money(amount)}</b>\n\nبه کیف پول شما اضافه شد.`
    );
  }
}

export async function notifyAdminSale(env, tg, orderId) {
  const d = db(env);
  const o = await d.first('SELECT * FROM orders WHERE id = ?', orderId);
  const adminId = await getAdminChatId(env);
  if (!o || !adminId) return;
  const u = await d.first('SELECT * FROM users WHERE id = ?', o.user_id);
  const selection = await selectionText(await getOrderSelection(env, orderId), env);
  await tg.sendMessage(
    adminId,
    `💰 <b>فروش جدید (پرداخت با کیف پول)</b>\n${SEP}\n🧾 سفارش: <code>${orderCode(o.id)}</code>\n🏷 ${esc(o.product_title)}\n${selection ? `${selection}\n` : ''}💵 ${money(o.total)}\n👤 ${esc(u ? u.first_name || '' : '')} | <code>${o.user_id}</code>\n⏳ در انتظار تحویل دستی توسط مدیریت`,
    { reply_markup: kb([btn('📦 مشاهده و ثبت تحویل', `adm:od:${o.id}`)]) }
  );
}

// ─────────────────────────────────────────────────────────────
// پردازش رسید (سفارش / شارژ کیف پول)
// ─────────────────────────────────────────────────────────────
export async function handleMediaSession(ctx) {
  const env = ctx.env;
  const msg = ctx.message || {};
  const session = await getSession(env, ctx.chatId);
  const state = session.state || '';

  const fileId = pickImageOrDoc(msg);
  const isReceiptState = state === 'receipt:order' || state === 'receipt:charge';
  if (!isReceiptState) return false;

  if (!fileId) {
    await ctx.reply('📸 لطفاً تصویر رسید پرداخت را ارسال کنید (عکس یا فایل تصویری).');
    return true;
  }

  const d = db(env);
  const adminId = await getAdminChatId(env);

  if (state === 'receipt:order') {
    const orderId = Number(session.data.order_id) || 0;
    const o = await d.first('SELECT * FROM orders WHERE id = ? AND user_id = ?', orderId, ctx.userId);
    if (!o) {
      await clearSession(env, ctx.chatId);
      await ctx.reply('❌ سفارش یافت نشد. لطفاً از ابتدا اقدام کنید.');
      return true;
    }
    if (o.status !== 'awaiting_payment') {
      await clearSession(env, ctx.chatId);
      await ctx.reply('ℹ️ وضعیت این سفارش تغییر کرده است.');
      return true;
    }
    await d.run(
      "UPDATE orders SET receipt_file_id = ?, receipt_msg_id = ?, status = 'awaiting_review' WHERE id = ?",
      fileId,
      msg.message_id || null,
      o.id
    );
    await clearSession(env, ctx.chatId);
    await ctx.reply(
      `${header('🕓 رسید دریافت شد')}\n\n🧾 سفارش: <code>${orderCode(o.id)}</code>\n💰 مبلغ: ${money(o.total)}\n\n⏳ رسید شما برای بررسی به مدیریت ارسال شد. پس از تایید پرداخت، سفارش در انتظار تحویل دستی توسط مدیریت می‌ماند.`,
      kb([btn('📦 سفارشات من', 'm:orders'), btn('🏠 منوی اصلی', 'm:home')])
    );
    if (adminId) {
      const u = await d.first('SELECT * FROM users WHERE id = ?', o.user_id);
      const selection = await selectionText(await getOrderSelection(env, o.id), env);
      await ctx.tg.sendPhoto(adminId, fileId, {
        caption:
          `🧾 <b>رسید پرداخت جدید (کارت‌به‌کارت)</b>\n${SEP}\n` +
          `🧾 سفارش: <code>${orderCode(o.id)}</code>\n` +
          `🏷 محصول: ${esc(o.product_title)}\n` +
          (selection ? `${selection}\n` : '') +
          `💵 مبلغ: <b>${money(o.total)}</b>\n` +
          `👤 کاربر: ${esc((u && u.first_name) || '')}${u && u.username ? ' | @' + esc(u.username) : ''}\n` +
          `🆔 <code>${o.user_id}</code>`,
        reply_markup: kb(
          [btn('✅ تایید پرداخت', `adm:orok:${o.id}`), btn('❌ رد پرداخت', `adm:orno:${o.id}`)],
          [btn('👤 پروفایل کاربر', `adm:uv:${o.user_id}`)]
        ),
      });
    }
    return true;
  }

  if (state === 'receipt:charge') {
    const amount = Number(session.data.amount) || 0;
    if (amount <= 0) {
      await clearSession(env, ctx.chatId);
      await ctx.reply('❌ مبلغ نامعتبر است.');
      return true;
    }
    const now = nowIso();
    const res = await d.run(
      `INSERT INTO transactions (user_id, amount, type, status, ref, receipt_file_id, note, created_at)
       VALUES (?, ?, 'charge', 'pending', ?, ?, ?, ?)`,
      ctx.userId,
      amount,
      `charge:${ctx.userId}:${Date.now()}`,
      fileId,
      'درخواست شارژ کیف پول',
      now
    );
    const txId = lastIdOf(res);
    await clearSession(env, ctx.chatId);
    await ctx.reply(
      `${header('🕓 درخواست شارژ ثبت شد')}\n\n💰 مبلغ: <b>${money(amount)}</b>\n🧾 شماره درخواست: <code>#${txId}</code>\n\n⏳ پس از بررسی و تایید مدیریت، مبلغ به کیف پول شما اضافه می‌شود.`,
      kb([btn('💰 کیف پول', 'm:wallet'), btn('🏠 منوی اصلی', 'm:home')])
    );
    if (adminId) {
      const u = await d.first('SELECT * FROM users WHERE id = ?', ctx.userId);
      await ctx.tg.sendPhoto(adminId, fileId, {
        caption:
          `💳 <b>درخواست شارژ کیف پول</b>\n${SEP}\n` +
          `🧾 درخواست: <code>#${txId}</code>\n` +
          `💰 مبلغ: <b>${money(amount)}</b>\n` +
          `👤 کاربر: ${esc((u && u.first_name) || '')}${u && u.username ? ' | @' + esc(u.username) : ''}\n` +
          `🆔 <code>${ctx.userId}</code>\n` +
          `👛 موجودی فعلی: ${money((u && u.balance) || 0)}`,
        reply_markup: kb(
          [btn('✅ تایید شارژ', `adm:wok:${txId}`), btn('❌ رد درخواست', `adm:wno:${txId}`)],
          [btn('👤 پروفایل کاربر', `adm:uv:${ctx.userId}`)]
        ),
      });
    }
    return true;
  }
  return false;
}

function pickImageOrDoc(msg) {
  if (msg.photo && msg.photo.length) return msg.photo[msg.photo.length - 1].file_id;
  if (msg.document && /^image\//.test(msg.document.mime_type || '')) return msg.document.file_id;
  if (msg.document) return msg.document.file_id;
  return null;
}

// ─────────────────────────────────────────────────────────────
// پروفایل
// ─────────────────────────────────────────────────────────────
export async function profile(ctx) {
  const env = ctx.env;
  const d = db(env);
  const u = await d.first('SELECT * FROM users WHERE id = ?', ctx.userId);
  const agg = await d.first(
    `SELECT COUNT(*) AS cnt, COALESCE(SUM(total),0) AS sum FROM orders WHERE user_id = ? AND status = 'delivered'`,
    ctx.userId
  );
  const refs = await d.first('SELECT COUNT(*) AS cnt FROM users WHERE referrer_id = ?', ctx.userId);
  const earned = await d.first(
    `SELECT COALESCE(SUM(amount),0) AS s FROM transactions WHERE user_id = ? AND type = 'commission' AND status = 'done'`,
    ctx.userId
  );
  const text =
    `${header('👤 پروفایل من')}\n\n` +
    `🏷 نام: <b>${esc(u.first_name || '—')} ${esc(u.last_name || '')}</b>\n` +
    `🔗 نام کاربری: ${u.username ? '@' + esc(u.username) : '—'}\n` +
    `🆔 آیدی عددی: <code>${u.id}</code>\n` +
    `📅 تاریخ عضویت: ${faDate(u.joined_at)}\n` +
    `${SEP}\n` +
    `📦 تعداد خریدها: <b>${num(agg.cnt)}</b>\n` +
    `💵 مجموع خریدها: <b>${money(agg.sum)}</b>\n` +
    `👥 تعداد زیرمجموعه‌ها: <b>${num(refs.cnt)}</b>\n` +
    `🎁 درآمد از دعوت: <b>${money(earned.s)}</b>\n` +
    `👛 موجودی کیف پول: <b>${money(u.balance)}</b>` +
    (u.is_blocked ? `\n\n🚫 وضعیت: مسدود` : '');
  await ctx.show(text, kb([btn('💰 کیف پول', 'm:wallet'), btn('📦 سفارشات من', 'm:orders')], backTo('m:home', '🏠 منوی اصلی')));
}

// ─────────────────────────────────────────────────────────────
// کیف پول
// ─────────────────────────────────────────────────────────────
export async function walletHome(ctx) {
  const env = ctx.env;
  const d = db(env);
  const u = await getUser(env, ctx.userId);
  const pending = await d.first(
    `SELECT COUNT(*) AS cnt FROM transactions WHERE user_id = ? AND type = 'charge' AND status = 'pending'`,
    ctx.userId
  );
  const text =
    `${header('💰 کیف پول')}\n\n` +
    `👛 موجودی فعلی: <b>${money(u.balance)}</b>\n` +
    `🕓 درخواست‌های در انتظار: ${num(pending.cnt)}\n\n` +
    `با شارژ کیف پول می‌توانید بدون تایید دستی پرداخت خرید کنید؛ تحویل همه محصولات پس از ثبت مدیریت انجام می‌شود.`;
  await ctx.show(
    text,
    kb(
      [btn('💳 شارژ کیف پول', 'wl:charge')],
      [btn('📜 تاریخچه تراکنش‌ها', 'wl:hist')],
      backTo('m:home', '🏠 منوی اصلی')
    )
  );
}

export async function walletChargeStart(ctx) {
  const env = ctx.env;
  const settings = await getSettings(env);
  const min = Number(settings.min_charge || 10000);
  await startWizard(ctx, 'charge_amount', { min }, {});
}

export async function walletHistory(ctx, page = 1) {
  const env = ctx.env;
  const d = db(env);
  const per = 8;
  const total = await d.first('SELECT COUNT(*) AS c FROM transactions WHERE user_id = ?', ctx.userId);
  const pages = Math.max(1, Math.ceil(total.c / per));
  const p = Math.min(Math.max(1, page), pages);
  const rows = await d.all(
    'SELECT * FROM transactions WHERE user_id = ? ORDER BY id DESC LIMIT ? OFFSET ?',
    ctx.userId,
    per,
    (p - 1) * per
  );
  if (!rows.length) {
    await ctx.show(
      `${header('📜 تاریخچه تراکنش‌ها')}\n\n📭 هنوز تراکنشی ثبت نشده است.`,
      kb(backTo('m:wallet', '🔙 بازگشت به کیف پول'))
    );
    return;
  }
  const lines = rows.map((t) => {
    const sign = t.amount >= 0 ? '➕' : '➖';
    return (
      `${sign} <b>${money(Math.abs(t.amount))}</b> — ${esc(TX_TYPE[t.type] || t.type)}\n` +
      `   ${txStatusText(t.status)} | ${faDate(t.created_at)}`
    );
  });
  const nav = [];
  if (p > 1) nav.push(btn('◀️ جدیدتر', `wl:hist:${p - 1}`));
  if (p < pages) nav.push(btn('قدیمی‌تر ▶️', `wl:hist:${p + 1}`));
  const rowsKb = [];
  if (nav.length) rowsKb.push(nav);
  rowsKb.push(backTo('m:wallet', '🔙 بازگشت به کیف پول'));
  await ctx.show(
    `${header('📜 تاریخچه تراکنش‌ها')}\n\n${lines.join('\n\n')}\n\n${SEP}\nصفحه ${num(p)} از ${num(pages)}`,
    kb(...rowsKb)
  );
}

// ─────────────────────────────────────────────────────────────
// زیرمجموعه‌گیری
// ─────────────────────────────────────────────────────────────
export async function referralHome(ctx) {
  const env = ctx.env;
  const settings = await getSettings(env);
  if (settings.ref_enabled === '0') {
    await ctx.answer('این بخش غیرفعال است');
    await ctx.show(disabledText(), kb(backTo('m:home')));
    return;
  }
  const d = db(env);
  let botUsername = settings.bot_username;
  if (!botUsername) {
    const me = await ctx.tg.getMe();
    if (me && me.ok && me.result && me.result.username) {
      botUsername = me.result.username;
      await setSetting(env, 'bot_username', botUsername);
    }
  }
  const refs = await d.first('SELECT COUNT(*) AS cnt FROM users WHERE referrer_id = ?', ctx.userId);
  const earned = await d.first(
    `SELECT COALESCE(SUM(amount),0) AS s FROM transactions WHERE user_id = ? AND type = 'commission' AND status = 'done'`,
    ctx.userId
  );
  const invited = await d.first(
    `SELECT COUNT(*) AS cnt FROM users u JOIN orders o ON o.user_id = u.id
     WHERE u.referrer_id = ? AND o.status = 'delivered'`,
    ctx.userId
  );
  const link = botUsername ? `https://t.me/${botUsername}?start=ref_${ctx.userId}` : 'لینک در دسترس نیست';
  const text =
    `${header('👥 زیرمجموعه‌گیری')}\n\n` +
    `🔗 لینک دعوت اختصاصی شما:\n<code>${esc(link)}</code>\n\n` +
    `${SEP}\n` +
    `👥 تعداد زیرمجموعه‌ها: <b>${num(refs.cnt)}</b>\n` +
    `🛍 خریدهای زیرمجموعه‌ها: <b>${num(invited.cnt)}</b>\n` +
    `🎁 درآمد شما از دعوت: <b>${money(earned.s)}</b>\n` +
    `🎯 درصد پورسانت فعلی: <b>${num(settings.ref_percent)}٪</b>\n\n` +
    `با ارسال لینک خود به دوستانتان، از هر خرید آن‌ها پورسانت دریافت کنید.`;
  const rows = [
    [btn('📋 لیست زیرمجموعه‌ها', 'ref:list')],
    [btn('💰 کیف پول', 'm:wallet')],
    backTo('m:home', '🏠 منوی اصلی'),
  ];
  await ctx.show(text, kb(...rows));
}

export async function referralList(ctx, page = 1) {
  const env = ctx.env;
  const d = db(env);
  const per = 10;
  const total = await d.first('SELECT COUNT(*) AS c FROM users WHERE referrer_id = ?', ctx.userId);
  const pages = Math.max(1, Math.ceil(total.c / per));
  const p = Math.min(Math.max(1, page), pages);
  const rows = await d.all(
    'SELECT * FROM users WHERE referrer_id = ? ORDER BY joined_at DESC LIMIT ? OFFSET ?',
    ctx.userId,
    per,
    (p - 1) * per
  );
  if (!rows.length) {
    await ctx.show(
      `${header('📋 زیرمجموعه‌ها')}\n\n📭 هنوز کسی با لینک شما وارد نشده است.`,
      kb(backTo('m:ref', '🔙 بازگشت'))
    );
    return;
  }
  const lines = rows.map((u, i) => {
    const n = (p - 1) * per + i + 1;
    return `${n}. ${esc(u.first_name || 'کاربر')}${u.username ? ` (@${esc(u.username)})` : ''}\n   📅 ${faDateOnly(u.joined_at)}`;
  });
  const nav = [];
  if (p > 1) nav.push(btn('◀️', `ref:list:${p - 1}`));
  if (p < pages) nav.push(btn('▶️', `ref:list:${p + 1}`));
  const rowsKb = [];
  if (nav.length) rowsKb.push(nav);
  rowsKb.push(backTo('m:ref', '🔙 بازگشت'));
  await ctx.show(
    `${header('📋 لیست زیرمجموعه‌ها')}\n\n${lines.join('\n')}\n\n${SEP}\n👥 مجموع: ${num(total.c)} | صفحه ${num(p)} از ${num(pages)}`,
    kb(...rowsKb)
  );
}

// ─────────────────────────────────────────────────────────────
// سفارشات من
// ─────────────────────────────────────────────────────────────
export async function myOrders(ctx, page = 1) {
  const env = ctx.env;
  const d = db(env);
  const per = 8;
  const total = await d.first('SELECT COUNT(*) AS c FROM orders WHERE user_id = ?', ctx.userId);
  const pages = Math.max(1, Math.ceil(total.c / per));
  const p = Math.min(Math.max(1, page), pages);
  const rows = await d.all(
    'SELECT * FROM orders WHERE user_id = ? ORDER BY id DESC LIMIT ? OFFSET ?',
    ctx.userId,
    per,
    (p - 1) * per
  );
  if (!rows.length) {
    await ctx.show(
      `${header('📦 سفارشات من')}\n\n📭 هنوز سفارشی ثبت نکرده‌اید.`,
      kb([btn('🛒 خرید', 'm:shop')], backTo('m:home', '🏠 منوی اصلی'))
    );
    return;
  }
  const rowsKb = rows.map((o) => [
    btn(`${cut(o.product_title, 22)} | ${orderStatusText(o.status).split(' ')[0]} ${money(o.total)}`, `ord:${o.id}`),
  ]);
  const nav = [];
  if (p > 1) nav.push(btn('◀️', `ords:${p - 1}`));
  if (p < pages) nav.push(btn('▶️', `ords:${p + 1}`));
  if (nav.length) rowsKb.push(nav);
  rowsKb.push(backTo('m:home', '🏠 منوی اصلی'));
  await ctx.show(
    `${header('📦 سفارشات من')}\n\n👆 روی هر سفارش بزنید تا جزئیات را ببینید.\n${SEP}\n📊 مجموع سفارش‌ها: ${num(total.c)} | صفحه ${num(p)} از ${num(pages)}`,
    kb(...rowsKb)
  );
}

export async function orderDetail(ctx, orderId) {
  const env = ctx.env;
  const d = db(env);
  const o = await d.first('SELECT * FROM orders WHERE id = ? AND user_id = ?', orderId, ctx.userId);
  if (!o) {
    await ctx.answer('سفارش یافت نشد');
    return;
  }
  const selection = await selectionText(await getOrderSelection(env, orderId), env);
  const text =
    `${header('🧾 جزئیات سفارش')}\n\n` +
    `🧾 شماره سفارش: <code>${orderCode(o.id)}</code>\n` +
    `🏷 محصول: <b>${esc(o.product_title)}</b>\n` +
    (selection ? `${selection}\n` : '') +
    `💰 قیمت: ${money(o.price)}\n` +
    (o.discount ? `🎟 تخفیف: -${money(o.discount)}\n` : '') +
    `💵 مبلغ نهایی: <b>${money(o.total)}</b>\n` +
    `💳 روش پرداخت: ${o.payment_method === 'wallet' ? 'کیف پول' : 'کارت‌به‌کارت'}\n` +
    `${SEP}\n` +
    `📌 وضعیت پرداخت: ${['paid', 'delivered'].includes(o.status) ? '✅ پرداخت شده' : o.status === 'awaiting_review' ? '🕓 در انتظار تایید' : o.status === 'awaiting_payment' ? '⏳ پرداخت نشده' : '❌ ' + orderStatusText(o.status)}\n` +
    `📦 وضعیت تحویل: ${o.status === 'delivered' ? '✅ تحویل داده شده' : o.status === 'paid' ? '⏳ در انتظار تحویل توسط مدیریت' : '⏳ در انتظار پرداخت/تایید'}\n` +
    `📅 تاریخ ثبت: ${faDate(o.created_at)}\n` +
    (o.delivered_at ? `✅ تاریخ تحویل: ${faDate(o.delivered_at)}\n` : '');
  const rows = [];
  if (o.status === 'awaiting_payment' && o.payment_method === 'card') {
    rows.push([btn('📸 ارسال رسید', `ordreceipt:${o.id}`), btn('❌ لغو سفارش', `ordcancel:${o.id}`)]);
  }
  if (o.status === 'awaiting_review') rows.push([btn('📸 ارسال رسید جدید', `ordreceipt:${o.id}`)]);
  rows.push(backTo('m:orders', '🔙 بازگشت به سفارشات'));
  await ctx.show(text, kb(...rows));
}

export async function orderRequestReceipt(ctx, orderId) {
  const env = ctx.env;
  const o = await db(env).first('SELECT * FROM orders WHERE id = ? AND user_id = ?', orderId, ctx.userId);
  if (!o) {
    await ctx.answer('سفارش یافت نشد');
    return;
  }
  if (!['awaiting_payment', 'awaiting_review'].includes(o.status)) {
    await ctx.answer('این سفارش در وضعیت فعلی نیاز به رسید ندارد');
    return;
  }
  await setSession(env, ctx.chatId, 'receipt:order', { order_id: o.id });
  await ctx.show(
    `${header('📸 ارسال رسید')}\n\n🧾 سفارش: <code>${orderCode(o.id)}</code>\n💵 مبلغ: ${money(o.total)}\n\nتصویر رسید پرداخت را ارسال کنید.`,
    kb(backTo(`ord:${o.id}`, '🔙 بازگشت'))
  );
}

// ─────────────────────────────────────────────────────────────
// آموزش
// ─────────────────────────────────────────────────────────────
export async function educationHome(ctx) {
  const env = ctx.env;
  const settings = await getSettings(env);
  if (settings.edu_enabled === '0') {
    await ctx.answer('بخش آموزش غیرفعال است');
    await ctx.show(disabledText(), kb(backTo('m:home')));
    return;
  }
  const d = db(env);
  const cats = await d.all(
    `SELECT c.*, (SELECT COUNT(*) FROM lessons l WHERE l.category_id = c.id AND l.is_active = 1) AS lc
     FROM edu_categories c WHERE c.is_active = 1 ORDER BY c.sort_order, c.id`
  );
  const loose = await d.first('SELECT COUNT(*) AS c FROM lessons WHERE (category_id IS NULL OR category_id = 0) AND is_active = 1');
  if (!cats.length && !(loose && loose.c)) {
    await ctx.show(`${header('📚 آموزش')}\n\n📭 در حال حاضر آموزشی منتشر نشده است.`, kb(backTo('m:home', '🏠 منوی اصلی')));
    return;
  }
  const rows = cats.map((c) => [btn(`${c.emoji || '📘'} ${c.title} (${num(c.lc)})`, `ec:${c.id}`)]);
  if (loose && loose.c) rows.push([btn(`📘 آموزش‌های عمومی (${num(loose.c)})`, 'ec:0')]);
  rows.push(backTo('m:home', '🏠 منوی اصلی'));
  await ctx.show(`${header('📚 آموزش')}\n\nدسته‌بندی آموزش مورد نظر را انتخاب کنید:`, kb(...rows));
}

export async function eduCategory(ctx, catId) {
  const d = db(ctx.env);
  const cat = catId ? await d.first('SELECT * FROM edu_categories WHERE id = ?', catId) : null;
  const lessons = catId
    ? await d.all('SELECT * FROM lessons WHERE category_id = ? AND is_active = 1 ORDER BY sort_order, id', catId)
    : await d.all('SELECT * FROM lessons WHERE (category_id IS NULL OR category_id = 0) AND is_active = 1 ORDER BY sort_order, id');
  const title = cat ? cat.title : 'آموزش‌های عمومی';
  if (!lessons.length) {
    await ctx.show(`${header(`📘 ${esc(title)}`)}\n\n📭 آموزشی در این دسته وجود ندارد.`, kb(backTo('m:edu', '🔙 بازگشت')));
    return;
  }
  const rows = lessons.map((l) => [btn(`📖 ${cut(l.title, 35)}`, `ls:${l.id}`)]);
  rows.push(backTo('m:edu', '🔙 بازگشت'));
  await ctx.show(`${header(`📘 ${esc(title)}`)}\n\n👆 آموزش مورد نظر را انتخاب کنید:`, kb(...rows));
}

export async function lessonView(ctx, lessonId) {
  const d = db(ctx.env);
  const l = await d.first('SELECT * FROM lessons WHERE id = ? AND is_active = 1', lessonId);
  if (!l) {
    await ctx.answer('آموزش یافت نشد');
    return;
  }
  const back = kb(backTo(`ec:${l.category_id || 0}`, '🔙 بازگشت به لیست آموزش‌ها'));
  const head = `📖 <b>${esc(l.title)}</b>\n${SEP}\n${l.description ? esc(l.description) + '\n\n' : ''}`;
  if (l.content_type === 'photo' && l.file_id) {
    await ctx.showPhoto(l.file_id, head, back);
    return;
  }
  if (l.content_type === 'video' && l.file_id) {
    await ctx.replyVideo(l.file_id, head, back);
    return;
  }
  if (l.content_type === 'document' && l.file_id) {
    await ctx.replyDocument(l.file_id, head, back);
    return;
  }
  const body = l.content_text ? esc(cut(l.content_text, 3200)) : '—';
  await ctx.show(`${head}${body}`, back);
}

// ─────────────────────────────────────────────────────────────
// اپلیکیشن‌ها
// ─────────────────────────────────────────────────────────────
export async function appsHome(ctx) {
  const env = ctx.env;
  const settings = await getSettings(env);
  if (settings.apps_enabled === '0') {
    await ctx.answer('بخش اپلیکیشن غیرفعال است');
    await ctx.show(disabledText(), kb(backTo('m:home')));
    return;
  }
  const d = db(env);
  const apps = await d.all('SELECT * FROM apps WHERE is_active = 1 ORDER BY id DESC');
  if (!apps.length) {
    await ctx.show(`${header('📲 دریافت اپلیکیشن')}\n\n📭 هنوز اپلیکیشنی منتشر نشده است.`, kb(backTo('m:home', '🏠 منوی اصلی')));
    return;
  }
  const rows = apps.map((a) => [btn(`📱 ${cut(a.name, 25)} | نسخه ${esc(a.version || '—')}`, `app:${a.id}`)]);
  rows.push(backTo('m:home', '🏠 منوی اصلی'));
  await ctx.show(
    `${header('📲 دریافت اپلیکیشن')}\n\n📦 لیست اپلیکیشن‌های منتشرشده:\n👆 برای مشاهده جزئیات و دانلود انتخاب کنید.`,
    kb(...rows)
  );
}

export async function appView(ctx, appId) {
  const d = db(ctx.env);
  const a = await d.first('SELECT * FROM apps WHERE id = ? AND is_active = 1', appId);
  if (!a) {
    await ctx.answer('اپلیکیشن یافت نشد');
    return;
  }
  const text =
    `${header('📱 جزئیات اپلیکیشن')}\n\n` +
    `📲 نام: <b>${esc(a.name)}</b>\n` +
    `🔢 نسخه: <b>${esc(a.version || '—')}</b>\n` +
    `💾 حجم فایل: ${esc(a.size_label || '—')}\n` +
    `⬇️ تعداد دانلود: ${num(a.downloads)}\n` +
    `📅 آخرین بروزرسانی: ${faDateOnly(a.updated_at || a.created_at)}\n` +
    `${SEP}\n` +
    `${a.description ? esc(cut(a.description, 1200)) : '—'}`;
  const keyboard = kb([btn('⬇️ دریافت فایل APK', `apdl:${a.id}`)], backTo('m:apps', '🔙 بازگشت به لیست'));
  if (a.cover_file_id) await ctx.showPhoto(a.cover_file_id, text, keyboard);
  else await ctx.show(text, keyboard);
}

export async function appDownload(ctx, appId) {
  const env = ctx.env;
  const d = db(env);
  const a = await d.first('SELECT * FROM apps WHERE id = ? AND is_active = 1', appId);
  if (!a) {
    await ctx.answer('اپلیکیشن یافت نشد');
    return;
  }
  if (!a.apk_file_id) {
    await ctx.answer('فایل این اپلیکیشن موجود نیست', { show_alert: true });
    return;
  }
  const fileName = a.file_name || `${String(a.name).replace(/\s+/g, '-')}-v${a.version || '1'}.apk`;
  const res = await ctx.tg.sendDocument(ctx.chatId, a.apk_file_id, {
    caption:
      `📲 <b>${esc(a.name)}</b>\n🔢 نسخه: ${esc(a.version || '—')}\n💾 حجم: ${esc(a.size_label || '—')}\n\n📥 دانلود شد | <b>AT STORE</b>`,
  });
  if (res && res.ok) {
    await d.run('UPDATE apps SET downloads = downloads + 1 WHERE id = ?', a.id);
    await ctx.answer('فایل در حال ارسال است ⬇️');
  } else {
    const desc = String((res && res.description) || '');
    const gone = /not found|wrong file|invalid file|FILE_ID_INVALID|file is too big/i.test(desc);
    if (gone) {
      // فایل روی سرور تلگرام در دسترس نیست → برای آپلود مجدد علامت‌گذاری کن
      await d.run('UPDATE apps SET apk_file_id = NULL WHERE id = ?', a.id);
    }
    await ctx.answer(
      gone ? 'فایل در دسترس نیست، به مدیر اطلاع داده شد' : 'ارسال فایل ناموفق بود، دوباره تلاش کنید',
      { show_alert: true }
    );
    const adminId = await getAdminChatId(env);
    if (adminId) {
      await ctx.tg.sendMessage(
        adminId,
        `⚠️ ارسال فایل اپلیکیشن «${esc(a.name)}» ناموفق بود. لطفاً از پنل مدیریت فایل APK را دوباره آپلود کنید.`
      );
    }
  }
}

// ─────────────────────────────────────────────────────────────
// پشتیبانی
// ─────────────────────────────────────────────────────────────
export async function supportView(ctx) {
  const settings = await getSettings(ctx.env);
  const sup = String(settings.support_id || '—');
  const isUser = /^@?[A-Za-z0-9_]{4,}$/.test(sup) && !/^\d+$/.test(sup);
  const text =
    `${header('📞 پشتیبانی')}\n\n` +
    `برای پیگیری سفارش‌ها یا مشکلات پرداخت با پشتیبانی در ارتباط باشید:\n\n` +
    `🆔 ${esc(sup)}`;
  const rows = [];
  if (isUser) rows.push([urlBtn('💬 ارسال پیام به پشتیبانی', `https://t.me/${sup.replace('@', '')}`)]);
  rows.push([btn('📦 سفارشات من', 'm:orders')], backTo('m:home', '🏠 منوی اصلی'));
  await ctx.show(text, kb(...rows));
}

// ─────────────────────────────────────────────────────────────
// فرم‌های کاربر
// ─────────────────────────────────────────────────────────────
async function finishServiceWizard(ctx, extra, type, selection) {
  const pid = Number(extra.productId) || 0;
  const p = await db(ctx.env).first('SELECT * FROM products WHERE id = ? AND is_active = 1', pid);
  if (!p || (await getProductServiceType(ctx.env, p)) !== type) {
    await ctx.reply('⚠️ این خدمت دیگر در دسترس نیست. لطفاً دوباره از فروشگاه انتخاب کنید.');
    return shop(ctx);
  }
  if (type === 'vpn') {
    const pricing = await getVpnPricing(ctx.env, pid);
    if (pricing && !vpnSelectionAllowed(pricing, selection.volume_gb, selection.duration_days)) {
      await ctx.reply('⚠️ محدوده خرید تغییر کرده است. لطفاً دوباره حجم و مدت را انتخاب کنید.');
      return startWizard(ctx, 'vpn_purchase', { productId: pid }, { pricing });
    }
    if (pricing) {
      selection.price_per_gb = pricing.price_per_gb;
      selection.daily_fee = pricing.daily_fee;
      selection.base_fee = pricing.base_fee;
    }
  }
  if (type === 'virtual_number') {
    const fixedCountry = await getVirtualNumberCountry(ctx.env, p);
    if (fixedCountry) selection.country = fixedCountry;
  }
  await savePurchaseDraft(ctx.env, ctx.chatId, pid, { service_type: type, ...selection });
  await buyView(ctx, pid);
}

defineWizard('vpn_purchase', {
  title: '🌐 خرید VPN',
  steps: [
    {
      key: 'volume_gb', type: 'positive_int',
      min: (data) => data.pricing ? data.pricing.min_volume_gb : 1,
      max: (data) => data.pricing ? data.pricing.max_volume_gb : undefined,
      prompt: (data) => data.pricing
        ? `📶 چه مقدار حجم می‌خواهید؟\nمحدوده مجاز: ${num(data.pricing.min_volume_gb)} تا ${num(data.pricing.max_volume_gb)} گیگابایت.\nقیمت هر گیگابایت: ${money(data.pricing.price_per_gb)}` +
          (data.pricing.base_fee ? `\nهزینه پایه: ${money(data.pricing.base_fee)}` : '')
        : '📶 چه مقدار حجم می‌خواهید؟\nفقط عدد گیگابایت را بفرستید؛ مثلاً ۳۰.',
    },
    {
      key: 'duration_days', type: 'positive_int',
      min: (data) => data.pricing ? data.pricing.min_duration_days : 1,
      max: (data) => data.pricing ? data.pricing.max_duration_days : undefined,
      prompt: (data) => data.pricing
        ? `⏳ مدت اشتراک چند روز باشد؟\nمحدوده مجاز: ${num(data.pricing.min_duration_days)} تا ${num(data.pricing.max_duration_days)} روز.` +
          (data.pricing.daily_fee ? `\nهزینه هر روز: ${money(data.pricing.daily_fee)}` : '')
        : '⏳ مدت اشتراک چند روز باشد؟\nفقط عدد روز را بفرستید؛ مثلاً ۳۰ یا ۹۰.',
    },
  ],
  onDone: async (ctx, data, extra) => finishServiceWizard(ctx, extra, 'vpn', {
    volume_gb: Number(data.volume_gb), duration_days: Number(data.duration_days),
  }),
});

export async function virtualNumberChoice(ctx, pid, action, value) {
  const session = await getSession(ctx.env, ctx.chatId);
  const data = session.data || {};
  const fixed = data.wizard === 'virtual_number_fixed_purchase';
  const expectedStep = action === 'country' ? 0 : action === 'quantity' ? (fixed ? 0 : 1) : -1;
  if (session.state !== 'wizard' || !['virtual_number_purchase', 'virtual_number_fixed_purchase'].includes(data.wizard) || Number(data.extra && data.extra.productId) !== Number(pid) || Number(data.step) !== expectedStep || (fixed && action === 'country')) {
    await ctx.answer('این انتخاب در مرحله فعلی نیست');
    return;
  }
  const country = action === 'country' ? VIRTUAL_NUMBER_COUNTRIES.find((entry) => entry.key === value) : null;
  const quantity = action === 'quantity' ? virtualNumberQuantity(value) : null;
  if (action === 'country' ? !country : quantity === null) return ctx.answer('گزینه نامعتبر است');
  return wizardInput({ ...ctx, message: { text: country ? country.name : String(quantity) } });
}

function virtualCountryKeyboard(pid) {
  const rows = [];
  for (let i = 0; i < VIRTUAL_NUMBER_COUNTRIES.length; i += 2) rows.push(VIRTUAL_NUMBER_COUNTRIES.slice(i, i + 2).map((country) => btn(country.label, `sv:country:${pid}:${country.key}`)));
  rows.push([btn('❌ لغو عملیات', 'w:cancel')]);
  return kb(...rows);
}

function virtualQuantityKeyboard(pid, fixedCountry = null) {
  return kb(
    [1, 2, 3].map((quantity) => btn(`${num(quantity)} شماره`, `sv:quantity:${pid}:${quantity}`)),
    [5, 10].map((quantity) => btn(`${num(quantity)} شماره`, `sv:quantity:${pid}:${quantity}`)),
    fixedCountry ? [btn('❌ لغو عملیات', 'w:cancel')] : [btn('🔙 تغییر کشور', `sv:reset:${pid}`), btn('❌ لغو عملیات', 'w:cancel')]
  );
}

const virtualQuantityStep = {
  key: 'quantity', type: 'text',
  prompt: (data) => (data.fixedCountry ? `🌍 کشور: ${data.fixedCountry} (ثابت)\n` : '') + `🔢 چند شماره می‌خواهید؟\nتعداد را از دکمه‌ها انتخاب کنید یا به صورت عدد صحیح (حداقل ۱) ارسال کنید.\nقیمت هر شماره: ${money(data.unitPrice)}`,
  validate: (value, data) => virtualNumberQuantity(value) === null ? 'تعداد باید عدد صحیح بزرگ‌تر از صفر باشد؛ مثال: ۲ یا 3.' : virtualNumberTotal(data.unitPrice, value) === null ? 'تعداد واردشده برای محاسبه مبلغ بیش از حد مجاز است؛ تعداد کمتر ارسال کنید.' : null,
  keyboard: (data, extra) => virtualQuantityKeyboard(extra.productId, data.fixedCountry),
};

async function finishVirtualNumberWizard(ctx, data, extra) {
  return finishServiceWizard(ctx, extra, 'virtual_number', {
    country: data.fixedCountry || virtualNumberCountry(data.country), quantity: virtualNumberQuantity(data.quantity),
  });
}

defineWizard('virtual_number_purchase', {
  title: '📱 خدمات شماره مجازی',
  steps: [
    { key: 'country', type: 'text', prompt: '🌍 شماره مجازی کدام کشور را می‌خواهید؟\nاز دکمه‌ها انتخاب کنید یا نام هر کشور دیگری را بنویسید.',
      validate: (value) => virtualNumberCountry(value) ? null : 'نام کشور را با حروف و حداکثر ۲۰۰ کاراکتر ارسال کنید.',
      keyboard: (data, extra) => virtualCountryKeyboard(extra.productId) },
    virtualQuantityStep,
  ],
  onDone: finishVirtualNumberWizard,
});

defineWizard('virtual_number_fixed_purchase', {
  title: '📱 خدمات شماره مجازی',
  steps: [virtualQuantityStep],
  onDone: finishVirtualNumberWizard,
});

async function finishTelegramInput(ctx, extra, field, value) {
  const pid = Number(extra.productId) || 0;
  const product = await db(ctx.env).first('SELECT * FROM products WHERE id = ? AND is_active = 1', pid);
  if (!product || (await getProductServiceType(ctx.env, product)) !== 'telegram' || (await getTelegramKind(ctx.env, product)) !== extra.kind) {
    await ctx.reply('⚠️ این خدمت دیگر در دسترس نیست.');
    return shop(ctx);
  }
  const changes = { confirmed: false };
  if (field === 'recipient') {
    changes.recipient_type = 'other';
    changes.recipient = telegramUsername(value);
    changes.recipient_user_id = null;
  } else if (field === 'quantity') changes.quantity = telegramQuantity(value, extra.kind === 'stars' ? STARS_MIN_QUANTITY : 1, extra.kind === 'boost' ? 20000 : Number.MAX_SAFE_INTEGER);
  else if (field === 'target') changes.target = telegramPublicLink(value, extra.kind === 'reaction');
  else if (field === 'gift_message') changes.gift_message = value ? String(value).trim().slice(0, 200) : null;
  else if (field === 'gift_time') changes.gift_time = value ? String(value).trim().slice(0, 100) : null;
  else if (field === 'emoji') changes.emoji = value ? String(value).trim().slice(0, 24) : '⭐';
  await storeTelegramDraft(ctx, product, extra.kind, changes);
  return buyView(ctx, pid);
}

function registerTelegramInput(name, title, field, prompt, kind, validate, optional = false) {
  defineWizard(name, {
    title,
    steps: [{ key: 'value', type: 'text', optional, skipValue: null, prompt,
      validate: validate ? (value, data, extra, msg) => validate(value, msg, data, extra) : undefined,
      keyboard: field === 'recipient' ? (data, extra) => kb(
        [btn(`برای خودم (${ctxName(extra)})`, `tg:self:${extra.productId}`)],
        extra.kind === 'premium' ? premiumMonthButtons(extra.productId, extra.months) : null,
        [btn('❌ لغو خرید', `tg:cancel:${extra.productId}`)], telegramBackButton(extra.productId)
      ) : field === 'quantity' || field === 'target' ? (data, extra) => kb([btn('❌ لغو خرید', `tg:cancel:${extra.productId}`)], telegramBackButton(extra.productId)) : undefined,
    }],
    onDone: (ctx, data, extra) => finishTelegramInput(ctx, extra, field, data.value),
  });
}

function ctxName(extra) {
  return extra && extra.name ? extra.name : 'من';
}

registerTelegramInput('telegram_stars_quantity', '⭐ خرید استارز', 'quantity', (data) => '⭐ تعداد استارز مورد نظر را ارسال کنید؛ حداقل خرید ۵۰ استارز است.' + (data.unitHundredths ? `\nقیمت هر استارز: ${starsUnitMoney(data.unitHundredths)}` : ''), 'stars', (value, msg, data) => {
  const quantity = telegramQuantity(value);
  if (quantity === null) return 'فقط عدد صحیح بزرگ‌تر از صفر ارسال کنید؛ حداقل خرید ۵۰ استارز است.';
  if (quantity < STARS_MIN_QUANTITY) return 'حداقل خرید ۵۰ استارز است؛ تعداد ۵۰ یا بیشتر ارسال کنید.';
  if (data.unitHundredths && starsTotal(quantity, data.unitHundredths) === null) return 'تعداد واردشده برای محاسبه مبلغ بیش از حد مجاز است؛ تعداد کمتر ارسال کنید.';
  return null;
});
registerTelegramInput('telegram_recipient', '👤 انتخاب گیرنده', 'recipient', '👤 برای خرید برای خودتان دکمه «برای خودم» را بزنید؛ برای کاربر دیگر یوزرنیم را بدون @ ارسال کنید (مثال: username).', null, (value) => telegramUsername(value) ? null : 'یوزرنیم باید ۵ تا ۳۲ کاراکتر انگلیسی، عدد یا زیرخط باشد و بدون @ ارسال شود.');
registerTelegramInput('telegram_boost_quantity', '🚀 بوست کانال تلگرام', 'quantity', '🚀 تعداد بوست را از ۱ تا ۲۰٬۰۰۰ به صورت عدد ارسال کنید.', 'boost', (value) => telegramQuantity(value, 1, 20000) === null ? 'تعداد بوست باید عدد صحیح بین ۱ تا ۲۰٬۰۰۰ باشد.' : null);
registerTelegramInput('telegram_channel', '🔗 لینک کانال عمومی', 'target', '🔗 لینک یا یوزرنیم کانال عمومی (Public) را ارسال کنید؛ مثال: https://t.me/your_channel یا your_channel.', 'boost', (value) => telegramPublicLink(value) ? null : 'فقط لینک یا یوزرنیم کانال عمومی معتبر ارسال کنید؛ لینک خصوصی یا دعوت پذیرفته نیست.');
registerTelegramInput('telegram_reaction_quantity', '🚀 ری‌اکشن استارزی', 'quantity', '🚀 تعداد ری‌اکشن را به صورت عدد صحیح و حداقل ۱ ارسال کنید.', 'reaction', (value) => telegramQuantity(value) === null ? 'فقط عدد صحیح بزرگ‌تر از صفر ارسال کنید.' : null);
registerTelegramInput('telegram_post', '🔗 لینک پست عمومی', 'target', '🔗 لینک پست عمومی تلگرام را ارسال کنید؛ مثال: https://t.me/your_channel/123.', 'reaction', (value) => telegramPublicLink(value, true) ? null : 'لینک پست عمومی معتبر با شماره پست ارسال کنید؛ مثال: https://t.me/your_channel/123.');
registerTelegramInput('telegram_gift_message', '💬 پیام گیفت', 'gift_message', '💬 متن پیام گیفت را ارسال کنید (حداکثر ۲۰۰ کاراکتر)؛ برای حذف پیام /skip را بزنید.', 'gift', (value) => String(value).length > 200 ? 'پیام حداکثر ۲۰۰ کاراکتر باشد.' : null, true);
registerTelegramInput('telegram_gift_time', '⏰ زمان ارسال گیفت', 'gift_time', '⏰ زمان دلخواه ارسال را بنویسید (مثال: ۱۴۰۵/۰۲/۱۵ ساعت ۱۴:۳۰ به وقت تهران)؛ برای ارسال آنی /skip را بزنید.', 'gift', (value) => String(value).length > 100 ? 'زمان ارسال حداکثر ۱۰۰ کاراکتر باشد.' : null, true);
registerTelegramInput('telegram_reaction_emoji', '✨ نوع ری‌اکشن', 'emoji', '✨ ایموجی ری‌اکشن را ارسال کنید؛ برای مقدار پیش‌فرض ⭐، /skip را بزنید.', 'reaction', (value) => String(value).length > 24 ? 'ایموجی حداکثر ۲۴ کاراکتر باشد.' : null, true);

defineWizard('telegram_purchase', {
  title: '💬 خدمات تلگرام',
  steps: [
    { key: 'service', type: 'text', prompt: '💬 چه خدمت تلگرامی می‌خواهید؟ توضیح کوتاهی بفرستید.' },
    { key: 'target', type: 'text', optional: true, prompt: '🔗 لینک یا یوزرنیم مقصد را بفرستید؛ اگر لازم نیست، رد کنید.' },
  ],
  onDone: async (ctx, data, extra) => finishServiceWizard(ctx, extra, 'telegram', {
    service: String(data.service || '').slice(0, 300), target: data.target ? String(data.target).slice(0, 300) : null,
  }),
});

defineWizard('coupon_code', {
  title: '🎟 کد تخفیف',
  steps: [{ key: 'code', type: 'text', prompt: 'کد تخفیف خود را ارسال کنید:' }],
  onDone: async (ctx, data, extra) => {
    const env = ctx.env;
    const d = db(env);
    const pid = Number(extra.productId) || 0;
    const code = String(data.code || '').trim().toUpperCase().replace(/\s+/g, '');
    const row = await d.first('SELECT * FROM coupons WHERE code = ? AND is_active = 1', code);
    if (!row) {
      await ctx.reply('❌ کد تخفیف نامعتبر است.');
      await buyView(ctx, pid);
      return;
    }
    if (row.max_uses > 0 && row.used_count >= row.max_uses) {
      await ctx.reply('⚠️ ظرفیت استفاده از این کد تکمیل شده است.');
      await buyView(ctx, pid);
      return;
    }
    if (row.expires_at && new Date(row.expires_at).getTime() < Date.now()) {
      await ctx.reply('⌛️ این کد تخفیف منقضی شده است.');
      await buyView(ctx, pid);
      return;
    }
    const session = await getSession(env, ctx.chatId);
    const coupons = { ...((session.data && session.data.coupons) || {}) };
    coupons[pid] = { code: row.code };
    await setSession(env, ctx.chatId, session.state || 'idle', { ...session.data, coupons });
    await ctx.reply(`✅ کد تخفیف <code>${esc(row.code)}</code> (${num(row.percent)}٪) اعمال شد.`);
    await buyView(ctx, pid);
  },
});

defineWizard('charge_amount', {
  title: '💳 شارژ کیف پول',
  steps: [
    {
      key: 'amount',
      type: 'positive_int',
      prompt: 'مبلغ مورد نظر برای شارژ را به تومان وارد کنید:',
    },
  ],
  onDone: async (ctx, data, extra) => {
    const env = ctx.env;
    const settings = await getSettings(env);
    const min = Number(extra.min || settings.min_charge || 10000);
    const amount = Number(data.amount) || 0;
    if (amount < min) {
      await ctx.reply(`⚠️ حداقل مبلغ شارژ ${money(min)} است. لطفاً دوباره تلاش کنید.`, kb([btn('💳 شارژ کیف پول', 'wl:charge')]));
      return;
    }
    await setSession(env, ctx.chatId, 'receipt:charge', { amount });
    const text =
      `${header('💳 شارژ کیف پول')}\n\n` +
      `💰 مبلغ درخواستی: <b>${money(amount)}</b>\n\n` +
      `${SEP}\n` +
      `💳 شماره کارت:\n<code>${esc(settings.card_number)}</code>\n` +
      `👤 به نام: <b>${esc(settings.card_owner)}</b>\n` +
      `${SEP}\n` +
      `${settings.payment_note || ''}\n\n` +
      `📸 پس از واریز، <b>تصویر رسید پرداخت</b> را همین‌جا ارسال کنید.`;
    await ctx.reply(text, kb([btn('❌ انصراف', 'm:wallet')]));
  },
});
