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
import { startWizard, defineWizard } from './wizard.js';
import {
  SERVICE_TYPES,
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
  clearPurchaseDraft,
  saveOrderSelection,
  getOrderSelection,
  selectionText,
  planLabel,
} from './services.js';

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
    const startingPrice = pricing ? vpnStartingPrice(pricing) : plans.length ? Math.min(...plans.map((plan) => plan.price)) : null;
    const price = startingPrice !== null ? `از ${money(startingPrice)}` : money(p.price);
    const icon = server && server.icon ? server.icon : '🏷';
    return [btn(`${icon} ${cut(p.title, 30)} — ${price}`, `prod:${p.id}`)];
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
  const startingPrice = pricing ? vpnStartingPrice(pricing) : plans.length ? Math.min(...plans.map((plan) => plan.price)) : null;
  const label = type === 'standard' ? '💳 خرید محصول' : `${SERVICE_TYPES[type].icon} خرید ${SERVICE_TYPES[type].label}`;
  const keyboard = kb([btn(label, `buy:${p.id}`)], backTo(`cat:${p.category_id}`, '🔙 بازگشت به لیست'));
  const title = server && server.icon ? `${server.icon} ${p.title}` : p.title;
  const english = server && (server.english_name || server.english_description)
    ? `\n\n${server.english_name ? `🇬🇧 <b>${esc(server.english_name)}</b>` : ''}${server.english_description ? `\n${esc(cut(server.english_description, 700))}` : ''}` : '';
  const caption = productCaption({ ...p, title }, startingPrice) + english + (pricing ? `\n\n${vpnPricingText(pricing)}` : '');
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

