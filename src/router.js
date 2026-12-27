// ─────────────────────────────────────────────────────────────
// AT STORE — مسیریاب آپدیت‌های تلگرام
// ─────────────────────────────────────────────────────────────

import * as U from './user.js';
import * as A from './admin.js';
import { makeCtx, mainMenuKb, mainMenuText, kb, btn, backTo, header, esc } from './ui.js';
import { getSettings, getUser, upsertUser, isAdmin as checkAdmin, clearSession, getSession, setSetting } from './db.js';
import { wizardInput, wizardControl, startWizard } from './wizard.js';
import { num } from './util.js';

export async function handleUpdate(env, update, execCtx, tg) {
  const cb = update.callback_query || null;
  const msg = update.message || null;
  if (!cb && !msg) return;

  const from = cb ? cb.from : msg.from;
  if (!from || from.is_bot) return;

  const { user, isNew } = await upsertUser(env, from);
  const admin = await checkAdmin(env, from.id);
  const settings = await getSettings(env);
  const ctx = makeCtx({ env, tg, update, user, admin, settings });
  ctx.execCtx = execCtx;
  ctx.isNew = isNew;

  try {
    // ثبت یوزرنیم ربات در اولین فرصت
    if (!settings.bot_username) {
      const me = await tg.getMe();
      if (me && me.ok && me.result && me.result.username) {
        await setSetting(env, 'bot_username', me.result.username);
        ctx.settings.bot_username = me.result.username;
      }
    }

    // کاربر مسدود
    if (user && user.is_blocked && !admin) {
      if (cb) await tg.answerCallbackQuery(cb.id, 'دسترسی شما مسدود است');
      await tg.sendMessage(ctx.chatId, '🚫 دسترسی شما به ربات توسط مدیریت مسدود شده است.');
      return;
    }

    // فروشگاه خاموش
    if (settings.bot_enabled === '0' && !admin) {
      if (cb) await tg.answerCallbackQuery(cb.id, 'فروشگاه موقتاً غیرفعال است');
      const text = `${header('⛔️ فروشگاه غیرفعال است')}\n\nفروشگاه در حال به‌روزرسانی است. لطفاً بعداً مراجعه کنید.`;
      if (!msg || !(msg.text || '').startsWith('/start')) await tg.sendMessage(ctx.chatId, text);
      else await tg.sendMessage(ctx.chatId, text);
      return;
    }

    if (cb) await handleCallback(ctx, cb);
    else await handleMessage(ctx, msg);
  } catch (e) {
    console.error('HANDLE_UPDATE_FAIL', (e && e.stack) || e);
    try {
      const adminId = env.ADMIN_ID ? Number(env.ADMIN_ID) : null;
      if (adminId && from.id !== adminId) await tg.sendMessage(adminId, `⚠️ خطا در پردازش آپدیت:\n<code>${esc(String((e && e.message) || e).slice(0, 400))}</code>`);
    } catch {}
    try {
      await tg.sendMessage(ctx.chatId, '❌ خطایی رخ داد. لطفاً دوباره تلاش کنید.');
    } catch {}
  } finally {
    if (cb && !ctx._answered) {
      try {
        await tg.answerCallbackQuery(cb.id);
      } catch {}
    }
  }
}