export async function buyView(ctx, pid) {
  const env = ctx.env;
  const d = db(env);
  const p = await d.first('SELECT * FROM products WHERE id = ? AND is_active = 1', pid);
  if (!p) {
    await ctx.answer('محصول یافت نشد');
    await shop(ctx);
    return;
  }
  const details = await purchaseDetails(env, p, ctx.chatId);
  if (!details.ready) {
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
  const selection = selectionText(details.selection);
  const text =
    `${header('🧾 پیش‌فاکتور سفارش')}\n\n` +
    `🏷 محصول: <b>${esc(p.title)}</b>\n` +
    (selection ? `${selection}\n` : '') +
    `💰 قیمت: ${money(pr.price)}\n` +
    (pr.discount ? `🎟 کد تخفیف (<code>${esc(pr.code)}</code> - ${num(pr.percent)}٪): -${money(pr.discount)}\n` : '') +
    `${SEP}\n` +
    `💵 مبلغ قابل پرداخت: <b>${money(pr.total)}</b>\n` +
    `👛 موجودی کیف پول: ${money(u.balance)}\n\n` +
    `روش پرداخت را انتخاب کنید:`;
  const rows = [];
  rows.push([btn(canWallet ? `👛 پرداخت با کیف پول (${money(pr.total)})` : '👛 موجودی کیف پول کافی نیست', canWallet ? `pay:w:${p.id}` : 'wl:charge')]);
  rows.push([btn('🏦 پرداخت کارت‌به‌کارت', `pay:c:${p.id}`)]);
  if (!pr.discount) rows.push([btn('🎟 ثبت کد تخفیف', `cp:${p.id}`)]);
  else rows.push([btn('🧹 حذف کد تخفیف', `cprem:${p.id}`)]);
  if (details.type !== 'standard') rows.push([btn('✏️ تغییر مشخصات سفارش', `sv:reset:${p.id}`)]);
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
  if (type === 'virtual_number') return startWizard(ctx, 'virtual_number_purchase', { productId: p.id });
  if (type === 'telegram') return startWizard(ctx, 'telegram_purchase', { productId: p.id });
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
  const pr = await priceWithCoupon(env, ctx.chatId, { ...p, price: details.price });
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
    p.title,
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
    `${header('✅ پرداخت موفق')}\n\n🧾 شماره سفارش: <code>${orderCode(orderId)}</code>\n💰 مبلغ: ${money(pr.total)}\n👛 موجودی جدید: ${money((await getUser(env, ctx.userId)).balance)}\n\n⏳ در حال ارسال محصول...`
  );
  await deliverOrder(env, ctx.tg, orderId);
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
  const pr = await priceWithCoupon(env, ctx.chatId, { ...p, price: details.price });
  const now = nowIso();
  const res = await d.run(
    `INSERT INTO orders (user_id, product_id, product_title, price, discount, total, coupon_code, payment_method, status, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, 'card', 'awaiting_payment', ?)`,
    ctx.userId,
    p.id,
    p.title,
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
  const selection = selectionText(details.selection);
  const text =
    `${header('🏦 پرداخت کارت‌به‌کارت')}\n\n` +
    `🧾 شماره سفارش: <code>${orderCode(orderId)}</code>\n` +
    `🏷 محصول: <b>${esc(p.title)}</b>\n` +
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
  const p = o.product_id ? await d.first('SELECT * FROM products WHERE id = ?', o.product_id) : null;
  const selection = selectionText(await getOrderSelection(env, orderId));
  const cap =
    `✅ <b>سفارش شما تحویل داده شد</b>\n${SEP}\n` +
    `🧾 شماره سفارش: <code>${orderCode(o.id)}</code>\n` +
    `🏷 محصول: <b>${esc(o.product_title)}</b>\n` +
    (selection ? `${selection}\n` : '') +
    `💰 مبلغ: ${money(o.total)}\n\n` +
    `از خرید شما سپاسگزاریم 🖤 <b>AT STORE</b>`;

  if (p && p.file_file_id) {
    const opts = { caption: cut(cap, 1000) };
    if (p.file_type === 'video') await tg.sendVideo(o.user_id, p.file_file_id, opts);
    else if (p.file_type === 'photo') await tg.sendPhoto(o.user_id, p.file_file_id, opts);
    else if (p.file_type === 'audio') {
      await tg.sendAudio(o.user_id, p.file_file_id, {});
      await tg.sendMessage(o.user_id, cap);
    } else await tg.sendDocument(o.user_id, p.file_file_id, opts);
  } else {
    await tg.sendMessage(o.user_id, cap);
  }

  if (p && p.delivery_text) {
    await tg.sendMessage(
      o.user_id,
      `🔑 <b>اطلاعات تحویل سفارش ${orderCode(o.id)}</b>\n\n<code>${esc(p.delivery_text)}</code>`
    );
  }

  if (o.status !== 'delivered') {
    const now = nowIso();
    await d.run(
      "UPDATE orders SET status = 'delivered', delivered_at = ?, paid_at = COALESCE(paid_at, ?) WHERE id = ?",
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
  if (!o || o.commission_paid) return;
  await d.run('UPDATE orders SET commission_paid = 1 WHERE id = ?', o.id);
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
  const selection = selectionText(await getOrderSelection(env, orderId));
  await tg.sendMessage(
    adminId,
    `💰 <b>فروش جدید (پرداخت با کیف پول)</b>\n${SEP}\n🧾 سفارش: <code>${orderCode(o.id)}</code>\n🏷 ${esc(o.product_title)}\n${selection ? `${selection}\n` : ''}💵 ${money(o.total)}\n👤 ${esc(u ? u.first_name || '' : '')} | <code>${o.user_id}</code>`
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
      `${header('🕓 رسید دریافت شد')}\n\n🧾 سفارش: <code>${orderCode(o.id)}</code>\n💰 مبلغ: ${money(o.total)}\n\n⏳ رسید شما برای بررسی به مدیریت ارسال شد. پس از تایید، محصول به صورت خودکار ارسال می‌شود.`,
      kb([btn('📦 سفارشات من', 'm:orders'), btn('🏠 منوی اصلی', 'm:home')])
    );
    if (adminId) {
      const u = await d.first('SELECT * FROM users WHERE id = ?', o.user_id);
      const selection = selectionText(await getOrderSelection(env, o.id));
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
    `با شارژ کیف پول می‌توانید محصولات را سریع‌تر و بدون تایید دستی خریداری کنید.`;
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
  const selection = selectionText(await getOrderSelection(env, orderId));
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
    `📦 وضعیت تحویل: ${o.status === 'delivered' ? '✅ تحویل داده شده' : '⏳ در انتظار'}\n` +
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

defineWizard('virtual_number_purchase', {
  title: '📱 خدمات شماره مجازی',
  steps: [
    { key: 'country', type: 'text', prompt: '🌍 شماره مجازی کدام کشور را می‌خواهید؟' },
    { key: 'platform', type: 'text', prompt: '📱 شماره برای کدام سرویس یا اپلیکیشن است؟' },
  ],
  onDone: async (ctx, data, extra) => finishServiceWizard(ctx, extra, 'virtual_number', {
    country: String(data.country || '').slice(0, 200), platform: String(data.platform || '').slice(0, 200),
  }),
});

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