// ─────────────────────────────────────────────────────────────
// پیام‌ها
// ─────────────────────────────────────────────────────────────
async function handleMessage(ctx, msg) {
  const text = (msg.text || '').trim();
  const lower = text.toLowerCase();

  if (lower === '/cancel' || lower === '/لغو') {
    await clearSession(ctx.env, ctx.chatId);
    await ctx.reply('❎ عملیات لغو شد.\nبرای ادامه از منو استفاده کنید.', mainMenuKb(ctx.settings, ctx.admin));
    return;
  }

  // در حالت صف، متن (حتی دستورات متنی) برای همان سفارش ذخیره می‌شود؛ /done پایان است.
  if (await A.handleOrderDeliveryInput(ctx)) return;

  if (lower.startsWith('/start')) {
    const payload = text.split(/\s+/)[1] || '';
    await clearSession(ctx.env, ctx.chatId);
    await U.onStart(ctx, payload);
    return;
  }

  if (lower === '/admin' || lower === '/panel' || lower === '/پنل') {
    if (!ctx.admin) {
      await ctx.reply('⛔️ این بخش مخصوص مدیریت است.');
      return;
    }
    await clearSession(ctx.env, ctx.chatId);
    await A.adminHome(ctx);
    return;
  }

  if (lower === '/help' || lower === '/راهنما') {
    await ctx.reply(
      `${header('ℹ️ راهنما')}\n\n` +
        `برای استفاده از ربات از منوی اصلی استفاده کنید.\n` +
        `• 🛒 خرید: مشاهده محصولات و ثبت سفارش\n` +
        `• 💰 کیف پول: شارژ و مشاهده موجودی\n` +
        `• 📦 سفارشات من: پیگیری سفارش‌ها\n` +
        `• 👥 زیرمجموعه‌گیری: دریافت لینک دعوت\n` +
        `• 📲 دریافت اپلیکیشن: دانلود اپلیکیشن‌ها`,
      mainMenuKb(ctx.settings, ctx.admin)
    );
    return;
  }

  // فرم‌های چند مرحله‌ای
  if (await wizardInput(ctx)) return;

  // دریافت رسید
  if (await U.handleMediaSession(ctx)) return;

  // اگر رسید متنی فرستاد و در حالت انتظار رسید بود
  const session = await getSession(ctx.env, ctx.chatId);
  if (session.state === 'receipt:order' || session.state === 'receipt:charge') {
    await U.handleMediaSession(ctx);
    return;
  }

  // پیام نامشخص → منوی اصلی
  await ctx.reply(
    `🖤 به <b>AT STORE</b> خوش آمدید.\nاز دکمه‌های زیر استفاده کنید:`,
    mainMenuKb(ctx.settings, ctx.admin)
  );
}

// ─────────────────────────────────────────────────────────────
// دکمه‌ها
// ─────────────────────────────────────────────────────────────
async function handleCallback(ctx, cb) {
  const data = String(cb.data || '');
  const parts = data.split(':');
  const ns = parts[0];
  const p = parts.slice(1);

  if (ctx.admin) {
    const session = await getSession(ctx.env, ctx.chatId);
    const inQueue = ns === 'adm' && ['oqadd', 'oq', 'oqp', 'oqdel', 'oqdone'].includes(p[0]) && Number(p[1]) === Number(session.data.order_id);
    if (session.state === 'order_delivery' && !inQueue) await clearSession(ctx.env, ctx.chatId);
  }

  // منوهای اصلی کاربر
  if (ns === 'm') {
    const target = p[0];
    if (target === 'home') {
      if (ctx.settings.force_join === '1' && !ctx.admin) {
        const missing = await U.checkMembership(ctx.env, ctx.tg, ctx.userId);
        if (missing.length) {
          await ctx.answer('ابتدا در کانال‌ها عضو شوید');
          await U.showJoinGate(ctx, missing);
          return;
        }
      }
      await U.showMain(ctx);
      return;
    }
    if (target === 'shop') return U.shop(ctx);
    if (target === 'edu') return U.educationHome(ctx);
    if (target === 'profile') return U.profile(ctx);
    if (target === 'wallet') return U.walletHome(ctx);
    if (target === 'ref') return U.referralHome(ctx);
    if (target === 'orders') return U.myOrders(ctx);
    if (target === 'apps') return U.appsHome(ctx);
    if (target === 'support') return U.supportView(ctx);
    if (target === 'admin') {
      if (!ctx.admin) {
        await ctx.answer('⛔️ دسترسی ندارید');
        return;
      }
      return A.adminHome(ctx);
    }
    return U.showMain(ctx);
  }

  if (ns === 'join') return U.joinCheck(ctx);

  // فرم‌ها
  if (ns === 'w') return wizardControl(ctx, p[0]);

  // سفارش کاربر
  if (ns === 'join') return U.joinCheck(ctx);

  // ── فروشگاه ──────────────────────────────────────────────
  if (ns === 'cat') return U.shopCategory(ctx, Number(p[0]));
  if (ns === 'prod') return U.productView(ctx, Number(p[0]));
  if (ns === 'buy') return U.buyView(ctx, Number(p[0]), true);
  if (ns === 'sv') {
    if (p[0] === 'plans') return U.vpnPlansView(ctx, Number(p[1]), Number(p[2]) || 1);
    if (p[0] === 'plan') return U.selectVpnPlan(ctx, Number(p[1]), Number(p[2]));
    if (p[0] === 'reset') return U.resetServicePurchase(ctx, Number(p[1]));
    if (p[0] === 'country' || p[0] === 'quantity') return U.virtualNumberChoice(ctx, Number(p[1]), p[0], p[2] || '');
  }
  if (ns === 'vn' && (p[0] === 'country' || p[0] === 'quantity')) return U.virtualNumberChoice(ctx, Number(p[1]), p[0], p[2] || '');
  if (ns === 'tg') return U.telegramAction(ctx, p[0], Number(p[1]), p[2] || '');
  if (ns === 'cp') return U.couponStart(ctx, Number(p[0]));
  if (ns === 'cprem') return U.couponRemove(ctx, Number(p[0]));
  if (ns === 'pay') {
    const method = p[0];
    const pid = Number(p[1]);
    if (method === 'w') return await U.payWalletStart(ctx, pid);
    return await U.payCardStart(ctx, pid);
  }

  // ── سفارشات ──────────────────────────────────────────────
  if (ns === 'ords') return U.myOrders(ctx, Number(p[0]));
  if (ns === 'ord') {
    const id = Number(p[0]);
    if (p[1] === 'receipt') return U.orderRequestReceipt(ctx, id);
    return U.orderDetail(ctx, id);
  }
  if (ns === 'ordreceipt') return U.orderRequestReceipt(ctx, Number(p[0]));
  if (ns === 'ordcancel') return U.cancelOrder(ctx, Number(p[0]));

  // ── آموزش ────────────────────────────────────────────────
  if (ns === 'ec') return U.eduCategory(ctx, Number(p[0]));
  if (ns === 'ls') return U.lessonView(ctx, Number(p[0]));

  // ── اپلیکیشن ─────────────────────────────────────────────
  if (ns === 'app') return U.appView(ctx, Number(p[0]));
  if (ns === 'apdl') return U.appDownload(ctx, Number(p[0]));

  // ── کیف پول ──────────────────────────────────────────────
  if (ns === 'wl') {
    if (p[0] === 'charge') return U.walletChargeStart(ctx);
    if (p[0] === 'hist') return U.walletHistory(ctx, Number(p[1]) || 1);
    return U.walletHome(ctx);
  }

  // ── زیرمجموعه ────────────────────────────────────────────
  if (ns === 'ref' && p[0] === 'list') return U.referralList(ctx, Number(p[1]) || 1);

  // ── پنل مدیریت ───────────────────────────────────────────
  if (ns === 'adm') {
    if (!ctx.admin) {
      await ctx.answer('⛔️ این بخش مخصوص مدیریت است');
      return;
    }
    return adminRouter(ctx, p);
  }

  await ctx.answer('دکمه نامعتبر');
}

// ─────────────────────────────────────────────────────────────
// مسیرهای پنل مدیریت
// ─────────────────────────────────────────────────────────────
async function adminRouter(ctx, p) {
  const a = p[0];
  const n = (i) => Number(p[i] || 0);
  const s = (i) => String(p[i] || '');

  switch (a) {
    case 'home':
      return A.adminHome(ctx);

    // ── محصولات
    case 'pr':
      return A.productsMenu(ctx);
    case 'pl':
      return A.productList(ctx, n(1) || 1);
    case 'pnew':
      return A.productNewPickCategory(ctx);
    case 'pnc':
      return A.productNewCategory(ctx, n(1));
    case 'pcat':
      return A.productPickCategory(ctx, n(1));
    case 'psc':
      return A.setProductCategory(ctx, n(1), n(2));
    case 'pv':
      return A.productViewAdmin(ctx, n(1));
    case 'pvg':
      return A.productViewAdmin(ctx, n(1), true);
    case 'pf':
      return A.startProductField(ctx, n(1), s(2));
    case 'pt':
      return A.productToggle(ctx, n(1));
    case 'pdel':
      return A.productDelete(ctx, n(1), false);
    case 'pdelc':
      return A.productDelete(ctx, n(1), true);
    case 'pty':
      return A.serviceTypeMenu(ctx, 'product', n(1));
    case 'tm':
      return A.telegramAdminMenu(ctx);
    case 'tprod':
      return A.telegramAdminProduct(ctx, s(1), n(2));
    case 'tcustom':
      return startWizard(ctx, 'product_add', { categoryId: n(1) });
    case 'tprice':
      return A.telegramPricesMenu(ctx, n(1));
    case 'tpe':
      return A.telegramPriceEdit(ctx, n(1), s(2));
    case 'tgv':
      return A.telegramGiftView(ctx, n(1), s(2));
    case 'tge':
      return A.telegramGiftField(ctx, n(1), s(2), s(3));
    case 'tgt':
      return A.telegramGiftToggle(ctx, n(1), s(2));
    case 'tga':
      return startWizard(ctx, 'telegram_gift_add', { productId: n(1) });
    case 'vnew':
      return startWizard(ctx, 'vpn_server_add');
    case 'vs':
      return A.vpnServerView(ctx, n(1));
    case 'vsf':
      return A.startVpnServerField(ctx, n(1), s(2));
    case 'vst':
      return A.vpnServerToggle(ctx, n(1));
    case 'vdel':
      return A.vpnServerDelete(ctx, n(1));
    case 'vdelc':
      return A.vpnServerDelete(ctx, n(1), true);
    case 'vpr':
      return A.vpnPricingMenu(ctx, n(1));
    case 'vpre':
      return startWizard(ctx, 'vpn_pricing_edit', { productId: n(1) });
    case 'vprd':
      return A.vpnPricingDelete(ctx, n(1));
    case 'vpl':
      return A.vpnPlansMenu(ctx, n(1));
    case 'vpa':
      return startWizard(ctx, 'vpn_plan_add', { productId: n(1) });
    case 'vpd':
      return A.vpnPlanDelete(ctx, n(1), n(2));

    // ── دسته‌بندی محصولات
    case 'cat':
      return A.categoryMenu(ctx);
    case 'cn':
      return startWizard(ctx, 'category_add');
    case 'cv':
      return A.categoryView(ctx, n(1));
    case 'cf':
      return A.startCategoryField(ctx, n(1), s(2));
    case 'ct':
      return A.categoryToggle(ctx, n(1));
    case 'cdel':
      return A.categoryDelete(ctx, n(1), false);
    case 'cdelc':
      return A.categoryDelete(ctx, n(1), true);
    case 'cty':
      return A.serviceTypeMenu(ctx, 'category', n(1));
    case 'sts':
      return A.setServiceTypeAdmin(ctx, s(1), n(2), s(3));

    // ── سفارش‌ها
    case 'or':
      return A.ordersMenu(ctx);
    case 'ol':
      return A.orderList(ctx, s(1) || 'all', n(2) || 1);
    case 'od':
      return A.orderViewAdmin(ctx, n(1));
    case 'orok':
      return A.orderApprove(ctx, n(1));
    case 'orno':
      return A.orderReject(ctx, n(1));
    case 'ordel':
      return A.orderRedeliver(ctx, n(1));
    case 'oqadd':
      return A.orderDeliveryQueueStart(ctx, n(1));
    case 'oq':
      return A.orderDeliveryQueueView(ctx, n(1), n(2) || 1);
    case 'oqdone':
      return A.orderDeliveryQueueDone(ctx, n(1));
    case 'oqdel':
      return A.orderDeliveryQueueDelete(ctx, n(1), n(2));
    case 'oqp':
      return A.orderDeliveryQueuePreview(ctx, n(1), n(2));

    // ── کاربران
    case 'us':
      return A.usersMenu(ctx);
    case 'ul':
      return A.userList(ctx, n(1) || 1, 'all');
    case 'ubl':
      return A.userList(ctx, n(1) || 1, 'blocked');
    case 'ufind':
      return startWizard(ctx, 'user_search', {}, {}, { prompt: 'آیدی عددی یا یوزرنیم کاربر را ارسال کنید:', title: '🔍 جستجوی کاربر' });
    case 'uv':
      return A.userView(ctx, n(1));
    case 'ublock':
      return A.userBlock(ctx, n(1), true);
    case 'uunblock':
      return A.userBlock(ctx, n(1), false);
    case 'uadj':
      return startWizard(
        ctx,
        'admin_adjust',
        { id: n(1), sign: s(2) === '-' ? '-' : '+' },
        {},
        {
          prompt: s(2) === '-' ? 'مبلغ کاهش موجودی را به تومان وارد کنید:' : 'مبلغ افزایش موجودی را به تومان وارد کنید:',
          title: s(2) === '-' ? '➖ کاهش موجودی' : '➕ افزایش موجودی',
        }
      );
    case 'uor':
      return A.userOrders(ctx, n(1), n(2) || 1);
    case 'umsg':
      return startWizard(ctx, 'user_message', { id: n(1) }, {}, { prompt: 'متن پیام به کاربر را ارسال کنید:', title: '💬 پیام به کاربر' });

    // ── کیف پول
    case 'wl':
      return A.walletMenuAdmin(ctx);
    case 'wp':
      return A.pendingCharges(ctx, n(1) || 1);
    case 'wd':
      return A.chargeView(ctx, n(1));
    case 'wok':
      return A.chargeApprove(ctx, n(1));
    case 'wno':
      return A.chargeReject(ctx, n(1));
    case 'wtx':
      return A.txList(ctx, n(1) || 1);

    // ── زیرمجموعه
    case 'rf':
      return A.referralMenuAdmin(ctx);
    case 'rfs':
      return startWizard(ctx, 'value_percent', { kind: 'setting', key: 'ref_percent' }, {}, {
        prompt: 'درصد پورسانت زیرمجموعه (۰ تا ۱۰۰) را ارسال کنید:',
        title: '🎯 درصد پورسانت',
      });
    case 'rft':
      return A.referralTop(ctx);

    // ── آموزش
    case 'ed':
      return A.eduMenuAdmin(ctx);
    case 'edc':
      return A.eduCatList(ctx);
    case 'edcn':
      return startWizard(ctx, 'edu_cat_add');
    case 'edcv':
      return A.eduCatView(ctx, n(1));
    case 'edcf':
      return A.startEduCatField(ctx, n(1), s(2));
    case 'edct':
      return A.eduCatToggle(ctx, n(1));
    case 'edcd':
      return A.eduCatDelete(ctx, n(1));
    case 'edl':
      return A.lessonListAdmin(ctx, n(1) || 1);
    case 'edla':
      return A.lessonAddPickCategory(ctx);
    case 'edlac':
      return startWizard(ctx, 'lesson_add', { categoryId: n(1) || null });
    case 'edlv':
      return A.lessonViewAdmin(ctx, n(1));
    case 'edlf':
      return A.startLessonField(ctx, n(1), s(2));
    case 'edlt':
      return A.lessonToggleAdmin(ctx, n(1));
    case 'edld':
      return A.lessonDeleteAdmin(ctx, n(1));

    // ── اپلیکیشن‌ها
    case 'ap':
      return A.appsMenuAdmin(ctx);
    case 'apl':
      return A.appListAdmin(ctx, n(1) || 1);
    case 'apa':
      return startWizard(ctx, 'app_add');
    case 'apv':
      return A.appViewAdmin(ctx, n(1));
    case 'apf':
      return A.startAppField(ctx, n(1), s(2));
    case 'apk':
      return startWizard(ctx, 'app_apk', { id: n(1) });
    case 'apt':
      return A.appToggleAdmin(ctx, n(1));
    case 'apd':
      return A.appDeleteAdmin(ctx, n(1), false);
    case 'apdc':
      return A.appDeleteAdmin(ctx, n(1), true);
    case 'aps':
      return A.appStats(ctx);

    // ── کد تخفیف
    case 'cp':
      return A.couponMenu(ctx, n(1) || 1);
    case 'cpa':
      return startWizard(ctx, 'coupon_add');
    case 'cpv':
      return A.couponView(ctx, n(1));
    case 'cpt':
      return A.couponToggle(ctx, n(1));
    case 'cpd':
      return A.couponDelete(ctx, n(1));

    // ── تنظیمات
    case 'st':
      return A.settingsMenu(ctx);
    case 's':
      return A.startSettingEdit(ctx, s(1));
    case 'stg':
      return A.settingToggle(ctx, s(1));

    // ── کانال‌ها
    case 'ch':
      return A.channelMenu(ctx);
    case 'chn':
      return startWizard(ctx, 'channel_add');
    case 'chd':
      return A.channelDelete(ctx, n(1));

    // ── آمار / لاگ / بکاپ / همگانی
    case 'stats':
      return A.statsView(ctx);
    case 'log':
      return A.logsView(ctx, n(1) || 1);
    case 'bk':
      return A.backup(ctx);
    case 'bc':
      return A.broadcastMenu(ctx);
    case 'bct':
      return A.broadcastStart(ctx, s(1) || 'text');
    case 'bcsend':
      return A.broadcastConfirm(ctx);

    default:
      await ctx.answer('بخش نامعتبر');
  }
}
