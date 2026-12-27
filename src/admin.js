// ─────────────────────────────────────────────────────────────
// AT STORE — پنل مدیریت (فقط مالک ربات)
// ─────────────────────────────────────────────────────────────

import {
  db,
  changesOf,
  lastIdOf,
  getSettings,
  getSetting,
  setSetting,
  getUser,
  changeBalance,
  getSession,
  setSession,
  clearSession,
  getAdminChatId,
  logAdmin,
} from './db.js';
import { btn, kb, SEP, header, backTo, num, esc } from './ui.js';
import { defineWizard, startWizard } from './wizard.js';
import { deliverOrder } from './user.js';
import { getOrderDeliveryItems, addOrderDeliveryItem, removeOrderDeliveryItem, parseOrderDeliveryMessage, orderDeliveryItemLabel, sendOrderDeliveryItem } from './order-delivery.js';
import {
  SERVICE_TYPES,
  DEFAULT_SERVICE_CATEGORIES,
  ensureServiceCategories,
  validServiceType,
  getServiceOverride,
  setServiceOverride,
  getProductServiceType,
  getCategoryServiceType,
  ensureServiceProducts,
  ensureTelegramProducts,
  ensureVirtualNumberProducts,
  getVirtualNumberCountry,
  deleteVirtualNumberProduct,
  getVpnPlans,
  saveVpnPlan,
  deleteVpnPlan,
  getVpnPricing,
  saveVpnPricing,
  deleteVpnPricing,
  getVpnServer,
  createVpnServer,
  saveVpnServerField,
  deleteVpnServerData,
  vpnPricingText,
  planLabel,
  getOrderSelection,
  selectionText,
} from './services.js';
import {
  TELEGRAM_KINDS, PREMIUM_PLANS, BOOST_PLANS, getTelegramKind, getTelegramProduct, createTelegramProduct, deleteTelegramProduct,
  getTelegramPrice, saveTelegramPrice, syncTelegramBasePrice, getStarsUnitHundredths, parseStarsUnitPrice, starsUnitMoney, starsProductDescription, boostProductTitle,
  getTelegramGifts, getTelegramGift, saveTelegramGiftField, addTelegramGift, toggleTelegramGift, telegramPriceLabel, telegramOptionLabel, telegramGiftAdminLabel,
} from './telegram-services.js';
import {
  money,
  cut,
  nowIso,
  faDate,
  faDateOnly,
  orderCode,
  orderStatusText,
  txStatusText,
  TX_TYPE,
  humanSize,
  tehranStartOfDayIso,
  tehranStartOfMonthIso,
} from './util.js';

const ADMIN_HOME = 'adm:home';
const PER = 8;

// ─────────────────────────────────────────────────────────────
// صفحه اصلی پنل
// ─────────────────────────────────────────────────────────────
export async function adminHome(ctx) {
  const env = ctx.env;
  const d = db(env);
  const users = await d.first('SELECT COUNT(*) AS c FROM users');
  const orders = await d.first('SELECT COUNT(*) AS c FROM orders');
  const pending = await d.first("SELECT COUNT(*) AS c FROM orders WHERE status = 'awaiting_review'");
  const delivery = await d.first("SELECT COUNT(*) AS c FROM orders WHERE status = 'paid'");
  const charges = await d.first("SELECT COUNT(*) AS c FROM transactions WHERE type = 'charge' AND status = 'pending'");
  const settings = await getSettings(env);
  const text =
    `${header('🛠 پنل مدیریت')}\n\n` +
    `👤 مدیر: ${esc(ctx.from.first_name || '')}\n` +
    `🏪 فروشگاه: <b>${esc(settings.store_name)}</b> ${settings.bot_enabled === '0' ? '🚫 (خاموش)' : '✅ (روشن)'}\n` +
    `${SEP}\n` +
    `👥 کاربران: <b>${num(users.c)}</b>\n` +
    `🧾 سفارش‌ها: <b>${num(orders.c)}</b>\n` +
    `🕓 در انتظار تایید پرداخت: <b>${num(pending.c)}</b>\n` +
    `📦 در انتظار تحویل دستی: <b>${num(delivery.c)}</b>\n` +
    `💳 درخواست شارژ: <b>${num(charges.c)}</b>\n\n` +
    `👇 یک بخش را انتخاب کنید:`;
  await ctx.show(
    text,
    kb(
      [btn('📦 محصولات', 'adm:pr'), btn('🧾 سفارش‌ها', 'adm:or')],
      [btn('👥 کاربران', 'adm:us'), btn('💰 کیف پول', 'adm:wl')],
      [btn('🎓 آموزش', 'adm:ed'), btn('📲 اپلیکیشن‌ها', 'adm:ap')],
      [btn('🎟 کد تخفیف', 'adm:cp'), btn('👥 زیرمجموعه', 'adm:rf')],
      [btn('📊 آمار و گزارش', 'adm:stats'), btn('📢 پیام همگانی', 'adm:bc')],
      [btn('⚙️ تنظیمات', 'adm:st'), btn('📡 کانال‌ها', 'adm:ch')],
      [btn('🗂 لاگ فعالیت‌ها', 'adm:log'), btn('💾 پشتیبان‌گیری', 'adm:bk')],
      [btn('🏠 منوی کاربری', 'm:home')]
    )
  );
}

// ─────────────────────────────────────────────────────────────
// محصولات
// ─────────────────────────────────────────────────────────────
export async function productsMenu(ctx) {
  await ensureServiceProducts(ctx.env);
  await ctx.show(
    `${header('📦 مدیریت محصولات')}\n\nمحصولات، دسته‌بندی‌ها و قیمت‌ها را از این بخش مدیریت کنید.`,
    kb(
      [btn('📋 لیست محصولات', 'adm:pl:1'), btn('➕ افزودن محصول', 'adm:pnew')],
      [btn('🌐 افزودن VPN', 'adm:vnew'), btn('💬 خدمات تلگرام', 'adm:tm')],
      [btn('🗂 دسته‌بندی‌ها', 'adm:cat')],
      backTo(ADMIN_HOME, '🔙 بازگشت به پنل')
    )
  );
}

export async function productList(ctx, page = 1) {
  await ensureVirtualNumberProducts(ctx.env);
  const d = db(ctx.env);
  const total = await d.first('SELECT COUNT(*) AS c FROM products');
  const pages = Math.max(1, Math.ceil(total.c / PER));
  const p = Math.min(Math.max(1, page), pages);
  const rows = await d.all(
    `SELECT p.*, c.title AS cat_title FROM products p LEFT JOIN categories c ON c.id = p.category_id
     ORDER BY p.id DESC LIMIT ? OFFSET ?`,
    PER,
    (p - 1) * PER
  );
  const rowsKb = await Promise.all(rows.map(async (r) => {
    const kind = (await getProductServiceType(ctx.env, r)) === 'telegram' ? await getTelegramKind(ctx.env, r) : null;
    const unit = kind === 'stars' ? await getStarsUnitHundredths(ctx.env, r) : null;
    const premiumPrice = kind === 'premium' ? await getTelegramPrice(ctx.env, r, 'premium:3') : null;
    const boostPrice = kind === 'boost' ? await getTelegramPrice(ctx.env, r, 'boost:1') : null;
    const gift = kind === 'gift' ? await getTelegramGift(ctx.env, 'heart') : null;
    const title = kind === 'boost' ? boostProductTitle(r.title) : r.title;
    const price = premiumPrice !== null ? premiumPrice : boostPrice !== null ? boostPrice : gift ? gift.price : r.price;
    return [btn(`${r.is_active ? '✅' : '🚫'} ${cut(title, 24)} | ${kind === 'stars' ? unit ? `${starsUnitMoney(unit)} / استارز` : 'قیمت تعیین نشده' : money(price)}`, `adm:pv:${r.id}`)];
  }));
  const nav = [];
  if (p > 1) nav.push(btn('◀️', `adm:pl:${p - 1}`));
  if (p < pages) nav.push(btn('▶️', `adm:pl:${p + 1}`));
  if (nav.length) rowsKb.push(nav);
  rowsKb.push(backTo('adm:pr', '🔙 بازگشت'));
  await ctx.show(
    `${header('📋 لیست محصولات')}\n\n${rows.length ? '👆 برای مدیریت روی محصول بزنید:' : '📭 محصولی ثبت نشده است.'}\n${SEP}\n📊 مجموع: ${num(total.c)} | صفحه ${num(p)}/${num(pages)}`,
    kb(...rowsKb)
  );
}

export async function productViewAdmin(ctx, id, generic = false) {
  const d = db(ctx.env);
  const p = await d.first('SELECT * FROM products WHERE id = ?', id);
  if (!p) {
    await ctx.answer('محصول یافت نشد');
    await productList(ctx, 1);
    return;
  }
  const cat = p.category_id ? await d.first('SELECT title FROM categories WHERE id = ?', p.category_id) : null;
  const type = await getProductServiceType(ctx.env, p);
  if (!generic && type === 'vpn') {
    const server = await getVpnServer(ctx.env, id);
    if (server && server.dedicated) return vpnServerView(ctx, id);
  }
  const pricing = type === 'vpn' ? await getVpnPricing(ctx.env, p.id) : null;
  const telegramKind = type === 'telegram' ? await getTelegramKind(ctx.env, p) : null;
  const starsUnit = telegramKind === 'stars' ? await getStarsUnitHundredths(ctx.env, p) : null;
  const premiumPrice = telegramKind === 'premium' ? await getTelegramPrice(ctx.env, p, 'premium:3') : null;
  const boostPrice = telegramKind === 'boost' ? await getTelegramPrice(ctx.env, p, 'boost:1') : null;
  const gift = telegramKind === 'gift' ? await getTelegramGift(ctx.env, 'heart') : null;
  const title = telegramKind === 'boost' ? boostProductTitle(p.title) : p.title;
  const price = premiumPrice !== null ? premiumPrice : boostPrice !== null ? boostPrice : gift ? gift.price : p.price;
  const text =
    `${header('📦 مدیریت محصول')}\n\n` +
    `🆔 شناسه: <code>${p.id}</code>\n` +
    `🏷 نام: <b>${esc(title)}</b>\n` +
    `🗂 دسته: ${esc(cat ? cat.title : '—')}\n` +
    `🧩 نوع خدمت: ${esc(SERVICE_TYPES[type].label)}\n` +
    (pricing ? `${vpnPricingText(pricing)}\n` : '') +
    `💰 ${telegramKind ? telegramPriceLabel(telegramKind) : pricing ? 'قیمت پایه' : type === 'virtual_number' ? 'قیمت هر شماره' : 'قیمت'}: ${telegramKind === 'stars' ? starsUnit ? starsUnitMoney(starsUnit) : 'تعیین نشده' : money(price)}\n` +
    `📄 توضیحات: ${esc(cut((telegramKind === 'stars' ? starsProductDescription(p.description) : p.description) || '—', 300))}\n` +
    `🖼 تصویر: ${p.photo_file_id ? '✅ دارد' : '❌ ندارد'}\n` +
    `📎 فایل محصول: ${p.file_file_id ? '✅ دارد' : '❌ ندارد'}\n` +
    `🔑 متن تحویل: ${p.delivery_text ? '✅ دارد' : '❌ ندارد'}\n` +
    `📌 وضعیت: ${p.is_active ? '✅ فعال' : '🚫 غیرفعال'}`;
  await ctx.show(
    text,
    kb(
      [btn('🏷 نام', `adm:pf:${p.id}:title`), btn('📄 توضیحات', `adm:pf:${p.id}:description`)],
      [btn(telegramKind === 'stars' ? '💰 قیمت هر استارز' : '💰 قیمت', `adm:pf:${p.id}:price`), btn('🖼 تصویر', `adm:pf:${p.id}:photo`)],
      [btn('📎 فایل محصول', `adm:pf:${p.id}:file`), btn('🔑 متن تحویل', `adm:pf:${p.id}:delivery`)],
      [btn('🗂 تغییر دسته', `adm:pcat:${p.id}`), btn('🧩 نوع خدمت', `adm:pty:${p.id}`)],
      type === 'vpn' ? [btn('🌐 مدیریت سرور VPN', `adm:vpr:${p.id}`), btn('🌐 پلن‌های ثابت', `adm:vpl:${p.id}`)] : null,
      type === 'vpn' ? [btn('⚙️ محدوده و قیمت هر گیگ', `adm:vpre:${p.id}`)] : null,
      telegramKind ? [btn('💰 قیمت‌گذاری خدمات تلگرام', `adm:tprice:${p.id}`)] : null,
      [btn(p.is_active ? '🚫 غیرفعال کردن' : '✅ فعال کردن', `adm:pt:${p.id}`)],
      [btn('🗑 حذف محصول', `adm:pdel:${p.id}`)],
      backTo('adm:pl:1', '🔙 بازگشت به لیست')
    )
  );
}

export async function productNewPickCategory(ctx) {
  const d = db(ctx.env);
  const serviceIds = await ensureServiceCategories(ctx.env);
  await ensureServiceProducts(ctx.env);
  const cats = await d.all('SELECT * FROM categories ORDER BY sort_order, id');
  const serviceOrder = DEFAULT_SERVICE_CATEGORIES.map((item) => serviceIds[item.type]);
  cats.sort((a, b) => {
    const ai = serviceOrder.indexOf(a.id);
    const bi = serviceOrder.indexOf(b.id);
    return (ai < 0 ? 999 : ai) - (bi < 0 ? 999 : bi);
  });
  const rows = [[btn('🌐 افزودن VPN', 'adm:vnew')], [btn('💬 خدمات تلگرام', 'adm:tm')]];
  for (const c of cats) {
    const service = DEFAULT_SERVICE_CATEGORIES.find((item) => serviceIds[item.type] === c.id);
    const title = service ? service.title : c.title;
    const emoji = service ? service.emoji : c.emoji || '📦';
    rows.push([btn(`${emoji} ${title}${c.is_active ? '' : ' (غیرفعال)'}`, `adm:pnc:${c.id}`)]);
  }
  rows.push(backTo('adm:pr', '🔙 بازگشت'));
  await ctx.show(`${header('➕ افزودن محصول')}\n\nبرای سرور VPN گزینه اختصاصی را انتخاب کنید؛ برای سایر محصولات، دسته‌بندی را انتخاب کنید:`, kb(...rows));
}

export async function productNewCategory(ctx, categoryId) {
  const category = await db(ctx.env).first('SELECT * FROM categories WHERE id = ?', categoryId);
  if (category && (await getCategoryServiceType(ctx.env, category)) === 'vpn') {
    return startWizard(ctx, 'vpn_server_add', { categoryId });
  }
  if (category && (await getCategoryServiceType(ctx.env, category)) === 'telegram') return telegramAdminMenu(ctx, categoryId);
  return startWizard(ctx, 'product_add', { categoryId });
}

export async function productPickCategory(ctx, productId) {
  const d = db(ctx.env);
  const cats = await d.all('SELECT * FROM categories ORDER BY sort_order, id');
  const rows = cats.map((c) => [btn(`${c.emoji || '📦'} ${c.title}`, `adm:psc:${productId}:${c.id}`)]);
  rows.push(backTo(`adm:pv:${productId}`, '🔙 بازگشت'));
  await ctx.show(`${header('🗂 تغییر دسته محصول')}\n\nدسته‌بندی جدید را انتخاب کنید:`, kb(...rows));
}

export async function productToggle(ctx, id) {
  const d = db(ctx.env);
  await d.run('UPDATE products SET is_active = CASE is_active WHEN 1 THEN 0 ELSE 1 END WHERE id = ?', id);
  await logAdmin(ctx.env, ctx.userId, 'product_toggle', `product:${id}`);
  await ctx.answer('وضعیت محصول تغییر کرد');
  await productViewAdmin(ctx, id);
}

export async function productDelete(ctx, id, confirmed = false) {
  const d = db(ctx.env);
  if (!confirmed) {
    await ctx.show(
      `${header('🗑 حذف محصول')}\n\n⚠️ آیا از حذف محصول <code>#${id}</code> مطمئن هستید؟\nسفارش‌های ثبت‌شده حذف نمی‌شوند.`,
      kb([btn('✅ بله، حذف کن', `adm:pdelc:${id}`)], backTo(`adm:pv:${id}`, '❌ انصراف'))
    );
    return;
  }
  const product = await d.first('SELECT * FROM products WHERE id = ?', id);
  if (product && (await getProductServiceType(ctx.env, product)) === 'vpn') await deleteVpnServerData(ctx.env, id);
  if (product && (await getProductServiceType(ctx.env, product)) === 'telegram' && (await getTelegramKind(ctx.env, product))) await deleteTelegramProduct(ctx.env, id);
  if (product && (await getVirtualNumberCountry(ctx.env, product))) await deleteVirtualNumberProduct(ctx.env, id);
  await d.run('DELETE FROM products WHERE id = ?', id);
  await logAdmin(ctx.env, ctx.userId, 'product_delete', `product:${id}`);
  await ctx.show(`${header('🗑 محصول حذف شد')}`, kb([btn('📋 لیست محصولات', 'adm:pl:1')], backTo('adm:pr', '🔙 بازگشت')));
}

// ─────────────────────────────────────────────────────────────
// خدمات تلگرام
// ─────────────────────────────────────────────────────────────
export async function telegramAdminMenu(ctx, categoryId = null) {
  const defaultCategory = await ensureTelegramProducts(ctx.env);
  const cid = categoryId || defaultCategory;
  const rows = [];
  for (const [kind, item] of Object.entries(TELEGRAM_KINDS)) {
    const product = await getTelegramProduct(ctx.env, kind);
    rows.push([btn(`${item.title}${product ? product.is_active ? ' ✅' : ' (غیرفعال)' : ' (افزودن)'}`, `adm:tprod:${kind}:${cid}`)]);
  }
  rows.push([btn('➕ خدمت تلگرام سفارشی', `adm:tcustom:${cid}`)], backTo('adm:pr', '🔙 بازگشت'));
  await ctx.show(`${header('💬 خدمات تلگرام')}\n\nمحصولات آماده و قیمت‌های قابل ویرایش. برای مدیریت روی هر خدمت بزنید.`, kb(...rows));
}

export async function telegramAdminProduct(ctx, kind, categoryId = null) {
  if (!Object.prototype.hasOwnProperty.call(TELEGRAM_KINDS, kind)) return ctx.answer('خدمت نامعتبر است');
  const cid = categoryId || await ensureTelegramProducts(ctx.env);
  const product = await getTelegramProduct(ctx.env, kind) || await createTelegramProduct(ctx.env, kind, cid);
  if (!product) return ctx.answer('محصول ساخته نشد');
  await setServiceOverride(ctx.env, 'product', product.id, 'telegram');
  await productViewAdmin(ctx, product.id);
}

export async function telegramPricesMenu(ctx, pid) {
  const product = await db(ctx.env).first('SELECT * FROM products WHERE id = ?', pid);
  if (!product || (await getProductServiceType(ctx.env, product)) !== 'telegram') return ctx.answer('محصول تلگرام یافت نشد');
  const kind = await getTelegramKind(ctx.env, product);
  if (!kind) return ctx.answer('این خدمت قیمت اختصاصی ندارد');
  const rows = [];
  if (kind === 'premium') {
    for (const plan of PREMIUM_PLANS) {
      const key = `premium:${plan.key}`;
      const price = await getTelegramPrice(ctx.env, product, key);
      rows.push([btn(`${plan.label} — ${money(price)}`, `adm:tpe:${pid}:${plan.key}`)]);
    }
  } else if (kind === 'boost') {
    for (const plan of BOOST_PLANS) {
      const key = `boost:${plan.key}`;
      const price = await getTelegramPrice(ctx.env, product, key);
      rows.push([btn(`${plan.label} — ${money(price)} / بوست`, `adm:tpe:${pid}:${plan.key}`)]);
    }
    const noGuarantee = await getTelegramPrice(ctx.env, product, 'boost:n');
    rows.push([btn(`بدون تضمین — ${money(noGuarantee)} / بوست`, `adm:tpe:${pid}:n`)]);
  } else if (kind === 'gift') {
    const gifts = [...await getTelegramGifts(ctx.env, 'regular', false), ...await getTelegramGifts(ctx.env, 'seasonal', false)];
    for (const gift of gifts) rows.push([btn(telegramGiftAdminLabel(gift), `adm:tgv:${pid}:${gift.id}`)]);
    rows.push([btn('➕ افزودن گیفت مناسبتی', `adm:tga:${pid}`)]);
  } else if (kind === 'stars') {
    const unit = await getStarsUnitHundredths(ctx.env, product);
    rows.push([btn(`💰 ${telegramPriceLabel(kind)} — ${unit ? starsUnitMoney(unit) : 'تعیین نشده'}`, `adm:tpe:${pid}:unit`)]);
  } else rows.push([btn(`💰 ${telegramPriceLabel(kind)} — ${money(product.price)}`, `adm:pf:${pid}:price`)]);
  rows.push(backTo(`adm:pv:${pid}`, '🔙 بازگشت به محصول'));
  await ctx.show(`${header('💰 قیمت‌گذاری خدمات تلگرام')}\n\n🏷 ${esc(product.title)}\n${kind === 'stars' ? 'قیمت هر دانه استارز را تعیین کنید؛ مبلغ سفارش = تعداد دلخواه (حداقل ۵۰) × قیمت هر دانه. قیمت می‌تواند تا دو رقم اعشار داشته باشد.' : kind === 'reaction' ? 'قیمت برای هر ری‌اکشن است؛ مبلغ نهایی = تعداد × قیمت هر ری‌اکشن.' : 'برای ویرایش روی گزینه مورد نظر بزنید.'}`, kb(...rows));
}

async function startStarsPriceEdit(ctx, pid, returnTo = 'prices') {
  await startWizard(ctx, 'telegram_stars_price', { productId: pid, returnTo }, {}, { prompt: 'قیمت هر دانه استارز را به تومان ارسال کنید (عدد بزرگ‌تر از صفر، تا دو رقم اعشار؛ مثال: 4,793.82):', title: '💰 قیمت هر استارز' });
}

export async function telegramPriceEdit(ctx, pid, option) {
  const product = await db(ctx.env).first('SELECT * FROM products WHERE id = ?', pid);
  if (!product || (await getProductServiceType(ctx.env, product)) !== 'telegram') return ctx.answer('محصول یافت نشد');
  const kind = await getTelegramKind(ctx.env, product);
  if (kind === 'stars' && option === 'unit') return startStarsPriceEdit(ctx, pid);
  const key = kind === 'premium' ? `premium:${option}` : kind === 'boost' ? `boost:${option}` : '';
  if (!key || (kind === 'premium' && !PREMIUM_PLANS.some((p) => p.key === option)) || (kind === 'boost' && option !== 'n' && !BOOST_PLANS.some((p) => p.key === option))) return ctx.answer('گزینه نامعتبر است');
  await startWizard(ctx, 'telegram_price_edit', { productId: pid, key, kind }, {}, { prompt: `قیمت ${telegramOptionLabel(kind, key)} را به تومان و فقط عدد ارسال کنید:`, title: '💰 ویرایش قیمت تلگرام' });
}

export async function telegramGiftView(ctx, pid, giftId) {
  const gift = await getTelegramGift(ctx.env, giftId);
  if (!gift) return ctx.answer('گیفت یافت نشد');
  await ctx.show(`${header('🎁 مدیریت گیفت')}\n\n${esc(telegramGiftAdminLabel(gift))}\nدسته: ${gift.category === 'seasonal' ? 'مناسبتی' : 'عادی'}`, kb(
    [btn('🏷 نام', `adm:tge:${pid}:${giftId}:title`), btn('🎨 آیکون', `adm:tge:${pid}:${giftId}:icon`)],
    [btn('⭐ هزینه ستاره', `adm:tge:${pid}:${giftId}:stars`), btn('💰 قیمت', `adm:tge:${pid}:${giftId}:price`)],
    [btn(gift.is_active ? '🚫 غیرفعال کردن' : '✅ فعال کردن', `adm:tgt:${pid}:${giftId}`)],
    backTo(`adm:tprice:${pid}`, '🔙 بازگشت')
  ));
}

export async function telegramGiftField(ctx, pid, giftId, field) {
  if (!['title', 'icon', 'stars', 'price'].includes(field)) return ctx.answer('فیلد نامعتبر است');
  const gift = await getTelegramGift(ctx.env, giftId);
  if (!gift) return ctx.answer('گیفت یافت نشد');
  const label = { title: 'نام گیفت', icon: 'آیکون گیفت', stars: 'هزینه ستاره‌ای گیفت', price: 'قیمت گیفت به تومان' }[field];
  await startWizard(ctx, field === 'title' || field === 'icon' ? 'telegram_gift_text' : 'telegram_gift_number', { productId: pid, giftId, field }, {}, { prompt: `${label} را ارسال کنید:`, title: '🎁 ویرایش گیفت' });
}

export async function telegramGiftToggle(ctx, pid, giftId) {
  if (!(await toggleTelegramGift(ctx.env, giftId))) return ctx.answer('گیفت یافت نشد');
  await ctx.answer('وضعیت گیفت تغییر کرد');
  await telegramGiftView(ctx, pid, giftId);
}

// ─────────────────────────────────────────────────────────────
// نوع خدمت و پلن‌های VPN
// ─────────────────────────────────────────────────────────────
export async function serviceTypeMenu(ctx, scope, id) {
  if (!['product', 'category'].includes(scope) || !id) return ctx.answer('مورد نامعتبر است');
  const table = scope === 'product' ? 'products' : 'categories';
  const entity = await db(ctx.env).first(`SELECT * FROM ${table} WHERE id = ?`, id);
  if (!entity) return ctx.answer('مورد یافت نشد');
  const current = scope === 'product' ? await getProductServiceType(ctx.env, entity) : await getCategoryServiceType(ctx.env, entity);
  const override = await getServiceOverride(ctx.env, scope, id);
  const rows = Object.entries(SERVICE_TYPES).map(([type, item]) => [btn(`${item.icon} ${item.label}${type === current ? ' ✅' : ''}`, `adm:sts:${scope}:${id}:${type}`)]);
  rows.push([btn('🤖 تشخیص خودکار از نام', `adm:sts:${scope}:${id}:auto`)]);
  rows.push(backTo(scope === 'product' ? `adm:pv:${id}` : `adm:cv:${id}`, '🔙 بازگشت'));
  await ctx.show(
    `${header('🧩 نوع خدمت')}\n\n🏷 <b>${esc(entity.title)}</b>\nنوع فعلی: <b>${esc(SERVICE_TYPES[current].label)}</b>\n${override ? 'تنظیم دستی' : 'تشخیص خودکار از نام/دسته'}\n\nنوع خدمت مسیر خرید مشتری را مشخص می‌کند.`,
    kb(...rows)
  );
}

export async function setServiceTypeAdmin(ctx, scope, id, type) {
  if (!['product', 'category'].includes(scope) || !id || (type !== 'auto' && !validServiceType(type))) return ctx.answer('نوع خدمت نامعتبر است');
  const ok = await setServiceOverride(ctx.env, scope, id, type);
  if (!ok) return ctx.answer('نوع خدمت ذخیره نشد');
  await logAdmin(ctx.env, ctx.userId, 'service_type', `${scope}:${id} type:${type}`);
  await ctx.answer('نوع خدمت ذخیره شد');
  if (scope === 'product') return productViewAdmin(ctx, id);
  return categoryView(ctx, id);
}

const VPN_SERVER_FIELDS = {
  title: { label: 'نام فارسی', prompt: 'نام فارسی سرور VPN را ارسال کنید:', wizard: 'vpn_server_text' },
  english_name: { label: 'نام انگلیسی', prompt: 'نام انگلیسی سرور VPN را ارسال کنید؛ برای حذف /skip:', wizard: 'vpn_server_optional', optional: true },
  icon: { label: 'پرچم / آیکون', prompt: 'پرچم یا آیکون سرور را ارسال کنید؛ برای حذف /skip:', wizard: 'vpn_server_optional', optional: true },
  sort_order: { label: 'ترتیب نمایش', prompt: 'ترتیب نمایش را به صورت عدد ارسال کنید (عدد کمتر بالاتر نمایش داده می‌شود):', wizard: 'vpn_server_nonnegative', min: 0 },
  description: { label: 'توضیحات فارسی', prompt: 'توضیحات فارسی سرور را ارسال کنید؛ برای حذف /skip:', wizard: 'vpn_server_optional', optional: true },
  english_description: { label: 'توضیحات انگلیسی', prompt: 'توضیحات انگلیسی سرور را ارسال کنید؛ برای حذف /skip:', wizard: 'vpn_server_optional', optional: true },
  price_per_gb: { label: 'قیمت هر گیگ', prompt: 'قیمت هر گیگابایت را به تومان ارسال کنید:', wizard: 'vpn_server_positive', min: 1 },
  daily_fee: { label: 'هزینه هر روز', prompt: 'هزینه هر روز را به تومان ارسال کنید (۰ یعنی بدون هزینه):', wizard: 'vpn_server_nonnegative', min: 0 },
  base_fee: { label: 'هزینه پایه', prompt: 'هزینه پایه را به تومان ارسال کنید (۰ یعنی بدون هزینه):', wizard: 'vpn_server_nonnegative', min: 0 },
  min_volume_gb: { label: 'حداقل حجم', prompt: 'حداقل حجم خرید را به گیگابایت ارسال کنید:', wizard: 'vpn_server_positive', min: 1 },
  max_volume_gb: { label: 'حداکثر حجم', prompt: 'حداکثر حجم خرید را به گیگابایت ارسال کنید:', wizard: 'vpn_server_positive', min: 1 },
  min_duration_days: { label: 'حداقل روز', prompt: 'حداقل مدت خرید را به روز ارسال کنید:', wizard: 'vpn_server_positive', min: 1 },
  max_duration_days: { label: 'حداکثر روز', prompt: 'حداکثر مدت خرید را به روز ارسال کنید:', wizard: 'vpn_server_positive', min: 1 },
};

export async function vpnServerView(ctx, pid) {
  const p = await db(ctx.env).first('SELECT * FROM products WHERE id = ?', pid);
  if (!p || (await getProductServiceType(ctx.env, p)) !== 'vpn') return ctx.answer('این محصول VPN نیست');
  const server = await getVpnServer(ctx.env, pid, true);
  if (!server) return ctx.answer('تنظیمات سرور یافت نشد');
  const category = p.category_id ? await db(ctx.env).first('SELECT title, is_active FROM categories WHERE id = ?', p.category_id) : null;
  const field = (name, key) => btn(name, `adm:vsf:${pid}:${key}`);
  const text = `${header(`🌐 سرور VPN #${pid} (${p.is_active ? '✅ فعال' : '🚫 غیرفعال'})`)}\n\n` +
    `🇮🇷 نام فارسی: <b>${esc(p.title)}</b>\n` +
    `🇬🇧 نام انگلیسی: <b>${esc(server.english_name || '—')}</b>\n` +
    `🏳️ پرچم / آیکون: ${esc(server.icon || '—')}\n` +
    `💎 قیمت هر گیگ: <b>${server.price_per_gb ? money(server.price_per_gb) : 'تنظیم نشده'}</b>\n` +
    `📅 هزینه هر روز: <b>${money(server.daily_fee)}</b>\n` +
    `💰 هزینه پایه: <b>${money(server.base_fee)}</b>\n` +
    `📶 بازه حجم: <b>${num(server.min_volume_gb)} تا ${num(server.max_volume_gb)} گیگابایت</b>\n` +
    `⏱ بازه مدت: <b>${num(server.min_duration_days)} تا ${num(server.max_duration_days)} روز</b>\n` +
    `🔢 ترتیب نمایش: <b>${num(p.sort_order)}</b>\n\n` +
    `📝 توضیحات فارسی: ${esc(cut(p.description || '—', 250))}\n` +
    `📝 توضیحات انگلیسی: ${esc(cut(server.english_description || '—', 250))}\n\n` +
    (category && !category.is_active ? `⚠️ دسته «${esc(category.title)}» غیرفعال است و سرور در فروشگاه نمایش داده نمی‌شود.\n` : '') +
    (!server.price_per_gb && server.dedicated ? '⚠️ برای فروش با قیمت خودکار، ابتدا قیمت هر گیگ را تنظیم کنید.\n' : '') +
    '⚙️ قیمت‌گذاری خودکار VPN\nقیمت نهایی = حجم × قیمت هر گیگ' + (server.daily_fee ? ' + روز × هزینه هر روز' : '') + (server.base_fee ? ' + هزینه پایه' : '');
  await ctx.show(text, kb(
    [field('✏️ نام فارسی', 'title'), field('✏️ نام انگلیسی', 'english_name')],
    [field('🏳️ پرچم / آیکون', 'icon'), field('🔢 ترتیب نمایش', 'sort_order')],
    [field('📝 توضیحات فارسی', 'description'), field('📝 توضیحات انگلیسی', 'english_description')],
    [field('💎 قیمت هر گیگ', 'price_per_gb'), field('📅 هزینه هر روز', 'daily_fee')],
    [field('📉 حداقل حجم', 'min_volume_gb'), field('📈 حداکثر حجم', 'max_volume_gb')],
    [field('💰 هزینه پایه', 'base_fee')],
    [field('⏱ حداقل روز', 'min_duration_days'), field('⏱ حداکثر روز', 'max_duration_days')],
    [btn(p.is_active ? '🚫 غیرفعال کردن' : '✅ فعال کردن', `adm:vst:${pid}`), btn('🗑 حذف سرور VPN', `adm:vdel:${pid}`)],
    [btn('⚙️ همه محدوده‌ها و قیمت', `adm:vpre:${pid}`), btn('🌐 پلن‌های ثابت', `adm:vpl:${pid}`)],
    [btn('📦 تنظیمات عمومی محصول', `adm:pvg:${pid}`)],
    category && !category.is_active ? [btn('🗂 مدیریت دسته غیرفعال', `adm:cv:${p.category_id}`)] : null,
    server.price_per_gb ? [btn('🗑 حذف قیمت‌گذاری خودکار', `adm:vprd:${pid}`)] : null,
    backTo('adm:pl:1', '🔙 بازگشت به محصولات')
  ));
}

export async function vpnPricingMenu(ctx, pid) {
  return vpnServerView(ctx, pid);
}

export async function startVpnServerField(ctx, pid, field) {
  if (!Object.prototype.hasOwnProperty.call(VPN_SERVER_FIELDS, field)) return ctx.answer('فیلد نامعتبر');
  const config = VPN_SERVER_FIELDS[field];
  const p = await db(ctx.env).first('SELECT * FROM products WHERE id = ?', pid);
  if (!p || (await getProductServiceType(ctx.env, p)) !== 'vpn') return ctx.answer('این محصول VPN نیست');
  const server = await getVpnServer(ctx.env, pid, true);
  if (!server) return ctx.answer('تنظیمات سرور یافت نشد');
  let min = config.min;
  let max = config.max;
  if (field === 'min_volume_gb') max = server.max_volume_gb;
  if (field === 'max_volume_gb') min = server.min_volume_gb;
  if (field === 'min_duration_days') max = server.max_duration_days;
  if (field === 'max_duration_days') min = server.min_duration_days;
  return startWizard(ctx, config.wizard, { productId: pid, field }, { min, max }, { prompt: config.prompt, title: `✏️ ${config.label}` });
}

export async function vpnServerToggle(ctx, pid) {
  const p = await db(ctx.env).first('SELECT * FROM products WHERE id = ?', pid);
  if (!p || (await getProductServiceType(ctx.env, p)) !== 'vpn') return ctx.answer('این محصول VPN نیست');
  const server = await getVpnServer(ctx.env, pid, true);
  if (!server) return ctx.answer('تنظیمات سرور یافت نشد');
  if (!p.is_active && server.dedicated && !server.price_per_gb && !(await getVpnPlans(ctx.env, pid)).length) {
    await ctx.answer('ابتدا قیمت هر گیگ را تنظیم کنید');
    await ctx.reply('⚠️ برای فعال‌سازی سرور، ابتدا قیمت هر گیگ را تنظیم کنید.');
    return vpnServerView(ctx, pid);
  }
  await db(ctx.env).run('UPDATE products SET is_active = CASE is_active WHEN 1 THEN 0 ELSE 1 END WHERE id = ?', pid);
  await logAdmin(ctx.env, ctx.userId, 'vpn_server_toggle', `product:${pid}`);
  await ctx.answer('وضعیت سرور تغییر کرد');
  return vpnServerView(ctx, pid);
}

export async function vpnServerDelete(ctx, pid, confirmed = false) {
  const p = await db(ctx.env).first('SELECT * FROM products WHERE id = ?', pid);
  if (!p || (await getProductServiceType(ctx.env, p)) !== 'vpn') return ctx.answer('این محصول VPN نیست');
  if (!confirmed) {
    return ctx.show(
      `${header('🗑 حذف سرور VPN')}\n\nآیا از حذف <b>${esc(p.title)}</b> مطمئن هستید؟\nسفارش‌های ثبت‌شده حذف نمی‌شوند.`,
      kb([btn('✅ بله، حذف سرور', `adm:vdelc:${pid}`)], backTo(`adm:vpr:${pid}`, '❌ انصراف'))
    );
  }
  await deleteVpnServerData(ctx.env, pid);
  await db(ctx.env).run('DELETE FROM products WHERE id = ?', pid);
  await logAdmin(ctx.env, ctx.userId, 'vpn_server_delete', `product:${pid}`);
  await ctx.show(`${header('🗑 سرور VPN حذف شد')}`, kb([btn('🌐 افزودن VPN', 'adm:vnew')], backTo('adm:pl:1', '🔙 بازگشت به محصولات')));
}

export async function vpnPricingDelete(ctx, pid) {
  await deleteVpnPricing(ctx.env, pid);
  const server = await getVpnServer(ctx.env, pid);
  if (server && server.dedicated && !(await getVpnPlans(ctx.env, pid)).length) {
    await db(ctx.env).run('UPDATE products SET is_active = 0 WHERE id = ?', pid);
  }
  await logAdmin(ctx.env, ctx.userId, 'vpn_pricing_delete', `product:${pid}`);
  await ctx.answer('قیمت‌گذاری خودکار حذف شد');
  await vpnPricingMenu(ctx, pid);
}

export async function vpnPlansMenu(ctx, pid) {
  const p = await db(ctx.env).first('SELECT * FROM products WHERE id = ?', pid);
  if (!p || (await getProductServiceType(ctx.env, p)) !== 'vpn') return ctx.answer('این محصول VPN نیست');
  const pricing = await getVpnPricing(ctx.env, pid);
  const plans = await getVpnPlans(ctx.env, pid);
  const rows = plans.map((plan) => [btn(`🗑 ${planLabel(plan)}`, `adm:vpd:${pid}:${plan.id}`)]);
  rows.push([btn('➕ افزودن / ویرایش پلن', `adm:vpa:${pid}`)]);
  rows.push(backTo(`adm:pv:${pid}`, '🔙 بازگشت به محصول'));
  await ctx.show(
    `${header('🌐 پلن‌های ثابت VPN')}\n\n🏷 <b>${esc(p.title)}</b>\n${pricing ? 'قیمت‌گذاری خودکار فعال است؛ تا زمان حذف آن، مشتری محدوده و قیمت هر گیگ را می‌بیند، نه پلن‌های ثابت.' : plans.length ? 'برای حذف یک پلن روی آن بزنید.' : 'هنوز پلن ثابتی ثبت نشده است. اگر قیمت‌گذاری خودکار هم نداشته باشید، قیمت پایه محصول اعمال می‌شود.'}\n\nبرای ویرایش قیمت، همان حجم و مدت را دوباره ثبت کنید.`,
    kb(...rows)
  );
}

export async function vpnPlanDelete(ctx, pid, planId) {
  await deleteVpnPlan(ctx.env, pid, planId);
  await logAdmin(ctx.env, ctx.userId, 'vpn_plan_delete', `product:${pid} plan:${planId}`);
  await ctx.answer('پلن حذف شد');
  await vpnPlansMenu(ctx, pid);
}

// ─────────────────────────────────────────────────────────────
// دسته‌بندی‌ها
// ─────────────────────────────────────────────────────────────
export async function categoryMenu(ctx) {
  const d = db(ctx.env);
  const cats = await d.all(
    `SELECT c.*, (SELECT COUNT(*) FROM products p WHERE p.category_id = c.id) AS pc
     FROM categories c ORDER BY c.sort_order, c.id`
  );
  const rows = cats.map((c) => [btn(`${c.is_active ? '✅' : '🚫'} ${c.emoji || '📦'} ${cut(c.title, 20)} (${num(c.pc)})`, `adm:cv:${c.id}`)]);
  rows.push([btn('➕ ساخت دسته‌بندی', 'adm:cn')]);
  rows.push(backTo(ADMIN_HOME, '🔙 بازگشت'));
  await ctx.show(
    `${header('🗂 دسته‌بندی‌ها')}\n\n${cats.length ? '👆 برای مدیریت روی دسته بزنید:' : '📭 دسته‌بندی‌ای ثبت نشده است.'}`,
    kb(...rows)
  );
}

export async function categoryView(ctx, id) {
  const d = db(ctx.env);
  const c = await d.first('SELECT * FROM categories WHERE id = ?', id);
  if (!c) {
    await ctx.answer('دسته یافت نشد');
    await categoryMenu(ctx);
    return;
  }
  const type = await getCategoryServiceType(ctx.env, c);
  await ctx.show(
    `${header('🗂 مدیریت دسته‌بندی')}\n\n🆔 <code>${c.id}</code>\n${c.emoji || '📦'} نام: <b>${esc(c.title)}</b>\n🧩 نوع خدمت: ${esc(SERVICE_TYPES[type].label)}\n📌 وضعیت: ${c.is_active ? '✅ فعال' : '🚫 غیرفعال'}`,
    kb(
      [btn('🏷 تغییر نام', `adm:cf:${c.id}:title`), btn('😀 تغییر ایموجی', `adm:cf:${c.id}:emoji`)],
      [btn('🧩 نوع خدمت', `adm:cty:${c.id}`), btn(c.is_active ? '🚫 غیرفعال' : '✅ فعال', `adm:ct:${c.id}`)],
      [btn('🗑 حذف', `adm:cdel:${c.id}`)],
      backTo('adm:cat', '🔙 بازگشت')
    )
  );
}

export async function categoryDelete(ctx, id, confirmed = false) {
  const d = db(ctx.env);
  if (!confirmed) {
    await ctx.show(
      `${header('🗑 حذف دسته‌بندی')}\n\n⚠️ آیا از حذف دسته <code>#${id}</code> مطمئن هستید؟\nمحصولات این دسته بدون دسته می‌شوند (حذف نمی‌شوند).`,
      kb([btn('✅ بله، حذف کن', `adm:cdelc:${id}`)], backTo(`adm:cv:${id}`, '❌ انصراف'))
    );
    return;
  }
  await d.run('DELETE FROM categories WHERE id = ?', id);
  await d.run('UPDATE products SET category_id = NULL WHERE category_id = ?', id);
  await logAdmin(ctx.env, ctx.userId, 'category_delete', `category:${id}`);
  await ctx.show(`${header('🗑 دسته‌بندی حذف شد')}`, kb(backTo('adm:cat', '🔙 بازگشت')));
}

export async function categoryToggle(ctx, id) {
  const d = db(ctx.env);
  await d.run('UPDATE categories SET is_active = CASE is_active WHEN 1 THEN 0 ELSE 1 END WHERE id = ?', id);
  await ctx.answer('وضعیت دسته تغییر کرد');
  await categoryView(ctx, id);
}

// ─────────────────────────────────────────────────────────────
// سفارش‌ها
// ─────────────────────────────────────────────────────────────
export async function ordersMenu(ctx) {
  const d = db(ctx.env);
  const a = await d.first("SELECT COUNT(*) AS c FROM orders WHERE status = 'awaiting_review'");
  const b = await d.first("SELECT COUNT(*) AS c FROM orders WHERE status = 'awaiting_payment'");
  const c = await d.first("SELECT COUNT(*) AS c FROM orders WHERE status IN ('paid','delivered')");
  const delivery = await d.first("SELECT COUNT(*) AS c FROM orders WHERE status = 'paid'");
  await ctx.show(
    `${header('🧾 مدیریت سفارش‌ها')}\n\n🕓 در انتظار تایید: <b>${num(a.c)}</b>\n⏳ در انتظار پرداخت: <b>${num(b.c)}</b>\n📦 در انتظار تحویل دستی: <b>${num(delivery.c)}</b>\n✅ پرداخت‌شده/تحویل‌شده: <b>${num(c.c)}</b>`,
    kb(
      [btn(`🕓 در انتظار تایید (${num(a.c)})`, 'adm:ol:review:1'), btn(`⏳ در انتظار پرداخت (${num(b.c)})`, 'adm:ol:unpaid:1')],
      [btn(`📦 در انتظار تحویل (${num(delivery.c)})`, 'adm:ol:delivery:1'), btn('✅ تحویل‌شده', 'adm:ol:delivered:1')],
      [btn('💳 پرداخت‌شده', 'adm:ol:paid:1'), btn('📜 همه سفارش‌ها', 'adm:ol:all:1')],
      backTo(ADMIN_HOME, '🔙 بازگشت به پنل')
    )
  );
}

const ORDER_FILTERS = {
  review: "status = 'awaiting_review'",
  unpaid: "status = 'awaiting_payment'",
  delivery: "status = 'paid'",
  delivered: "status = 'delivered'",
  paid: "status IN ('paid','delivered')",
  rejected: "status = 'rejected'",
  all: '1 = 1',
};

export async function orderList(ctx, filter = 'all', page = 1) {
  const d = db(ctx.env);
  const where = ORDER_FILTERS[filter] || '1 = 1';
  const total = await d.first(`SELECT COUNT(*) AS c FROM orders WHERE ${where}`);
  const pages = Math.max(1, Math.ceil(total.c / PER));
  const p = Math.min(Math.max(1, page), pages);
  const rows = await d.all(`SELECT * FROM orders WHERE ${where} ORDER BY id DESC LIMIT ? OFFSET ?`, PER, (p - 1) * PER);
  const rowsKb = rows.map((o) => [
    btn(`${orderStatusText(o.status).split(' ')[0]} ${orderCode(o.id)} | ${money(o.total)}`, `adm:od:${o.id}`),
  ]);
  const nav = [];
  if (p > 1) nav.push(btn('◀️', `adm:ol:${filter}:${p - 1}`));
  if (p < pages) nav.push(btn('▶️', `adm:ol:${filter}:${p + 1}`));
  if (nav.length) rowsKb.push(nav);
  rowsKb.push(backTo('adm:or', '🔙 بازگشت'));
  await ctx.show(
    `${header('🧾 سفارش‌ها')}\n\n${rows.length ? '👆 برای مشاهده جزئیات بزنید:' : '📭 سفارشی در این بخش نیست.'}\n${SEP}\n📊 ${num(total.c)} سفارش | صفحه ${num(p)}/${num(pages)}`,
    kb(...rowsKb)
  );
}

export async function orderViewAdmin(ctx, id) {
  const env = ctx.env;
  const d = db(env);
  const o = await d.first('SELECT * FROM orders WHERE id = ?', id);
  if (!o) {
    await ctx.answer('سفارش یافت نشد');
    return;
  }
  const u = await d.first('SELECT * FROM users WHERE id = ?', o.user_id);
  const selection = await selectionText(await getOrderSelection(env, id), env);
  const deliveryItems = await getOrderDeliveryItems(env, id);
  const pendingDelivery = deliveryItems.filter((item) => !item.sent_at).length;
  const canStage = openDeliveryOrder(o.status);
  const text =
    `${header(`🧾 سفارش ${orderCode(o.id)}`)}\n\n` +
    `👤 کاربر: ${esc((u && u.first_name) || '—')}${u && u.username ? ` (@${esc(u.username)})` : ''}\n` +
    `🆔 <code>${o.user_id}</code>\n` +
    `🏷 محصول: <b>${esc(o.product_title)}</b>\n` +
    (selection ? `${selection}\n` : '') +
    `💰 قیمت: ${money(o.price)}${o.discount ? ` | 🎟 تخفیف: ${money(o.discount)}` : ''}\n` +
    `💵 مبلغ نهایی: <b>${money(o.total)}</b>\n` +
    `💳 روش پرداخت: ${o.payment_method === 'wallet' ? 'کیف پول' : 'کارت‌به‌کارت'}\n` +
    `${SEP}\n` +
    `📌 وضعیت: ${orderStatusText(o.status)}\n` +
    `📅 ثبت: ${faDate(o.created_at)}\n` +
    (o.paid_at ? `💳 پرداخت: ${faDate(o.paid_at)}\n` : '') +
    (o.delivered_at ? `✅ تحویل: ${faDate(o.delivered_at)}\n` : '') +
    (o.receipt_file_id ? `🧾 رسید: ✅ ارسال شده\n` : `🧾 رسید: ❌ ندارد\n`) +
    (canStage || deliveryItems.length ? `📦 محتوای اختصاصی تحویل: <b>${num(deliveryItems.length)}</b>${canStage && pendingDelivery ? ` (${num(pendingDelivery)} مورد در انتظار ارسال)` : ''}\n` : '');

  const rows = [];
  if (['awaiting_review', 'awaiting_payment'].includes(o.status)) {
    rows.push([btn('✅ تایید پرداخت', `adm:orok:${o.id}`), btn('❌ رد پرداخت', `adm:orno:${o.id}`)]);
  }
  if (canStage) rows.push([btn('➕ افزودن فایل / محتوای تحویل', `adm:oqadd:${o.id}`)]);
  if (canStage || deliveryItems.length) rows.push([btn(`📋 محتوای تحویل (${num(deliveryItems.length)})`, `adm:oq:${o.id}:1`)]);
  if (o.status === 'paid') rows.push([btn('✅ تحویل داده شد | ثبت تحویل سفارش', `adm:ordel:${o.id}`)]);
  if (o.status === 'delivered') rows.push([btn('📤 ارسال مجدد محصول', `adm:ordel:${o.id}`)]);
  rows.push([btn('👤 پروفایل کاربر', `adm:uv:${o.user_id}`)]);
  rows.push(backTo('adm:or', '🔙 بازگشت'));

  if (o.receipt_file_id) {
    await ctx.tg.sendPhoto(ctx.chatId, o.receipt_file_id, { caption: `🧾 رسید سفارش ${orderCode(o.id)}` });
  }
  await ctx.show(text, kb(...rows));
}

function openDeliveryOrder(status) {
  return ['awaiting_payment', 'awaiting_review', 'paid'].includes(status);
}

function deliveryQueueKeyboard(id, count = 0) {
  return kb(
    [btn(`📋 محتوای تحویل (${num(count)})`, `adm:oq:${id}:1`)],
    [btn('✅ پایان افزودن محتوا', `adm:oqdone:${id}`)],
    backTo(`adm:od:${id}`, '🔙 بازگشت به سفارش')
  );
}

async function clearDeliverySession(ctx, id) {
  const session = await getSession(ctx.env, ctx.chatId);
  if (session.state === 'order_delivery' && Number(session.data.order_id) === Number(id)) await clearSession(ctx.env, ctx.chatId);
}

export async function orderDeliveryQueueStart(ctx, id) {
  const order = await db(ctx.env).first('SELECT id, status FROM orders WHERE id = ?', id);
  if (!order) return ctx.answer('سفارش یافت نشد');
  if (!openDeliveryOrder(order.status)) return ctx.answer('این سفارش بسته است؛ نمی‌توان محتوا اضافه کرد');
  await setSession(ctx.env, ctx.chatId, 'order_delivery', { order_id: id });
  const items = await getOrderDeliveryItems(ctx.env, id);
  await ctx.show(
    `${header(`➕ محتوای تحویل سفارش ${orderCode(id)}`)}\n\nمتن، فایل، عکس، ویدیو یا سایر محتوای تحویل را یکی‌یکی در همین چت ارسال کنید. می‌توانید چند مورد پشت سر هم بفرستید.\n\n⏳ هیچ موردی تا زدن دکمه «تحویل داده شد» برای مشتری ارسال نمی‌شود. برای پایان، دکمه زیر یا /done را بزنید.`,
    deliveryQueueKeyboard(id, items.length)
  );
}

export async function orderDeliveryQueueView(ctx, id, page = 1) {
  const order = await db(ctx.env).first('SELECT id, status FROM orders WHERE id = ?', id);
  if (!order) return ctx.answer('سفارش یافت نشد');
  const items = await getOrderDeliveryItems(ctx.env, id);
  const canEdit = openDeliveryOrder(order.status);
  const per = 6;
  const pages = Math.max(1, Math.ceil(items.length / per));
  const current = Math.min(Math.max(1, page), pages);
  const slice = items.slice((current - 1) * per, current * per);
  const rows = [];
  for (let i = 0; i < slice.length; i++) {
    const item = slice[i];
    const index = (current - 1) * per + i + 1;
    const actions = [btn(`👁 ${num(index)}`, `adm:oqp:${id}:${item.id}`)];
    if (canEdit && !item.sent_at) actions.push(btn(`🗑 حذف ${num(index)}`, `adm:oqdel:${id}:${item.id}`));
    rows.push(actions);
  }
  const nav = [];
  if (current > 1) nav.push(btn('◀️', `adm:oq:${id}:${current - 1}`));
  if (current < pages) nav.push(btn('▶️', `adm:oq:${id}:${current + 1}`));
  if (nav.length) rows.push(nav);
  if (canEdit) rows.push([btn('➕ افزودن فایل / محتوای تحویل', `adm:oqadd:${id}`)]);
  if (order.status === 'paid') rows.push([btn('✅ تحویل داده شد | ثبت تحویل سفارش', `adm:ordel:${id}`)]);
  rows.push(backTo(`adm:od:${id}`, '🔙 بازگشت به سفارش'));
  const lines = slice.map((item, index) => `${num((current - 1) * per + index + 1)}. ${esc(orderDeliveryItemLabel(item))}${item.sent_at ? ' ✅ ارسال‌شده' : ''}`).join('\n');
  await ctx.show(`${header(`📋 محتوای تحویل سفارش ${orderCode(id)}`)}\n\n${lines || '📭 هنوز محتوایی اضافه نشده است.'}\n${SEP}\n${canEdit ? 'محتوا فقط با دکمه «تحویل داده شد» به مشتری ارسال می‌شود.' : 'این سفارش بسته است؛ محتوا فقط برای مشاهده است.'}${pages > 1 ? `\nصفحه ${num(current)} از ${num(pages)}` : ''}`, kb(...rows));
}

export async function orderDeliveryQueueDone(ctx, id) {
  await clearDeliverySession(ctx, id);
  await ctx.answer('افزودن محتوا پایان یافت');
  await orderViewAdmin(ctx, id);
}

export async function orderDeliveryQueueDelete(ctx, id, itemId) {
  const order = await db(ctx.env).first('SELECT status FROM orders WHERE id = ?', id);
  if (!order || !openDeliveryOrder(order.status)) return ctx.answer('این محتوا قابل حذف نیست');
  if (!(await removeOrderDeliveryItem(ctx.env, id, itemId))) return ctx.answer('مورد یافت نشد یا قبلاً ارسال شده است');
  await ctx.answer('مورد از صف حذف شد');
  await orderDeliveryQueueView(ctx, id, 1);
}

export async function orderDeliveryQueuePreview(ctx, id, itemId) {
  const order = await db(ctx.env).first('SELECT id, user_id FROM orders WHERE id = ?', id);
  if (!order) return ctx.answer('سفارش یافت نشد');
  const item = (await getOrderDeliveryItems(ctx.env, id)).find((entry) => Number(entry.id) === Number(itemId));
  if (!item) return ctx.answer('مورد یافت نشد');
  if (String(order.user_id) === String(ctx.chatId)) return ctx.answer('این سفارش برای همین حساب است؛ پیش‌نمایش ارسال نمی‌شود');
  try {
    if (!(await sendOrderDeliveryItem(ctx.tg, ctx.chatId, item))) return ctx.answer('پیش‌نمایش در دسترس نیست', { show_alert: true });
  } catch { return ctx.answer('پیش‌نمایش در دسترس نیست', { show_alert: true }); }
  await ctx.answer('پیش‌نمایش فقط برای مدیر ارسال شد');
}

export async function handleOrderDeliveryInput(ctx) {
  if (!ctx.admin) return false;
  const session = await getSession(ctx.env, ctx.chatId);
  if (session.state !== 'order_delivery') return false;
  const id = Number(session.data.order_id) || 0;
  const order = await db(ctx.env).first('SELECT status FROM orders WHERE id = ?', id);
  if (!order || !openDeliveryOrder(order.status)) {
    await clearDeliverySession(ctx, id);
    await ctx.reply('ℹ️ این سفارش دیگر برای افزودن محتوا باز نیست.');
    return true;
  }
  if ((ctx.message.text || '').trim().toLowerCase() === '/done') {
    await orderDeliveryQueueDone(ctx, id);
    return true;
  }
  const content = parseOrderDeliveryMessage(ctx.message);
  if (!content) {
    await ctx.reply('⚠️ لطفاً متن یا فایل معتبر ارسال کنید؛ برای پایان /done را بزنید.', deliveryQueueKeyboard(id, (await getOrderDeliveryItems(ctx.env, id)).length));
    return true;
  }
  const added = await addOrderDeliveryItem(ctx.env, id, ctx.message.message_id, content);
  const items = await getOrderDeliveryItems(ctx.env, id);
  if (!added && !items.some((item) => Number(item.message_id) === Number(ctx.message.message_id))) {
    await clearDeliverySession(ctx, id);
    await ctx.reply('ℹ️ این سفارش دیگر برای افزودن محتوا باز نیست.');
    return true;
  }
  await ctx.reply(`${added ? '✅ به صف تحویل این سفارش اضافه شد.' : 'ℹ️ این پیام قبلاً در صف ثبت شده است.'}\n📦 سفارش: <code>${orderCode(id)}</code>\n🔢 تعداد محتوا: <b>${num(items.length)}</b>\n⏳ هنوز برای مشتری ارسال نشده است.`, deliveryQueueKeyboard(id, items.length));
  return true;
}

export async function orderApprove(ctx, id) {
  const env = ctx.env;
  const d = db(env);
  const o = await d.first('SELECT * FROM orders WHERE id = ?', id);
  if (!o) {
    await ctx.answer('سفارش یافت نشد');
    return;
  }
  if (['paid', 'delivered'].includes(o.status)) {
    await ctx.answer('پرداخت این سفارش قبلاً تایید شده است.');
    return orderViewAdmin(ctx, id);
  }
  if (!['awaiting_payment', 'awaiting_review'].includes(o.status)) {
    await ctx.answer('این سفارش قابل تایید نیست');
    return;
  }
  const now = nowIso();
  const result = await d.run("UPDATE orders SET status = 'paid', paid_at = COALESCE(paid_at, ?) WHERE id = ? AND status IN ('awaiting_payment','awaiting_review')", now, id);
  if (!changesOf(result)) return orderViewAdmin(ctx, id);
  if (o.coupon_code) await d.run('UPDATE coupons SET used_count = used_count + 1 WHERE code = ?', o.coupon_code);
  await ctx.answer('پرداخت تایید شد؛ سفارش در انتظار تحویل است ✅');
  await ctx.tg.sendMessage(
    o.user_id,
    `${header('✅ پرداخت تایید شد')}\n\n🧾 سفارش: <code>${orderCode(o.id)}</code>\n🏷 ${esc(o.product_title)}\n💵 ${money(o.total)}\n\n⏳ سفارش شما در انتظار تحویل دستی توسط مدیریت است؛ پس از تحویل به شما اطلاع داده می‌شود.`
  );
  await logAdmin(env, ctx.userId, 'order_approve', `order:${id} total:${o.total}`);
  await orderViewAdmin(ctx, id);
}

export async function orderReject(ctx, id) {
  const env = ctx.env;
  const d = db(env);
  const o = await d.first('SELECT * FROM orders WHERE id = ?', id);
  if (!o) {
    await ctx.answer('سفارش یافت نشد');
    return;
  }
  if (!['awaiting_payment', 'awaiting_review'].includes(o.status)) {
    await ctx.answer('این سفارش قابل رد نیست');
    return orderViewAdmin(ctx, id);
  }
  const result = await d.run("UPDATE orders SET status = 'rejected' WHERE id = ? AND status IN ('awaiting_payment','awaiting_review')", id);
  if (!changesOf(result)) return orderViewAdmin(ctx, id);
  await ctx.answer('سفارش رد شد');
  await ctx.tg.sendMessage(
    o.user_id,
    `${header('❌ سفارش رد شد')}\n\n🧾 سفارش: <code>${orderCode(o.id)}</code>\n🏷 ${esc(o.product_title)}\n💵 ${money(o.total)}\n\nدر صورت واریز مبلغ، با پشتیبانی تماس بگیرید.`,
    { reply_markup: kb([btn('📞 پشتیبانی', 'm:support'), btn('📦 سفارشات من', 'm:orders')]) }
  );
  await logAdmin(env, ctx.userId, 'order_reject', `order:${id}`);
  await orderViewAdmin(ctx, id);
}

export async function orderRedeliver(ctx, id) {
  const env = ctx.env;
  const d = db(env);
  const o = await d.first('SELECT * FROM orders WHERE id = ?', id);
  if (!o) {
    await ctx.answer('سفارش یافت نشد');
    return;
  }
  if (!['paid', 'delivered'].includes(o.status)) {
    await ctx.answer('ابتدا پرداخت سفارش را تایید کنید');
    return;
  }
  await clearDeliverySession(ctx, id);
  const result = await deliverOrder(env, ctx.tg, id);
  if (!result.ok) return ctx.answer(result.reason === 'send_failed' ? 'ارسال به مشتری ناموفق بود؛ محتوا یا دسترسی ربات را بررسی و دوباره تلاش کنید' : 'تحویل سفارش انجام نشد');
  if (o.status === 'paid') await logAdmin(env, ctx.userId, 'order_deliver', `order:${id}`);
  await ctx.answer(o.status === 'paid' ? 'تحویل ثبت شد و مشتری مطلع شد ✅' : 'محصول مجدداً ارسال شد ✅');
  await orderViewAdmin(ctx, id);
}

// ─────────────────────────────────────────────────────────────
// کاربران
// ─────────────────────────────────────────────────────────────
export async function usersMenu(ctx) {
  const d = db(ctx.env);
  const total = await d.first('SELECT COUNT(*) AS c FROM users');
  const blocked = await d.first('SELECT COUNT(*) AS c FROM users WHERE is_blocked = 1');
  await ctx.show(
    `${header('👥 مدیریت کاربران')}\n\n👥 کل کاربران: <b>${num(total.c)}</b>\n🚫 مسدودها: <b>${num(blocked.c)}</b>`,
    kb(
      [btn('🔍 جستجوی کاربر', 'adm:ufind'), btn('🆕 آخرین کاربران', 'adm:ul:1')],
      [btn('🚫 کاربران مسدود', 'adm:ubl:1')],
      backTo(ADMIN_HOME, '🔙 بازگشت به پنل')
    )
  );
}

export async function userList(ctx, page = 1, mode = 'all') {
  const d = db(ctx.env);
  const where = mode === 'blocked' ? 'is_blocked = 1' : '1 = 1';
  const total = await d.first(`SELECT COUNT(*) AS c FROM users WHERE ${where}`);
  const pages = Math.max(1, Math.ceil(total.c / PER));
  const p = Math.min(Math.max(1, page), pages);
  const rows = await d.all(`SELECT * FROM users WHERE ${where} ORDER BY joined_at DESC LIMIT ? OFFSET ?`, PER, (p - 1) * PER);
  const rowsKb = rows.map((u) => [
    btn(`${u.is_blocked ? '🚫' : '👤'} ${cut(u.first_name || 'کاربر', 18)}${u.username ? ' @' + cut(u.username, 12) : ''} | ${u.id}`, `adm:uv:${u.id}`),
  ]);
  const nav = [];
  if (p > 1) nav.push(btn('◀️', `adm:${mode === 'blocked' ? 'ubl' : 'ul'}:${p - 1}`));
  if (p < pages) nav.push(btn('▶️', `adm:${mode === 'blocked' ? 'ubl' : 'ul'}:${p + 1}`));
  if (nav.length) rowsKb.push(nav);
  rowsKb.push(backTo('adm:us', '🔙 بازگشت'));
  await ctx.show(
    `${header('👥 کاربران')}\n\n${rows.length ? '👆 برای مشاهده پروفایل بزنید:' : '📭 کاربری یافت نشد.'}\n${SEP}\n📊 ${num(total.c)} کاربر | صفحه ${num(p)}/${num(pages)}`,
    kb(...rowsKb)
  );
}

export async function userView(ctx, id) {
  const env = ctx.env;
  const d = db(env);
  const u = await d.first('SELECT * FROM users WHERE id = ?', id);
  if (!u) {
    await ctx.answer('کاربر یافت نشد');
    return;
  }
  const agg = await d.first(
    `SELECT COUNT(*) AS cnt, COALESCE(SUM(total),0) AS sum FROM orders WHERE user_id = ? AND status IN ('paid','delivered')`,
    id
  );
  const refs = await d.first('SELECT COUNT(*) AS c FROM users WHERE referrer_id = ?', id);
  const pend = await d.first("SELECT COUNT(*) AS c FROM transactions WHERE user_id = ? AND type = 'charge' AND status = 'pending'", id);
  const text =
    `${header('👤 پروفایل کاربر')}\n\n` +
    `🏷 نام: <b>${esc(u.first_name || '—')} ${esc(u.last_name || '')}</b>\n` +
    `🔗 یوزرنیم: ${u.username ? '@' + esc(u.username) : '—'}\n` +
    `🆔 آیدی: <code>${u.id}</code>\n` +
    `📅 عضویت: ${faDate(u.joined_at)}\n` +
    `👛 موجودی: <b>${money(u.balance)}</b>\n` +
    `🧾 خریدها: ${num(agg.cnt)} | مجموع: ${money(agg.sum)}\n` +
    `👥 زیرمجموعه: ${num(refs.c)}\n` +
    `🕓 شارژ در انتظار: ${num(pend.c)}\n` +
    `📌 وضعیت: ${u.is_blocked ? '🚫 مسدود' : '✅ فعال'}`;
  await ctx.show(
    text,
    kb(
      [btn('➕ افزایش موجودی', `adm:uadj:${u.id}:+`), btn('➖ کاهش موجودی', `adm:uadj:${u.id}:-`)],
      [btn('📦 سفارش‌های کاربر', `adm:uor:${u.id}`)],
      [btn(u.is_blocked ? '✅ آزادسازی' : '🚫 مسدودسازی', `adm:${u.is_blocked ? 'uunblock' : 'ublock'}:${u.id}`)],
      [btn('💬 ارسال پیام', `adm:umsg:${u.id}`)],
      backTo('adm:us', '🔙 بازگشت')
    )
  );
}

export async function userBlock(ctx, id, block = true) {
  const d = db(ctx.env);
  await d.run('UPDATE users SET is_blocked = ? WHERE id = ?', block ? 1 : 0, id);
  await logAdmin(ctx.env, ctx.userId, block ? 'user_block' : 'user_unblock', `user:${id}`);
  await ctx.answer(block ? 'کاربر مسدود شد' : 'کاربر آزاد شد');
  if (block) await ctx.tg.sendMessage(id, '🚫 دسترسی شما به ربات توسط مدیریت مسدود شد.');
  else await ctx.tg.sendMessage(id, '✅ دسترسی شما به ربات آزاد شد.');
  await userView(ctx, id);
}

export async function userOrders(ctx, id, page = 1) {
  const d = db(ctx.env);
  const total = await d.first('SELECT COUNT(*) AS c FROM orders WHERE user_id = ?', id);
  const pages = Math.max(1, Math.ceil(total.c / PER));
  const p = Math.min(Math.max(1, page), pages);
  const rows = await d.all('SELECT * FROM orders WHERE user_id = ? ORDER BY id DESC LIMIT ? OFFSET ?', id, PER, (p - 1) * PER);
  const rowsKb = rows.map((o) => [btn(`${orderStatusText(o.status).split(' ')[0]} ${orderCode(o.id)} | ${money(o.total)}`, `adm:od:${o.id}`)]);
  const nav = [];
  if (p > 1) nav.push(btn('◀️', `adm:uor:${id}:${p - 1}`));
  if (p < pages) nav.push(btn('▶️', `adm:uor:${id}:${p + 1}`));
  if (nav.length) rowsKb.push(nav);
  rowsKb.push(backTo(`adm:uv:${id}`, '🔙 بازگشت'));
  await ctx.show(
    `${header('📦 سفارش‌های کاربر')}\n\n${rows.length ? '👆 برای جزئیات بزنید:' : '📭 سفارشی ندارد.'}\n${SEP}\n📊 ${num(total.c)} سفارش`,
    kb(...rowsKb)
  );
}

// ─────────────────────────────────────────────────────────────
// کیف پول / تراکنش‌ها
// ─────────────────────────────────────────────────────────────
export async function walletMenuAdmin(ctx) {
  const d = db(ctx.env);
  const pend = await d.first("SELECT COUNT(*) AS c FROM transactions WHERE type = 'charge' AND status = 'pending'");
  await ctx.show(
    `${header('💰 مدیریت کیف پول')}\n\n🕓 درخواست‌های شارژ در انتظار: <b>${num(pend.c)}</b>`,
    kb(
      [btn(`🕓 درخواست‌های شارژ (${num(pend.c)})`, 'adm:wp')],
      [btn('📜 آخرین تراکنش‌ها', 'adm:wtx:1')],
      backTo(ADMIN_HOME, '🔙 بازگشت به پنل')
    )
  );
}

export async function pendingCharges(ctx, page = 1) {
  const d = db(ctx.env);
  const total = await d.first("SELECT COUNT(*) AS c FROM transactions WHERE type = 'charge' AND status = 'pending'");
  const pages = Math.max(1, Math.ceil(total.c / PER));
  const p = Math.min(Math.max(1, page), pages);
  const rows = await d.all(
    "SELECT t.*, u.first_name FROM transactions t LEFT JOIN users u ON u.id = t.user_id WHERE t.type = 'charge' AND t.status = 'pending' ORDER BY t.id DESC LIMIT ? OFFSET ?",
    PER,
    (p - 1) * PER
  );
  const rowsKb = rows.map((t) => [btn(`#${t.id} | ${cut(t.first_name || 'کاربر', 14)} | ${money(t.amount)}`, `adm:wd:${t.id}`)]);
  const nav = [];
  if (p > 1) nav.push(btn('◀️', `adm:wp:${p - 1}`));
  if (p < pages) nav.push(btn('▶️', `adm:wp:${p + 1}`));
  if (nav.length) rowsKb.push(nav);
  rowsKb.push(backTo('adm:wl', '🔙 بازگشت'));
  await ctx.show(
    `${header('🕓 درخواست‌های شارژ')}\n\n${rows.length ? '👆 برای بررسی بزنید:' : '📭 درخواستی در انتظار نیست.'}`,
    kb(...rowsKb)
  );
}

export async function chargeView(ctx, txId) {
  const d = db(ctx.env);
  const t = await d.first('SELECT * FROM transactions WHERE id = ?', txId);
  if (!t) {
    await ctx.answer('درخواست یافت نشد');
    return;
  }
  const u = await d.first('SELECT * FROM users WHERE id = ?', t.user_id);
  const text =
    `${header('💳 درخواست شارژ')}\n\n` +
    `🧾 شماره درخواست: <code>#${t.id}</code>\n` +
    `👤 کاربر: ${esc((u && u.first_name) || '—')}${u && u.username ? ` (@${esc(u.username)})` : ''}\n` +
    `🆔 <code>${t.user_id}</code>\n` +
    `💰 مبلغ: <b>${money(t.amount)}</b>\n` +
    `📅 تاریخ: ${faDate(t.created_at)}\n` +
    `📌 وضعیت: ${txStatusText(t.status)}\n` +
    `👛 موجودی فعلی کاربر: ${money((u && u.balance) || 0)}`;
  const rows = [];
  if (t.status === 'pending') {
    rows.push([btn('✅ تایید و شارژ', `adm:wok:${t.id}`), btn('❌ رد درخواست', `adm:wno:${t.id}`)]);
  }
  rows.push([btn('👤 پروفایل کاربر', `adm:uv:${t.user_id}`)]);
  rows.push(backTo('adm:wp', '🔙 بازگشت'));
  if (t.receipt_file_id) await ctx.tg.sendPhoto(ctx.chatId, t.receipt_file_id, { caption: `🧾 رسید درخواست #${t.id}` });
  await ctx.show(text, kb(...rows));
}

export async function chargeApprove(ctx, txId) {
  const env = ctx.env;
  const d = db(env);
  const t = await d.first('SELECT * FROM transactions WHERE id = ?', txId);
  if (!t) {
    await ctx.answer('درخواست یافت نشد');
    return;
  }
  if (t.status !== 'pending') {
    await ctx.answer('این درخواست قبلاً بررسی شده است.');
    return;
  }
  const res = await d.run("UPDATE transactions SET status = 'done' WHERE id = ? AND status = 'pending'", txId);
  if (changesOf(res) === 0) {
    await ctx.answer('این درخواست قبلاً بررسی شده است.');
    return;
  }
  await d.run('UPDATE users SET balance = balance + ? WHERE id = ?', t.amount, t.user_id);
  const u = await getUser(env, t.user_id);
  await d.run('UPDATE transactions SET balance_after = ? WHERE id = ?', u.balance, txId);
  await ctx.answer('شارژ تایید شد ✅');
  await ctx.tg.sendMessage(
    t.user_id,
    `${header('✅ شارژ کیف پول تایید شد')}\n\n💰 مبلغ: <b>${money(t.amount)}</b>\n👛 موجودی جدید: <b>${money(u.balance)}</b>`,
    kb([btn('💰 کیف پول', 'm:wallet'), btn('🛒 خرید', 'm:shop')])
  );
  await logAdmin(env, ctx.userId, 'charge_approve', `tx:${txId} user:${t.user_id} amount:${t.amount}`);
  await chargeView(ctx, txId);
}

export async function chargeReject(ctx, txId) {
  const env = ctx.env;
  const d = db(env);
  const t = await d.first('SELECT * FROM transactions WHERE id = ?', txId);
  if (!t) {
    await ctx.answer('درخواست یافت نشد');
    return;
  }
  if (t.status !== 'pending') {
    await ctx.answer('این درخواست قبلاً بررسی شده است.');
    return;
  }
  await d.run("UPDATE transactions SET status = 'rejected' WHERE id = ?", txId);
  await ctx.answer('درخواست رد شد');
  await ctx.tg.sendMessage(
    t.user_id,
    `${header('❌ درخواست شارژ رد شد')}\n\n💰 مبلغ: ${money(t.amount)}\nدر صورت واریز مبلغ، با پشتیبانی تماس بگیرید.`
  );
  await logAdmin(env, ctx.userId, 'charge_reject', `tx:${txId} user:${t.user_id}`);
  await chargeView(ctx, txId);
}

export async function txList(ctx, page = 1) {
  const d = db(ctx.env);
  const total = await d.first('SELECT COUNT(*) AS c FROM transactions');
  const pages = Math.max(1, Math.ceil(total.c / PER));
  const p = Math.min(Math.max(1, page), pages);
  const rows = await d.all(
    'SELECT t.*, u.first_name FROM transactions t LEFT JOIN users u ON u.id = t.user_id ORDER BY t.id DESC LIMIT ? OFFSET ?',
    PER,
    (p - 1) * PER
  );
  const lines = rows.map((t) => {
    const sign = t.amount >= 0 ? '➕' : '➖';
    return `${sign} ${money(Math.abs(t.amount))} | ${esc(TX_TYPE[t.type] || t.type)} | ${txStatusText(t.status)}\n   👤 ${esc(cut(t.first_name || 'کاربر', 16))} | <code>${t.user_id}</code> | ${faDate(t.created_at)}`;
  });
  const nav = [];
  if (p > 1) nav.push(btn('◀️', `adm:wtx:${p - 1}`));
  if (p < pages) nav.push(btn('▶️', `adm:wtx:${p + 1}`));
  const rowsKb = [];
  if (nav.length) rowsKb.push(nav);
  rowsKb.push(backTo('adm:wl', '🔙 بازگشت'));
  await ctx.show(
    `${header('📜 تراکنش‌ها')}\n\n${rows.length ? lines.join('\n\n') : '📭 تراکنشی ثبت نشده.'}\n${SEP}\n📊 ${num(total.c)} تراکنش | صفحه ${num(p)}/${num(pages)}`,
    kb(...rowsKb)
  );
}

// ─────────────────────────────────────────────────────────────
// زیرمجموعه‌گیری (مدیر)
// ─────────────────────────────────────────────────────────────
export async function referralMenuAdmin(ctx) {
  const env = ctx.env;
  const settings = await getSettings(env);
  const d = db(env);
  const totalRefs = await d.first('SELECT COUNT(*) AS c FROM users WHERE referrer_id IS NOT NULL');
  const paid = await d.first("SELECT COALESCE(SUM(amount),0) AS s FROM transactions WHERE type = 'commission' AND status = 'done'");
  await ctx.show(
    `${header('👥 مدیریت زیرمجموعه‌گیری')}\n\n` +
      `🎯 درصد پورسانت فعلی: <b>${num(settings.ref_percent)}٪</b>\n` +
      `👥 کل دعوت‌ها: ${num(totalRefs.c)}\n` +
      `💵 مجموع پورسانت پرداختی: ${money(paid.s)}`,
    kb(
      [btn('🎯 تعیین درصد پورسانت', 'adm:rfs')],
      [btn('🏆 برترین دعوت‌کنندگان', 'adm:rft')],
      backTo(ADMIN_HOME, '🔙 بازگشت به پنل')
    )
  );
}

export async function referralTop(ctx) {
  const d = db(ctx.env);
  const rows = await d.all(
    `SELECT u.id, u.first_name, u.username, COUNT(c.id) AS cnt
     FROM users u JOIN users c ON c.referrer_id = u.id
     GROUP BY u.id ORDER BY cnt DESC LIMIT 15`
  );
  const lines = rows.map((r, i) => `${i + 1}. ${esc(r.first_name || 'کاربر')}${r.username ? ' @' + esc(r.username) : ''} — ${num(r.cnt)} زیرمجموعه`);
  await ctx.show(
    `${header('🏆 برترین دعوت‌کنندگان')}\n\n${rows.length ? lines.join('\n') : '📭 داده‌ای وجود ندارد.'}`,
    kb(backTo('adm:rf', '🔙 بازگشت'))
  );
}

// ─────────────────────────────────────────────────────────────
// آموزش (مدیر)
// ─────────────────────────────────────────────────────────────
export async function eduMenuAdmin(ctx) {
  const d = db(ctx.env);
  const cats = await d.first('SELECT COUNT(*) AS c FROM edu_categories');
  const lessons = await d.first('SELECT COUNT(*) AS c FROM lessons');
  await ctx.show(
    `${header('🎓 مدیریت آموزش‌ها')}\n\n🗂 دسته‌بندی‌ها: <b>${num(cats.c)}</b>\n📖 آموزش‌ها: <b>${num(lessons.c)}</b>`,
    kb(
      [btn('🗂 دسته‌بندی‌های آموزش', 'adm:edc'), btn('📖 لیست آموزش‌ها', 'adm:edl:1')],
      [btn('➕ افزودن آموزش', 'adm:edla'), btn('➕ دسته‌بندی جدید', 'adm:edcn')],
      backTo(ADMIN_HOME, '🔙 بازگشت به پنل')
    )
  );
}

export async function eduCatList(ctx) {
  const d = db(ctx.env);
  const cats = await d.all(
    `SELECT c.*, (SELECT COUNT(*) FROM lessons l WHERE l.category_id = c.id) AS lc FROM edu_categories c ORDER BY c.sort_order, c.id`
  );
  const rows = cats.map((c) => [btn(`${c.is_active ? '✅' : '🚫'} ${c.emoji || '📘'} ${cut(c.title, 20)} (${num(c.lc)})`, `adm:edcv:${c.id}`)]);
  rows.push([btn('➕ دسته‌بندی جدید', 'adm:edcn')]);
  rows.push(backTo('adm:ed', '🔙 بازگشت'));
  await ctx.show(
    `${header('🗂 دسته‌بندی آموزش')}\n\n${cats.length ? '👆 برای مدیریت انتخاب کنید:' : '📭 دسته‌ای ثبت نشده.'}`,
    kb(...rows)
  );
}

export async function eduCatView(ctx, id) {
  const d = db(ctx.env);
  const c = await d.first('SELECT * FROM edu_categories WHERE id = ?', id);
  if (!c) {
    await ctx.answer('دسته یافت نشد');
    return;
  }
  await ctx.show(
    `${header('🗂 دسته آموزش')}\n\n${c.emoji || '📘'} <b>${esc(c.title)}</b>\n📌 ${c.is_active ? '✅ فعال' : '🚫 غیرفعال'}`,
    kb(
      [btn('🏷 تغییر نام', `adm:edcf:${c.id}:title`), btn('😀 ایموجی', `adm:edcf:${c.id}:emoji`)],
      [btn(c.is_active ? '🚫 غیرفعال' : '✅ فعال', `adm:edct:${c.id}`)],
      [btn('🗑 حذف', `adm:edcd:${c.id}`)],
      backTo('adm:edc', '🔙 بازگشت')
    )
  );
}

export async function eduCatToggle(ctx, id) {
  await db(ctx.env).run('UPDATE edu_categories SET is_active = CASE is_active WHEN 1 THEN 0 ELSE 1 END WHERE id = ?', id);
  await ctx.answer('وضعیت تغییر کرد');
  await eduCatView(ctx, id);
}

export async function eduCatDelete(ctx, id) {
  const d = db(ctx.env);
  await d.run('DELETE FROM edu_categories WHERE id = ?', id);
  await d.run('UPDATE lessons SET category_id = NULL WHERE category_id = ?', id);
  await logAdmin(ctx.env, ctx.userId, 'edu_cat_delete', `cat:${id}`);
  await ctx.show(`${header('🗑 دسته حذف شد')}`, kb(backTo('adm:edc', '🔙 بازگشت')));
}

export async function lessonListAdmin(ctx, page = 1) {
  const d = db(ctx.env);
  const total = await d.first('SELECT COUNT(*) AS c FROM lessons');
  const pages = Math.max(1, Math.ceil(total.c / PER));
  const p = Math.min(Math.max(1, page), pages);
  const rows = await d.all('SELECT * FROM lessons ORDER BY id DESC LIMIT ? OFFSET ?', PER, (p - 1) * PER);
  const rowsKb = rows.map((l) => [
    btn(`${l.is_active ? '✅' : '🚫'} ${cut(l.title, 24)} | ${l.content_type}`, `adm:edlv:${l.id}`),
  ]);
  const nav = [];
  if (p > 1) nav.push(btn('◀️', `adm:edl:${p - 1}`));
  if (p < pages) nav.push(btn('▶️', `adm:edl:${p + 1}`));
  if (nav.length) rowsKb.push(nav);
  rowsKb.push(backTo('adm:ed', '🔙 بازگشت'));
  await ctx.show(
    `${header('📖 لیست آموزش‌ها')}\n\n${rows.length ? '👆 برای مدیریت انتخاب کنید:' : '📭 آموزشی ثبت نشده.'}\n${SEP}\n📊 ${num(total.c)} | صفحه ${num(p)}/${num(pages)}`,
    kb(...rowsKb)
  );
}

export async function lessonViewAdmin(ctx, id) {
  const d = db(ctx.env);
  const l = await d.first('SELECT * FROM lessons WHERE id = ?', id);
  if (!l) {
    await ctx.answer('آموزش یافت نشد');
    return;
  }
  await ctx.show(
    `${header('📖 مدیریت آموزش')}\n\n🆔 <code>${l.id}</code>\n🏷 عنوان: <b>${esc(l.title)}</b>\n📄 توضیح: ${esc(cut(l.description || '—', 200))}\n🧩 نوع محتوا: ${l.content_type}\n📌 وضعیت: ${l.is_active ? '✅ فعال' : '🚫 غیرفعال'}`,
    kb(
      [btn('🏷 عنوان', `adm:edlf:${l.id}:title`), btn('📄 توضیحات', `adm:edlf:${l.id}:description`)],
      [btn('📝 متن آموزش', `adm:edlf:${l.id}:content`)],
      [btn(l.is_active ? '🚫 غیرفعال' : '✅ فعال', `adm:edlt:${l.id}`)],
      [btn('🗑 حذف', `adm:edld:${l.id}`)],
      backTo('adm:edl:1', '🔙 بازگشت')
    )
  );
}

export async function lessonToggleAdmin(ctx, id) {
  await db(ctx.env).run('UPDATE lessons SET is_active = CASE is_active WHEN 1 THEN 0 ELSE 1 END WHERE id = ?', id);
  await ctx.answer('وضعیت تغییر کرد');
  await lessonViewAdmin(ctx, id);
}

export async function lessonDeleteAdmin(ctx, id) {
  await db(ctx.env).run('DELETE FROM lessons WHERE id = ?', id);
  await logAdmin(ctx.env, ctx.userId, 'lesson_delete', `lesson:${id}`);
  await ctx.show(`${header('🗑 آموزش حذف شد')}`, kb(backTo('adm:edl:1', '🔙 بازگشت')));
}

export async function lessonAddPickCategory(ctx) {
  const d = db(ctx.env);
  const cats = await d.all('SELECT * FROM edu_categories ORDER BY sort_order, id');
  const rows = cats.map((c) => [btn(`${c.emoji || '📘'} ${c.title}`, `adm:edlac:${c.id}`)]);
  rows.push([btn('📘 بدون دسته (عمومی)', 'adm:edlac:0')]);
  rows.push(backTo('adm:ed', '🔙 بازگشت'));
  await ctx.show(`${header('➕ افزودن آموزش')}\n\nدسته‌بندی آموزش را انتخاب کنید:`, kb(...rows));
}

// ─────────────────────────────────────────────────────────────
// اپلیکیشن‌ها (مدیر)
// ─────────────────────────────────────────────────────────────
export async function appsMenuAdmin(ctx) {
  const d = db(ctx.env);
  const total = await d.first('SELECT COUNT(*) AS c FROM apps');
  const pub = await d.first('SELECT COUNT(*) AS c FROM apps WHERE is_active = 1');
  const dl = await d.first('SELECT COALESCE(SUM(downloads),0) AS s FROM apps');
  await ctx.show(
    `${header('📲 مدیریت اپلیکیشن‌ها')}\n\n📦 کل اپلیکیشن‌ها: <b>${num(total.c)}</b>\n✅ منتشرشده: <b>${num(pub.c)}</b>\n⬇️ کل دانلودها: <b>${num(dl.s)}</b>`,
    kb(
      [btn('📋 لیست اپلیکیشن‌ها', 'adm:apl'), btn('➕ افزودن اپلیکیشن', 'adm:apa')],
      [btn('📊 آمار دانلود', 'adm:aps')],
      backTo(ADMIN_HOME, '🔙 بازگشت به پنل')
    )
  );
}

export async function appListAdmin(ctx, page = 1) {
  const d = db(ctx.env);
  const total = await d.first('SELECT COUNT(*) AS c FROM apps');
  const pages = Math.max(1, Math.ceil(total.c / PER));
  const p = Math.min(Math.max(1, page), pages);
  const rows = await d.all('SELECT * FROM apps ORDER BY id DESC LIMIT ? OFFSET ?', PER, (p - 1) * PER);
  const rowsKb = rows.map((a) => [btn(`${a.is_active ? '✅' : '🚫'} ${cut(a.name, 22)} | v${esc(a.version || '—')}`, `adm:apv:${a.id}`)]);
  const nav = [];
  if (p > 1) nav.push(btn('◀️', `adm:apl:${p - 1}`));
  if (p < pages) nav.push(btn('▶️', `adm:apl:${p + 1}`));
  if (nav.length) rowsKb.push(nav);
  rowsKb.push(backTo('adm:ap', '🔙 بازگشت'));
  await ctx.show(
    `${header('📋 اپلیکیشن‌ها')}\n\n${rows.length ? '👆 برای مدیریت انتخاب کنید:' : '📭 اپلیکیشنی ثبت نشده.'}\n${SEP}\n📊 ${num(total.c)} | صفحه ${num(p)}/${num(pages)}`,
    kb(...rowsKb)
  );
}

export async function appViewAdmin(ctx, id) {
  const d = db(ctx.env);
  const a = await d.first('SELECT * FROM apps WHERE id = ?', id);
  if (!a) {
    await ctx.answer('اپلیکیشن یافت نشد');
    return;
  }
  const text =
    `${header('📱 مدیریت اپلیکیشن')}\n\n` +
    `🆔 <code>${a.id}</code>\n` +
    `📲 نام: <b>${esc(a.name)}</b>\n` +
    `🔢 نسخه: ${esc(a.version || '—')}\n` +
    `💾 حجم: ${esc(a.size_label || '—')}\n` +
    `⬇️ دانلودها: ${num(a.downloads)}\n` +
    `🖼 کاور: ${a.cover_file_id ? '✅' : '❌'} | 📎 فایل APK: ${a.apk_file_id ? '✅' : '❌'}\n` +
    `📌 وضعیت: ${a.is_active ? '✅ منتشرشده' : '🚫 مخفی'}\n` +
    `📅 بروزرسانی: ${faDate(a.updated_at || a.created_at)}\n\n` +
    `📄 ${esc(cut(a.description || '—', 400))}`;
  await ctx.show(
    text,
    kb(
      [btn('🏷 نام', `adm:apf:${a.id}:name`), btn('📄 توضیحات', `adm:apf:${a.id}:description`)],
      [btn('🔢 نسخه', `adm:apf:${a.id}:version`), btn('💾 حجم', `adm:apf:${a.id}:size`)],
      [btn('🖼 تغییر کاور', `adm:apf:${a.id}:cover`), btn('📎 آپلود نسخه جدید APK', `adm:apk:${a.id}`)],
      [btn(a.is_active ? '🚫 مخفی کردن' : '✅ انتشار', `adm:apt:${a.id}`)],
      [btn('🗑 حذف اپلیکیشن', `adm:apd:${a.id}`)],
      backTo('adm:apl', '🔙 بازگشت به لیست')
    )
  );
}

export async function appToggleAdmin(ctx, id) {
  await db(ctx.env).run('UPDATE apps SET is_active = CASE is_active WHEN 1 THEN 0 ELSE 1 END, updated_at = ? WHERE id = ?', nowIso(), id);
  await ctx.answer('وضعیت انتشار تغییر کرد');
  await appViewAdmin(ctx, id);
}

export async function appDeleteAdmin(ctx, id, confirmed = false) {
  const d = db(ctx.env);
  if (!confirmed) {
    await ctx.show(
      `${header('🗑 حذف اپلیکیشن')}\n\n⚠️ آیا از حذف اپلیکیشن <code>#${id}</code> مطمئن هستید؟\n(فایل روی تلگرام باقی می‌ماند اما از ربات حذف می‌شود)`,
      kb([btn('✅ بله، حذف کن', `adm:apdc:${id}`)], backTo(`adm:apv:${id}`, '❌ انصراف'))
    );
    return;
  }
  await d.run('DELETE FROM apps WHERE id = ?', id);
  await logAdmin(ctx.env, ctx.userId, 'app_delete', `app:${id}`);
  await ctx.show(`${header('🗑 اپلیکیشن حذف شد')}`, kb(backTo('adm:apl', '🔙 بازگشت')));
}

export async function appStats(ctx) {
  const d = db(ctx.env);
  const rows = await d.all('SELECT name, version, downloads, is_active FROM apps ORDER BY downloads DESC LIMIT 20');
  const lines = rows.map((a, i) => `${i + 1}. ${esc(a.name)} (v${esc(a.version || '—')}) — ⬇️ ${num(a.downloads)} ${a.is_active ? '' : '🚫'}`);
  const total = await d.first('SELECT COALESCE(SUM(downloads),0) AS s FROM apps');
  await ctx.show(
    `${header('📊 آمار دانلود اپلیکیشن‌ها')}\n\n${rows.length ? lines.join('\n') : '📭 اپلیکیشنی ثبت نشده.'}\n${SEP}\n⬇️ مجموع دانلودها: <b>${num(total.s)}</b>`,
    kb(backTo('adm:ap', '🔙 بازگشت'))
  );
}

// ─────────────────────────────────────────────────────────────
// کد تخفیف
// ─────────────────────────────────────────────────────────────
export async function couponMenu(ctx, page = 1) {
  const d = db(ctx.env);
  const total = await d.first('SELECT COUNT(*) AS c FROM coupons');
  const pages = Math.max(1, Math.ceil(total.c / PER));
  const p = Math.min(Math.max(1, page), pages);
  const rows = await d.all('SELECT * FROM coupons ORDER BY id DESC LIMIT ? OFFSET ?', PER, (p - 1) * PER);
  const lines = rows.map(
    (c) =>
      `${c.is_active ? '✅' : '🚫'} <code>${esc(c.code)}</code> — ${num(c.percent)}٪\n   استفاده: ${num(c.used_count)}${c.max_uses > 0 ? '/' + num(c.max_uses) : ' (نامحدود)'}`,
  );
  const rowsKb = rows.map((c) => [btn(`${c.is_active ? '✅' : '🚫'} ${esc(c.code)} | ${num(c.percent)}٪`, `adm:cpv:${c.id}`)]);
  const nav = [];
  if (p > 1) nav.push(btn('◀️', `adm:cp:${p - 1}`));
  if (p < pages) nav.push(btn('▶️', `adm:cp:${p + 1}`));
  if (nav.length) rowsKb.push(nav);
  rowsKb.push([btn('➕ ساخت کد تخفیف', 'adm:cpa')]);
  rowsKb.push(backTo(ADMIN_HOME, '🔙 بازگشت'));
  await ctx.show(
    `${header('🎟 کدهای تخفیف')}\n\n${rows.length ? lines.join('\n\n') : '📭 کدی ثبت نشده است.'}`,
    kb(...rowsKb)
  );
}

export async function couponView(ctx, id) {
  const d = db(ctx.env);
  const c = await d.first('SELECT * FROM coupons WHERE id = ?', id);
  if (!c) {
    await ctx.answer('کد یافت نشد');
    return;
  }
  await ctx.show(
    `${header('🎟 مدیریت کد تخفیف')}\n\nکد: <code>${esc(c.code)}</code>\nدرصد: <b>${num(c.percent)}٪</b>\nاستفاده‌شده: ${num(c.used_count)}${c.max_uses > 0 ? '/' + num(c.max_uses) : ' (نامحدود)'}\nوضعیت: ${c.is_active ? '✅ فعال' : '🚫 غیرفعال'}`,
    kb(
      [btn(c.is_active ? '🚫 غیرفعال' : '✅ فعال', `adm:cpt:${c.id}`)],
      [btn('🗑 حذف', `adm:cpd:${c.id}`)],
      backTo('adm:cp', '🔙 بازگشت')
    )
  );
}

export async function couponToggle(ctx, id) {
  await db(ctx.env).run('UPDATE coupons SET is_active = CASE is_active WHEN 1 THEN 0 ELSE 1 END WHERE id = ?', id);
  await ctx.answer('وضعیت تغییر کرد');
  await couponView(ctx, id);
}

export async function couponDelete(ctx, id) {
  await db(ctx.env).run('DELETE FROM coupons WHERE id = ?', id);
  await logAdmin(ctx.env, ctx.userId, 'coupon_delete', `coupon:${id}`);
  await ctx.show(`${header('🗑 کد تخفیف حذف شد')}`, kb(backTo('adm:cp', '🔙 بازگشت')));
}

// ─────────────────────────────────────────────────────────────
// تنظیمات
// ─────────────────────────────────────────────────────────────
export async function settingsMenu(ctx) {
  const s = await getSettings(ctx.env);
  const on = (v) => (v === '0' ? '🚫' : '✅');
  const text =
    `${header('⚙️ تنظیمات فروشگاه')}\n\n` +
    `🏪 نام فروشگاه: <b>${esc(s.store_name)}</b>\n` +
    `💳 شماره کارت: <code>${esc(s.card_number)}</code>\n` +
    `👤 صاحب کارت: ${esc(s.card_owner)}\n` +
    `🆔 پشتیبانی: ${esc(s.support_id)}\n` +
    `🎯 پورسانت: ${num(s.ref_percent)}٪ | 💵 حداقل شارژ: ${money(s.min_charge)}\n` +
    `${SEP}\n` +
    `🤖 ربات: ${on(s.bot_enabled)} | 🛒 فروشگاه: ${on(s.shop_enabled)}\n` +
    `🎓 آموزش: ${on(s.edu_enabled)} | 📲 اپلیکیشن: ${on(s.apps_enabled)}\n` +
    `👥 زیرمجموعه: ${on(s.ref_enabled)} | 📢 عضویت اجباری: ${on(s.force_join)}`;
  await ctx.show(
    text,
    kb(
      [btn('🏪 نام فروشگاه', 'adm:s:store_name'), btn('📝 توضیحات', 'adm:s:store_desc')],
      [btn('👋 پیام خوش‌آمدگویی', 'adm:s:welcome_text')],
      [btn('💳 شماره کارت', 'adm:s:card_number'), btn('👤 صاحب کارت', 'adm:s:card_owner')],
      [btn('💬 متن راهنمای پرداخت', 'adm:s:payment_note')],
      [btn('🆔 آیدی پشتیبانی', 'adm:s:support_id')],
      [btn('🎯 درصد پورسانت', 'adm:s:ref_percent'), btn('💵 حداقل شارژ', 'adm:s:min_charge')],
      [btn(`🤖 ربات ${on(s.bot_enabled)}`, 'adm:stg:bot_enabled'), btn(`🛒 فروشگاه ${on(s.shop_enabled)}`, 'adm:stg:shop_enabled')],
      [btn(`🎓 آموزش ${on(s.edu_enabled)}`, 'adm:stg:edu_enabled'), btn(`📲 اپلیکیشن ${on(s.apps_enabled)}`, 'adm:stg:apps_enabled')],
      [btn(`👥 زیرمجموعه ${on(s.ref_enabled)}`, 'adm:stg:ref_enabled'), btn(`📢 عضویت اجباری ${on(s.force_join)}`, 'adm:stg:force_join')],
      backTo(ADMIN_HOME, '🔙 بازگشت به پنل')
    )
  );
}

export async function settingToggle(ctx, key) {
  const cur = await getSetting(ctx.env, key, '1');
  await setSetting(ctx.env, key, cur === '0' ? '1' : '0');
  await logAdmin(ctx.env, ctx.userId, 'setting_toggle', `${key}=${cur === '0' ? '1' : '0'}`);
  await ctx.answer('تنظیمات ذخیره شد ✅');
  await settingsMenu(ctx);
}

// ─────────────────────────────────────────────────────────────
// کانال‌های عضویت اجباری
// ─────────────────────────────────────────────────────────────
export async function channelMenu(ctx) {
  const d = db(ctx.env);
  const rows = await d.all('SELECT * FROM channels ORDER BY id DESC');
  const rowsKb = rows.map((c) => [btn(`🗑 ${cut(c.title || c.chat_id, 30)}`, `adm:chd:${c.id}`)]);
  rowsKb.push([btn('➕ افزودن کانال', 'adm:chn')]);
  rowsKb.push(backTo('adm:st', '🔙 بازگشت به تنظیمات'));
  await ctx.show(
    `${header('📡 کانال‌های عضویت اجباری')}\n\n${
      rows.length ? rows.map((c, i) => `${i + 1}. ${esc(c.title || c.chat_id)}\n   <code>${esc(c.chat_id)}</code>`).join('\n') : '📭 کانالی ثبت نشده است.'
    }\n\n⚠️ برای کارکرد صحیح، ربات باید <b>ادمین</b> کانال باشد.\n${SEP}\n💡 برای فعال‌سازی بررسی، گزینه «عضویت اجباری» را در تنظیمات روشن کنید.`,
    kb(...rowsKb)
  );
}

export async function channelDelete(ctx, id) {
  await db(ctx.env).run('DELETE FROM channels WHERE id = ?', id);
  await ctx.answer('کانال حذف شد');
  await channelMenu(ctx);
}

// ─────────────────────────────────────────────────────────────
// آمار
// ─────────────────────────────────────────────────────────────
export async function statsView(ctx) {
  const d = db(ctx.env);
  const users = await d.first('SELECT COUNT(*) AS c FROM users');
  const blocked = await d.first('SELECT COUNT(*) AS c FROM users WHERE is_blocked = 1');
  const newUsers = await d.first('SELECT COUNT(*) AS c FROM users WHERE joined_at >= ?', tehranStartOfDayIso());
  const orders = await d.first('SELECT COUNT(*) AS c FROM orders');
  const delivered = await d.first("SELECT COUNT(*) AS c FROM orders WHERE status = 'delivered'");
  const todaySales = await d.first(
    "SELECT COALESCE(SUM(total),0) AS s, COUNT(*) AS c FROM orders WHERE status IN ('paid','delivered') AND paid_at >= ?",
    tehranStartOfDayIso()
  );
  const monthSales = await d.first(
    "SELECT COALESCE(SUM(total),0) AS s, COUNT(*) AS c FROM orders WHERE status IN ('paid','delivered') AND paid_at >= ?",
    tehranStartOfMonthIso()
  );
  const totalSales = await d.first("SELECT COALESCE(SUM(total),0) AS s FROM orders WHERE status IN ('paid','delivered')");
  const pendingReview = await d.first("SELECT COUNT(*) AS c FROM orders WHERE status = 'awaiting_review'");
  const wallets = await d.first('SELECT COALESCE(SUM(balance),0) AS s FROM users');
  const commission = await d.first("SELECT COALESCE(SUM(amount),0) AS s FROM transactions WHERE type = 'commission' AND status = 'done'");
  const downloads = await d.first('SELECT COALESCE(SUM(downloads),0) AS s FROM apps');
  const topProducts = await d.all(
    "SELECT product_title, COUNT(*) AS c, COALESCE(SUM(total),0) AS s FROM orders WHERE status IN ('paid','delivered') GROUP BY product_title ORDER BY c DESC LIMIT 5"
  );
  const text =
    `${header('📊 آمار و گزارش')}\n\n` +
    `👥 کاربران: <b>${num(users.c)}</b> (امروز: ${num(newUsers.c)} | مسدود: ${num(blocked.c)})\n` +
    `🧾 سفارش‌ها: <b>${num(orders.c)}</b> (تحویل‌شده: ${num(delivered.c)} | در انتظار تایید: ${num(pendingReview.c)})\n` +
    `${SEP}\n` +
    `💰 فروش امروز: <b>${money(todaySales.s)}</b> (${num(todaySales.c)} سفارش)\n` +
    `📅 فروش این ماه: <b>${money(monthSales.s)}</b> (${num(monthSales.c)} سفارش)\n` +
    `🏦 درآمد کل: <b>${money(totalSales.s)}</b>\n` +
    `👛 مجموع موجودی کیف پول‌ها: ${money(wallets.s)}\n` +
    `🎁 پورسانت پرداختی: ${money(commission.s)}\n` +
    `⬇️ دانلود اپلیکیشن‌ها: ${num(downloads.s)}\n` +
    (topProducts.length
      ? `\n${SEP}\n🏆 پرفروش‌ترین‌ها:\n` +
        topProducts.map((t, i) => `${i + 1}. ${esc(cut(t.product_title, 24))} — ${num(t.c)} فروش (${money(t.s)})`).join('\n')
      : '');
  await ctx.show(text, kb([btn('🔄 بروزرسانی', 'adm:stats')], backTo(ADMIN_HOME, '🔙 بازگشت به پنل')));
}

// ─────────────────────────────────────────────────────────────
// لاگ فعالیت مدیران
// ─────────────────────────────────────────────────────────────
export async function logsView(ctx, page = 1) {
  const d = db(ctx.env);
  const total = await d.first('SELECT COUNT(*) AS c FROM admin_logs');
  const pages = Math.max(1, Math.ceil(total.c / 12));
  const p = Math.min(Math.max(1, page), pages);
  const rows = await d.all('SELECT * FROM admin_logs ORDER BY id DESC LIMIT 12 OFFSET ?', (p - 1) * 12);
  const lines = rows.map((r) => `• <b>${esc(r.action)}</b> — ${esc(cut(r.details || '', 60))}\n   🆔 ${r.admin_id} | ${faDate(r.created_at)}`);
  const nav = [];
  if (p > 1) nav.push(btn('◀️', `adm:log:${p - 1}`));
  if (p < pages) nav.push(btn('▶️', `adm:log:${p + 1}`));
  const rowsKb = [];
  if (nav.length) rowsKb.push(nav);
  rowsKb.push(backTo(ADMIN_HOME, '🔙 بازگشت'));
  await ctx.show(
    `${header('🗂 لاگ فعالیت‌ها')}\n\n${rows.length ? lines.join('\n\n') : '📭 لاگی ثبت نشده.'}\n${SEP}\n📊 ${num(total.c)} رکورد | صفحه ${num(p)}/${num(pages)}`,
    kb(...rowsKb)
  );
}

// ─────────────────────────────────────────────────────────────
// پشتیبان‌گیری
// ─────────────────────────────────────────────────────────────
const BACKUP_TABLES = [
  'users',
  'categories',
  'products',
  'orders',
  'service_flows',
  'vpn_plans',
  'vpn_pricing',
  'vpn_servers',
  'virtual_number_products',
  'telegram_products',
  'telegram_prices',
  'telegram_gifts',
  'order_service_selections',
  'order_delivery_items',
  'transactions',
  'edu_categories',
  'lessons',
  'apps',
  'coupons',
  'channels',
  'settings',
  'admin_logs',
];

export async function backup(ctx) {
  const env = ctx.env;
  const d = db(env);
  await ctx.answer('در حال ساخت پشتیبان...');
  const payload = { brand: 'AT STORE', generated_at: nowIso(), version: 1, tables: {} };
  for (const t of BACKUP_TABLES) {
    try {
      payload.tables[t] = await d.all(`SELECT * FROM ${t}`);
    } catch (e) {
      payload.tables[t] = [];
    }
  }
  const json = JSON.stringify(payload, null, 2);
  const bytes = new TextEncoder().encode(json);
  const sizeKb = Math.round(bytes.length / 1024);
  const stamp = new Date().toISOString().slice(0, 10);
  const res = await ctx.tg.uploadDocument(ctx.chatId, bytes, `at-store-backup-${stamp}.json`, {
    caption: `💾 <b>پشتیبان AT STORE</b>\n📅 ${faDate(nowIso())}\n📦 حجم: ${humanSize(bytes.length)}`,
  });
  if (!res || !res.ok) {
    await ctx.reply('❌ ارسال فایل پشتیبان ناموفق بود. دوباره تلاش کنید.');
    return;
  }
  await logAdmin(env, ctx.userId, 'backup', `${sizeKb}KB`);
  await ctx.reply(
    `${header('💾 پشتیبان‌گیری انجام شد')}\n\n📦 حجم فایل: ${humanSize(bytes.length)}\n\n⚠️ فایل بالا را در جای امن ذخیره کنید.`,
    kb(backTo(ADMIN_HOME, '🔙 بازگشت به پنل'))
  );
}

// ─────────────────────────────────────────────────────────────
// پیام همگانی
// ─────────────────────────────────────────────────────────────
export async function broadcastMenu(ctx) {
  await ctx.show(
    `${header('📢 پیام همگانی')}\n\nنوع پیام ارسالی به همه کاربران را انتخاب کنید:\n\n⚠️ پیام برای همه کاربران (به جز مسدودها) ارسال می‌شود.`,
    kb(
      [btn('✉️ متن', 'adm:bct:text'), btn('🖼 عکس', 'adm:bct:photo')],
      [btn('🎬 ویدیو', 'adm:bct:video'), btn('📎 فایل', 'adm:bct:document')],
      backTo(ADMIN_HOME, '🔙 بازگشت به پنل')
    )
  );
}

export async function broadcastStart(ctx, type) {
  const prompts = {
    text: 'متن پیام همگانی را ارسال کنید:',
    photo: 'عکس را همراه با کپشن (اختیاری) ارسال کنید:',
    video: 'ویدیو را همراه با کپشن (اختیاری) ارسال کنید:',
    document: 'فایل را همراه با کپشن (اختیاری) ارسال کنید:',
  };
  await startWizard(ctx, 'broadcast', { type }, {}, { prompt: prompts[type] || prompts.text, title: '📢 پیام همگانی' });
}

export async function broadcastConfirm(ctx) {
  const env = ctx.env;
  const session = await getSession(env, ctx.chatId);
  const b = session.data && session.data.broadcast;
  if (!b) {
    await ctx.answer('اطلاعات پیام یافت نشد. دوباره تلاش کنید.');
    await broadcastMenu(ctx);
    return;
  }
  const d = db(env);
  const users = await d.all('SELECT id FROM users WHERE is_blocked = 0');
  await ctx.answer('ارسال آغاز شد...');
  await ctx.reply(`🚀 ارسال پیام همگانی برای ${num(users.length)} کاربر آغاز شد. نتیجه پس از پایان اعلام می‌شود.`);
  await logAdmin(env, ctx.userId, 'broadcast', `users:${users.length} type:${b.kind}`);

  const send = async (uid) => {
    if (b.kind === 'text') return await ctx.tg.sendMessage(uid, b.text);
    if (b.kind === 'photo') return await ctx.tg.sendPhoto(uid, b.file_id, b.caption ? { caption: b.caption } : {});
    if (b.kind === 'video') return await ctx.tg.sendVideo(uid, b.file_id, b.caption ? { caption: b.caption } : {});
    return await ctx.tg.sendDocument(uid, b.file_id, b.caption ? { caption: b.caption } : {});
  };

  const runner = async () => {
    let ok = 0;
    let fail = 0;
    const chunk = 10;
    for (let i = 0; i < users.length; i += chunk) {
      const part = users.slice(i, i + chunk);
      const results = await Promise.all(part.map((u) => send(u.id).catch(() => ({ ok: false }))));
      for (const r of results) (r && r.ok ? ok++ : fail++);
      if (i + chunk < users.length) await new Promise((r) => setTimeout(r, 350));
    }
    await ctx.tg.sendMessage(
      ctx.chatId,
      `${header('📢 ارسال همگانی پایان یافت')}\n\n✅ موفق: ${num(ok)}\n❌ ناموفق: ${num(fail)}\n👥 کل: ${num(users.length)}`
    );
  };

  if (ctx.execCtx && typeof ctx.execCtx.waitUntil === 'function') {
    ctx.execCtx.waitUntil(runner());
  } else {
    await runner();
  }
}

// ─────────────────────────────────────────────────────────────
// فرم‌ها (Wizard)
// ─────────────────────────────────────────────────────────────
function fieldPrompt(label, hint = '') {
  return `${label}${hint ? `\n\n<i>${hint}</i>` : ''}`;
}

/** اعمال مقدار ذخیره‌شده روی دیتابیس بر اساس توصیفگر extra */
async function applyValue(ctx, extra, value) {
  const env = ctx.env;
  const d = db(env);
  const kind = extra.kind;

  if (kind === 'product') {
    const map = {
      title: ['title', value],
      description: ['description', value],
      price: ['price', value],
      photo: ['photo_file_id', value],
      delivery: ['delivery_text', value],
      file: null,
    };
    if (extra.field === 'file') {
      await d.run(
        'UPDATE products SET file_file_id = ?, file_type = ? WHERE id = ?',
        value ? value.file_id : null,
        value ? value.file_type : null,
        extra.id
      );
    } else {
      const m = map[extra.field];
      if (!m) throw new Error('فیلد نامعتبر');
      let starsPrice = false;
      if (extra.field === 'price') {
        const product = await d.first('SELECT * FROM products WHERE id = ?', extra.id);
        const telegramKind = product && (await getProductServiceType(env, product)) === 'telegram' ? await getTelegramKind(env, product) : null;
        if (telegramKind === 'stars') {
          if (!(await syncTelegramBasePrice(env, product, value))) return ctx.reply('⚠️ قیمت هر استارز باید عددی بزرگ‌تر از صفر و با حداکثر دو رقم اعشار باشد.');
          starsPrice = true;
        } else if (telegramKind) {
          if (!Number.isSafeInteger(Number(value)) || Number(value) <= 0) return ctx.reply('⚠️ قیمت خدمات تلگرام باید عدد صحیح بزرگ‌تر از صفر باشد.');
          await syncTelegramBasePrice(env, product, Number(value));
        }
      }
      if (!starsPrice) await d.run(`UPDATE products SET ${m[0]} = ? WHERE id = ?`, m[1], extra.id);
    }
    await logAdmin(env, ctx.userId, 'product_edit', `product:${extra.id} field:${extra.field}`);
    await ctx.reply('✅ محصول بروزرسانی شد.');
    await productViewAdmin(ctx, extra.id, true);
    return;
  }

  if (kind === 'category') {
    const col = extra.field === 'emoji' ? 'emoji' : 'title';
    await d.run(`UPDATE categories SET ${col} = ? WHERE id = ?`, value, extra.id);
    await ctx.reply('✅ دسته‌بندی بروزرسانی شد.');
    await categoryView(ctx, extra.id);
    return;
  }

  if (kind === 'edu_cat') {
    const col = extra.field === 'emoji' ? 'emoji' : 'title';
    await d.run(`UPDATE edu_categories SET ${col} = ? WHERE id = ?`, value, extra.id);
    await ctx.reply('✅ دسته آموزش بروزرسانی شد.');
    await eduCatView(ctx, extra.id);
    return;
  }

  if (kind === 'app') {
    const cols = { name: 'name', description: 'description', version: 'version', size: 'size_label', cover: 'cover_file_id' };
    const col = cols[extra.field];
    if (!col) throw new Error('فیلد نامعتبر');
    await d.run(`UPDATE apps SET ${col} = ?, updated_at = ? WHERE id = ?`, value, nowIso(), extra.id);
    await logAdmin(env, ctx.userId, 'app_edit', `app:${extra.id} field:${extra.field}`);
    await ctx.reply('✅ اپلیکیشن بروزرسانی شد.');
    await appViewAdmin(ctx, extra.id);
    return;
  }

  if (kind === 'lesson') {
    const cols = { title: 'title', description: 'description', content: 'content_text' };
    const col = cols[extra.field];
    if (!col) throw new Error('فیلد نامعتبر');
    await d.run(`UPDATE lessons SET ${col} = ? WHERE id = ?`, value, extra.id);
    await ctx.reply('✅ آموزش بروزرسانی شد.');
    await lessonViewAdmin(ctx, extra.id);
    return;
  }

  if (kind === 'setting') {
    await setSetting(env, extra.key, value);
    await logAdmin(env, ctx.userId, 'setting_change', `${extra.key}=${String(value).slice(0, 60)}`);
    await ctx.reply('✅ تنظیمات ذخیره شد.');
    await settingsMenu(ctx);
    return;
  }

  throw new Error('نوع ذخیره‌سازی نامعتبر');
}

function registerValueWizards() {
  const simple = (name, type, extraTitle, optional = false) =>
    defineWizard(name, {
      title: extraTitle,
      steps: [{ key: 'value', type, optional: optional, skipValue: null }],
      onDone: async (ctx, data, extra) => {
        await applyValue(ctx, extra, data.value);
      },
    });
  simple('value_text', 'text', '✏️ ویرایش');
  simple('value_int', 'int', '💵 ویرایش مبلغ');
  simple('value_photo', 'photo', '🖼 ارسال تصویر');
  simple('value_file', 'file', '📎 ارسال فایل', true);
  simple('value_percent', 'percent', '🎯 درصد پورسانت');
}

async function editViaWizard(ctx, wizard, extra, prompt, title) {
  await startWizard(ctx, wizard, extra, {}, { prompt, title });
}

export const startFieldEdit = editViaWizard;

// فرم افزودن محصول
defineWizard('product_add', {
  title: '➕ افزودن محصول',
  steps: [
    { key: 'title', type: 'text', prompt: fieldPrompt('🏷 نام محصول را ارسال کنید:') },
    { key: 'description', type: 'text', prompt: fieldPrompt('📄 توضیحات محصول را ارسال کنید:') },
    { key: 'price', type: 'int', prompt: fieldPrompt('💰 قیمت محصول (تومان، فقط عدد):') },
    { key: 'photo', type: 'photo', optional: true, prompt: fieldPrompt('🖼 تصویر محصول را ارسال کنید:') },
    { key: 'file', type: 'file', optional: true, prompt: fieldPrompt('📎 فایل محصول (برای ارسال هنگام ثبت تحویل دستی) را ارسال کنید:') },
    { key: 'delivery_text', type: 'text', optional: true, prompt: fieldPrompt('🔑 متن تحویل (لایسنس/توضیح) را ارسال کنید:', 'مثال: کد فعال‌سازی محصول') },
  ],
  onDone: async (ctx, data, extra) => {
    const env = ctx.env;
    const d = db(env);
    const res = await d.run(
      `INSERT INTO products (category_id, title, description, price, photo_file_id, file_file_id, file_type, delivery_text, is_active, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, 1, ?)`,
      extra.categoryId || null,
      data.title,
      data.description || '',
      Number(data.price) || 0,
      data.photo || null,
      data.file ? data.file.file_id : null,
      data.file ? data.file.file_type : null,
      data.delivery_text || null,
      nowIso()
    );
    const id = lastIdOf(res);
    await logAdmin(env, ctx.userId, 'product_add', `product:${id} title:${data.title}`);
    await ctx.reply(`✅ محصول با شناسه <code>${id}</code> ثبت شد.`);
    await productViewAdmin(ctx, id);
    const product = await d.first('SELECT * FROM products WHERE id = ?', id);
    if (product && (await getProductServiceType(env, product)) === 'vpn') await vpnServerView(ctx, id);
  },
});

defineWizard('telegram_stars_price', {
  title: '💰 قیمت هر استارز',
  steps: [{ key: 'price', type: 'text', prompt: 'قیمت هر دانه استارز را به تومان ارسال کنید:', validate: (value) => parseStarsUnitPrice(value) === null ? 'قیمت باید عددی بزرگ‌تر از صفر و با حداکثر دو رقم اعشار باشد؛ مثال: 4,793.82.' : null }],
  onDone: async (ctx, data, extra) => {
    const product = await db(ctx.env).first('SELECT * FROM products WHERE id = ?', extra.productId);
    if (!product || (await getProductServiceType(ctx.env, product)) !== 'telegram' || (await getTelegramKind(ctx.env, product)) !== 'stars' || !(await syncTelegramBasePrice(ctx.env, product, data.price))) return ctx.reply('⚠️ قیمت یا خدمت نامعتبر است.');
    await logAdmin(ctx.env, ctx.userId, 'telegram_price', `product:${extra.productId} option:stars:unit price:${data.price}`);
    await ctx.reply('✅ قیمت هر استارز ذخیره شد.');
    if (extra.returnTo === 'product') return productViewAdmin(ctx, extra.productId);
    await telegramPricesMenu(ctx, extra.productId);
  },
});

defineWizard('telegram_price_edit', {
  title: '💰 قیمت خدمات تلگرام',
  steps: [{ key: 'price', type: 'positive_int', prompt: 'قیمت را به تومان ارسال کنید:' }],
  onDone: async (ctx, data, extra) => {
    const product = await db(ctx.env).first('SELECT * FROM products WHERE id = ?', extra.productId);
    if (!product || !(await saveTelegramPrice(ctx.env, product, extra.key, Number(data.price)))) return ctx.reply('⚠️ قیمت یا گزینه نامعتبر است.');
    await logAdmin(ctx.env, ctx.userId, 'telegram_price', `product:${extra.productId} option:${extra.key} price:${data.price}`);
    await ctx.reply('✅ قیمت ذخیره شد.');
    await telegramPricesMenu(ctx, extra.productId);
  },
});

for (const [name, type] of [['telegram_gift_text', 'text'], ['telegram_gift_number', 'positive_int']]) {
  defineWizard(name, {
    title: '🎁 ویرایش گیفت',
    steps: [{ key: 'value', type, prompt: 'مقدار جدید را ارسال کنید:' }],
    onDone: async (ctx, data, extra) => {
      if (!(await saveTelegramGiftField(ctx.env, extra.giftId, extra.field, data.value))) return ctx.reply('⚠️ مقدار نامعتبر است.');
      await logAdmin(ctx.env, ctx.userId, 'telegram_gift_edit', `gift:${extra.giftId} field:${extra.field}`);
      await ctx.reply('✅ گیفت ذخیره شد.');
      await telegramGiftView(ctx, extra.productId, extra.giftId);
    },
  });
}

defineWizard('telegram_gift_add', {
  title: '🎉 افزودن گیفت مناسبتی',
  steps: [
    { key: 'title', type: 'text', prompt: '🏷 نام گیفت مناسبتی را ارسال کنید:' },
    { key: 'stars', type: 'positive_int', prompt: '⭐ هزینه ستاره‌ای این گیفت را ارسال کنید:' },
    { key: 'price', type: 'positive_int', prompt: '💰 قیمت این گیفت را به تومان ارسال کنید:' },
    { key: 'icon', type: 'text', optional: true, prompt: '🎨 آیکون یا ایموجی گیفت را ارسال کنید؛ برای پیش‌فرض 🎁، /skip را بزنید.' },
  ],
  onDone: async (ctx, data, extra) => {
    const id = await addTelegramGift(ctx.env, data.title, Number(data.stars), Number(data.price), data.icon || '🎁');
    if (!id) return ctx.reply('⚠️ اطلاعات گیفت نامعتبر است.');
    await logAdmin(ctx.env, ctx.userId, 'telegram_gift_add', `gift:${id}`);
    await ctx.reply('✅ گیفت مناسبتی اضافه شد.');
    await telegramPricesMenu(ctx, extra.productId);
  },
});

defineWizard('vpn_server_add', {
  title: '🌐 افزودن سرور VPN',
  steps: [{ key: 'title', type: 'text', prompt: fieldPrompt('🇮🇷 نام فارسی سرور VPN را ارسال کنید:', 'پس از ساخت، قیمت و سایر تنظیمات در پنل اختصاصی سرور قابل ویرایش است.') }],
  onDone: async (ctx, data, extra) => {
    const id = await createVpnServer(ctx.env, data.title, extra.categoryId || null);
    if (!id) {
      await ctx.reply('⚠️ نام سرور نامعتبر است؛ حداکثر ۱۰۰ کاراکتر ارسال کنید.');
      return startWizard(ctx, 'vpn_server_add', extra);
    }
    await logAdmin(ctx.env, ctx.userId, 'vpn_server_add', `product:${id} title:${data.title}`);
    await ctx.reply(`✅ سرور VPN با شناسه <code>${id}</code> ساخته شد. برای فروش، قیمت هر گیگ را تنظیم و سرور را فعال کنید.`);
    await vpnServerView(ctx, id);
  },
});

function registerVpnServerFieldWizard(name, type, optional = false) {
  defineWizard(name, {
    title: '✏️ مدیریت سرور VPN',
    steps: [{ key: 'value', type, optional, skipValue: '', min: (data) => data.min, max: (data) => data.max, prompt: 'مقدار جدید را ارسال کنید:' }],
    onDone: async (ctx, data, extra) => {
      const ok = await saveVpnServerField(ctx.env, extra.productId, extra.field, data.value);
      if (!ok) {
        await ctx.reply('⚠️ مقدار نامعتبر است؛ محدوده‌ها و مبلغ را بررسی کنید.');
        return startVpnServerField(ctx, extra.productId, extra.field);
      }
      await logAdmin(ctx.env, ctx.userId, 'vpn_server_edit', `product:${extra.productId} field:${extra.field}`);
      await ctx.reply('✅ تنظیمات سرور VPN ذخیره شد.');
      await vpnServerView(ctx, extra.productId);
    },
  });
}
registerVpnServerFieldWizard('vpn_server_text', 'text');
registerVpnServerFieldWizard('vpn_server_optional', 'text', true);
registerVpnServerFieldWizard('vpn_server_positive', 'positive_int');
registerVpnServerFieldWizard('vpn_server_nonnegative', 'int');

defineWizard('vpn_pricing_edit', {
  title: '⚙️ قیمت‌گذاری خودکار VPN',
  steps: [
    { key: 'min_volume_gb', type: 'positive_int', prompt: fieldPrompt('📶 حداقل حجم خرید را به گیگابایت بفرستید:', 'مثال: ۱۰') },
    { key: 'max_volume_gb', type: 'positive_int', min: (data) => data.min_volume_gb, prompt: fieldPrompt('📶 حداکثر حجم خرید را به گیگابایت بفرستید:', 'این مقدار باید مساوی یا بیشتر از حداقل حجم باشد.') },
    { key: 'min_duration_days', type: 'positive_int', prompt: fieldPrompt('⏳ حداقل مدت خرید را به روز بفرستید:', 'مثال: ۳۰') },
    { key: 'max_duration_days', type: 'positive_int', min: (data) => data.min_duration_days, prompt: fieldPrompt('⏳ حداکثر مدت خرید را به روز بفرستید:', 'این مقدار باید مساوی یا بیشتر از حداقل مدت باشد.') },
    { key: 'price_per_gb', type: 'positive_int', prompt: fieldPrompt('💰 قیمت هر گیگابایت را به تومان بفرستید:', 'قیمت نهایی = حجم انتخابی × قیمت هر گیگابایت') },
  ],
  onDone: async (ctx, data, extra) => {
    const pid = Number(extra.productId) || 0;
    const p = await db(ctx.env).first('SELECT * FROM products WHERE id = ?', pid);
    if (!p || (await getProductServiceType(ctx.env, p)) !== 'vpn') return ctx.reply('⚠️ این محصول VPN نیست.');
    const ok = await saveVpnPricing(ctx.env, pid, data);
    if (!ok) return ctx.reply('⚠️ محدوده یا قیمت نامعتبر است. حداقل باید از حداکثر بیشتر نباشد و قیمت هر گیگ مثبت باشد.');
    await logAdmin(ctx.env, ctx.userId, 'vpn_pricing_save', `product:${pid} volume:${data.min_volume_gb}-${data.max_volume_gb} days:${data.min_duration_days}-${data.max_duration_days} rate:${data.price_per_gb}`);
    await ctx.reply('✅ محدوده و قیمت هر گیگ VPN ذخیره شد.');
    await vpnPricingMenu(ctx, pid);
  },
});

defineWizard('vpn_plan_add', {
  title: '🌐 افزودن / ویرایش پلن VPN',
  steps: [
    { key: 'volume_gb', type: 'int', min: 0, prompt: fieldPrompt('📶 حجم پلن را به گیگابایت بفرستید:', 'برای نامحدود عدد ۰ را بفرستید.') },
    { key: 'duration_days', type: 'positive_int', prompt: fieldPrompt('⏳ مدت پلن را به روز بفرستید:', 'مثال: ۳۰، ۶۰ یا ۹۰') },
    { key: 'price', type: 'int', min: 0, prompt: fieldPrompt('💰 قیمت پلن را به تومان بفرستید:') },
  ],
  onDone: async (ctx, data, extra) => {
    const pid = Number(extra.productId) || 0;
    const p = await db(ctx.env).first('SELECT * FROM products WHERE id = ?', pid);
    if (!p || (await getProductServiceType(ctx.env, p)) !== 'vpn') return ctx.reply('⚠️ این محصول VPN نیست.');
    const ok = await saveVpnPlan(ctx.env, pid, Number(data.volume_gb), Number(data.duration_days), Number(data.price));
    if (!ok) return ctx.reply('⚠️ اطلاعات پلن نامعتبر است.');
    await logAdmin(ctx.env, ctx.userId, 'vpn_plan_save', `product:${pid} volume:${data.volume_gb} days:${data.duration_days} price:${data.price}`);
    await ctx.reply('✅ پلن VPN ذخیره شد.');
    await vpnPlansMenu(ctx, pid);
  },
});

defineWizard('category_add', {
  title: '➕ دسته‌بندی جدید',
  steps: [
    { key: 'title', type: 'text', prompt: fieldPrompt('🏷 نام دسته‌بندی را ارسال کنید:') },
    { key: 'emoji', type: 'text', optional: true, prompt: fieldPrompt('😀 یک ایموجی برای دسته انتخاب کنید:', 'مثال: 📦') },
  ],
  onDone: async (ctx, data, extra) => {
    const env = ctx.env;
    const d = db(env);
    const res = await d.run(
      'INSERT INTO categories (title, emoji, sort_order, is_active, created_at) VALUES (?, ?, 0, 1, ?)',
      data.title,
      data.emoji || '📦',
      nowIso()
    );
    const id = lastIdOf(res);
    await logAdmin(env, ctx.userId, 'category_add', `category:${id} ${data.title}`);
    await ctx.reply('✅ دسته‌بندی ساخته شد.');
    await categoryView(ctx, id);
  },
});

defineWizard('edu_cat_add', {
  title: '➕ دسته آموزش جدید',
  steps: [
    { key: 'title', type: 'text', prompt: fieldPrompt('🏷 نام دسته آموزش:') },
    { key: 'emoji', type: 'text', optional: true, prompt: fieldPrompt('😀 ایموجی دسته:') },
  ],
  onDone: async (ctx, data, extra) => {
    const res = await db(ctx.env).run(
      'INSERT INTO edu_categories (title, emoji, sort_order, is_active, created_at) VALUES (?, ?, 0, 1, ?)',
      data.title,
      data.emoji || '📘',
      nowIso()
    );
    await ctx.reply('✅ دسته آموزش ساخته شد.');
    await eduCatView(ctx, lastIdOf(res));
  },
});

defineWizard('lesson_add', {
  title: '➕ افزودن آموزش',
  steps: [
    { key: 'title', type: 'text', prompt: fieldPrompt('🏷 عنوان آموزش:') },
    { key: 'description', type: 'text', optional: true, prompt: fieldPrompt('📄 توضیح کوتاه آموزش:') },
    {
      key: 'content',
      type: 'any',
      prompt: fieldPrompt('📥 محتوای آموزش را ارسال کنید:', 'متن، عکس، ویدیو یا فایل'),
    },
  ],
  onDone: async (ctx, data, extra) => {
    const c = data.content || {};
    const kind = c.kind === 'text' ? 'text' : c.kind;
    const res = await db(ctx.env).run(
      `INSERT INTO lessons (category_id, title, description, content_type, content_text, file_id, is_active, created_at)
       VALUES (?, ?, ?, ?, ?, ?, 1, ?)`,
      extra.categoryId || null,
      data.title,
      data.description || '',
      kind,
      kind === 'text' ? c.text : null,
      kind === 'text' ? null : c.file_id,
      nowIso()
    );
    const id = lastIdOf(res);
    await logAdmin(ctx.env, ctx.userId, 'lesson_add', `lesson:${id}`);
    await ctx.reply('✅ آموزش ثبت شد.');
    await lessonViewAdmin(ctx, id);
  },
});

defineWizard('app_add', {
  title: '➕ افزودن اپلیکیشن',
  steps: [
    { key: 'name', type: 'text', prompt: fieldPrompt('📲 نام اپلیکیشن:') },
    { key: 'description', type: 'text', prompt: fieldPrompt('📄 توضیحات اپلیکیشن:') },
    { key: 'version', type: 'text', prompt: fieldPrompt('🔢 شماره نسخه:', 'مثال: 1.0.0') },
    { key: 'cover', type: 'photo', optional: true, prompt: fieldPrompt('🖼 تصویر کاور اپلیکیشن را ارسال کنید:') },
    { key: 'apk', type: 'file', prompt: fieldPrompt('📎 فایل APK را ارسال کنید:', 'فایل روی سرور تلگرام ذخیره می‌شود و همیشه قابل ارسال است') },
  ],
  onDone: async (ctx, data, extra) => {
    const env = ctx.env;
    const apk = data.apk || {};
    const sizeLabel = apk.file_size ? humanSize(apk.file_size) : '—';
    const res = await db(env).run(
      `INSERT INTO apps (name, description, version, size_label, cover_file_id, apk_file_id, file_name, downloads, is_active, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, 0, 1, ?, ?)`,
      data.name,
      data.description || '',
      data.version || '1.0.0',
      sizeLabel,
      data.cover || null,
      apk.file_id || null,
      apk.file_name || null,
      nowIso(),
      nowIso()
    );
    const id = lastIdOf(res);
    await logAdmin(env, ctx.userId, 'app_add', `app:${id} ${data.name}`);
    await ctx.reply('✅ اپلیکیشن ثبت و منتشر شد.');
    await appViewAdmin(ctx, id);
  },
});

defineWizard('app_apk', {
  title: '📎 آپلود نسخه جدید APK',
  steps: [
    { key: 'apk', type: 'file', prompt: fieldPrompt('📎 فایل APK جدید را ارسال کنید:') },
    { key: 'version', type: 'text', optional: true, prompt: fieldPrompt('🔢 شماره نسخه جدید:', 'خالی بگذارید تا تغییر نکند') },
  ],
  onDone: async (ctx, data, extra) => {
    const env = ctx.env;
    const d = db(env);
    const apk = data.apk || {};
    await d.run(
      'UPDATE apps SET apk_file_id = ?, file_name = ?, size_label = ?, updated_at = ? WHERE id = ?',
      apk.file_id || null,
      apk.file_name || null,
      apk.file_size ? humanSize(apk.file_size) : '—',
      nowIso(),
      extra.id
    );
    if (data.version) await d.run('UPDATE apps SET version = ? WHERE id = ?', data.version, extra.id);
    await logAdmin(env, ctx.userId, 'app_apk_replace', `app:${extra.id}`);
    await ctx.reply('✅ نسخه جدید APK ثبت شد.');
    await appViewAdmin(ctx, extra.id);
  },
});

defineWizard('user_search', {
  title: '🔍 جستجوی کاربر',
  steps: [
    {
      key: 'q',
      type: 'text',
      prompt: fieldPrompt('آیدی عددی یا یوزرنیم کاربر را ارسال کنید:', 'مثال: 123456789 یا @username'),
    },
  ],
  onDone: async (ctx, data, extra) => {
    const d = db(ctx.env);
    const q = String(data.q || '').trim().replace(/^@/, '');
    let u = null;
    if (/^\d+$/.test(q)) u = await d.first('SELECT * FROM users WHERE id = ?', Number(q));
    if (!u) u = await d.first('SELECT * FROM users WHERE username = ?', q);
    if (!u) {
      await ctx.reply('🔍 کاربری با این مشخصات یافت نشد.');
      return;
    }
    await userView(ctx, u.id);
  },
});

defineWizard('admin_adjust', {
  title: '💰 تنظیم موجودی',
  steps: [
    { key: 'amount', type: 'positive_int', prompt: fieldPrompt('مبلغ مورد نظر را به تومان وارد کنید:') },
    { key: 'note', type: 'text', optional: true, prompt: fieldPrompt('توضیح تراکنش (اختیاری):') },
  ],
  onDone: async (ctx, data, extra) => {
    const env = ctx.env;
    const sign = extra.sign === '-' ? -1 : 1;
    const amount = Math.abs(Number(data.amount) || 0) * sign;
    const ok = await changeBalance(
      env,
      extra.id,
      amount,
      sign > 0 ? 'admin_credit' : 'admin_debit',
      data.note || (sign > 0 ? 'افزایش موجودی توسط مدیر' : 'کاهش موجودی توسط مدیر'),
      `admin:${ctx.userId}`
    );
    if (!ok) {
      await ctx.reply('❌ عملیات ناموفق بود. موجودی کاربر برای کاهش کافی نیست.');
      return;
    }
    const u = await getUser(env, extra.id);
    await logAdmin(env, ctx.userId, 'balance_adjust', `user:${extra.id} amount:${amount}`);
    await ctx.reply(`✅ موجودی بروزرسانی شد. موجودی جدید: ${money(u.balance)}`);
    await ctx.tg.sendMessage(
      extra.id,
      `${header(sign > 0 ? '💰 افزایش موجودی' : '💸 کاهش موجودی')}\n\n💵 مبلغ: <b>${money(Math.abs(amount))}</b>\n👛 موجودی جدید: <b>${money(u.balance)}</b>${data.note ? `\n📝 ${esc(data.note)}` : ''}`
    );
    await userView(ctx, extra.id);
  },
});

defineWizard('coupon_add', {
  title: '➕ ساخت کد تخفیف',
  steps: [
    { key: 'code', type: 'text', prompt: fieldPrompt('🎟 کد تخفیف را وارد کنید:', 'مثال: ATSTORE20') },
    { key: 'percent', type: 'percent', prompt: fieldPrompt('درصد تخفیف (۰ تا ۱۰۰):') },
    { key: 'max_uses', type: 'int', prompt: fieldPrompt('حداکثر تعداد استفاده (۰ = نامحدود):') },
  ],
  onDone: async (ctx, data, extra) => {
    const env = ctx.env;
    const d = db(env);
    const code = String(data.code || '').trim().toUpperCase().replace(/\s+/g, '');
    if (!code) {
      await ctx.reply('❌ کد نامعتبر است.');
      return;
    }
    const exists = await d.first('SELECT id FROM coupons WHERE code = ?', code);
    if (exists) {
      await ctx.reply('⚠️ این کد قبلاً ثبت شده است.');
      return;
    }
    const res = await d.run(
      'INSERT INTO coupons (code, percent, max_uses, used_count, is_active, created_at) VALUES (?, ?, ?, 0, 1, ?)',
      code,
      Number(data.percent) || 0,
      Number(data.max_uses) || 0,
      nowIso()
    );
    await logAdmin(env, ctx.userId, 'coupon_add', `coupon:${code}`);
    await ctx.reply(`✅ کد تخفیف <code>${esc(code)}</code> ساخته شد.`);
    await couponView(ctx, lastIdOf(res));
  },
});

defineWizard('channel_add', {
  title: '➕ افزودن کانال',
  steps: [
    {
      key: 'chat',
      type: 'text',
      prompt: fieldPrompt('آیدی کانال را ارسال کنید:', 'مثال: @mychannel یا -1001234567890'),
    },
  ],
  onDone: async (ctx, data, extra) => {
    const env = ctx.env;
    const d = db(env);
    const chat = String(data.chat || '').trim();
    if (!chat) {
      await ctx.reply('❌ آیدی نامعتبر است.');
      return;
    }
    const info = await ctx.tg.getChat(chat);
    if (!info || !info.ok) {
      await ctx.reply('⚠️ کانال یافت نشد. مطمئن شوید ربات ادمین کانال است و آیدی درست وارد شده.');
      return;
    }
    const c = info.result;
    const link = c.invite_link || (c.username ? `https://t.me/${c.username}` : null);
    const exists = await d.first('SELECT id FROM channels WHERE chat_id = ?', String(c.id));
    if (exists) {
      await ctx.reply('⚠️ این کانال قبلاً ثبت شده است.');
      return;
    }
    await d.run(
      'INSERT INTO channels (chat_id, title, invite_link, is_active, created_at) VALUES (?, ?, ?, 1, ?)',
      String(c.id),
      c.title || 'کانال',
      link,
      nowIso()
    );
    await setSetting(env, 'force_join', '1');
    await logAdmin(env, ctx.userId, 'channel_add', `chat:${c.id}`);
    await ctx.reply(`✅ کانال «${esc(c.title || '')}» اضافه شد و عضویت اجباری فعال شد.\n⚠️ ربات باید در کانال ادمین باشد.`);
    await channelMenu(ctx);
  },
});

defineWizard('broadcast', {
  title: '📢 پیام همگانی',
  steps: [{ key: 'content', type: 'any', prompt: fieldPrompt('محتوای پیام را ارسال کنید:') }],
  onDone: async (ctx, data, extra) => {
    const env = ctx.env;
    const c = data.content || {};
    const kind = extra.type || (c.kind === 'text' ? 'text' : c.kind);
    const payload = { kind: c.kind === 'text' ? 'text' : kind };
    if (c.kind === 'text') payload.text = c.text;
    else {
      payload.file_id = c.file_id;
      payload.caption = (ctx.message && ctx.message.caption) || '';
    }
    const session = await getSession(env, ctx.chatId);
    await setSession(env, ctx.chatId, 'broadcast_ready', { ...session.data, broadcast: payload });
    const preview =
      `${header('📢 پیش‌نمایش پیام همگانی')}\n\n` +
      `نوع: <b>${payload.kind}</b>\n` +
      (payload.text ? `📝 متن:\n${esc(cut(payload.text, 800))}\n` : '') +
      (payload.caption ? `📝 کپشن:\n${esc(cut(payload.caption, 800))}\n` : '') +
      `\nآیا ارسال شود؟`;
    await ctx.reply(preview, kb([btn('✅ ارسال به همه', 'adm:bcsend')], [btn('❌ انصراف', 'adm:bc')]));
  },
});

// کپشن هنگام ارسال مدیا (از خود آپدیت گرفته می‌شود)
function ensureCaptionCapture() {
  // هیچ کاری لازم نیست؛ در router کپشن روی ctx.msgCaption ست می‌شود
}

registerValueWizards();
ensureCaptionCapture();

// ─────────────────────────────────────────────────────────────
// راهنمای دسترسی سریع به فرم‌ها از طریق router
// ─────────────────────────────────────────────────────────────
export const FIELD_TYPES = {
  text: { wizard: 'value_text', prompt: 'مقدار جدید را ارسال کنید:' },
  int: { wizard: 'value_int', prompt: 'مقدار عددی جدید را ارسال کنید:' },
  photo: { wizard: 'value_photo', prompt: 'تصویر جدید را ارسال کنید:' },
  file: { wizard: 'value_file', prompt: 'فایل جدید را ارسال کنید:' },
  percent: { wizard: 'value_percent', prompt: 'درصد جدید (۰ تا ۱۰۰) را ارسال کنید:' },
};

// ─────────────────────────────────────────────────────────────
// شروع ویرایش فیلدها (فرم تک‌مرحله‌ای)
// ─────────────────────────────────────────────────────────────
const PRODUCT_FIELDS = {
  title: { wizard: 'value_text', label: '🏷 نام محصول', prompt: 'نام جدید محصول را ارسال کنید:' },
  description: { wizard: 'value_text', label: '📄 توضیحات', prompt: 'توضیحات جدید محصول را ارسال کنید:' },
  price: { wizard: 'value_int', label: '💰 قیمت', prompt: 'قیمت جدید را به تومان (فقط عدد) ارسال کنید:' },
  photo: { wizard: 'value_photo', label: '🖼 تصویر', prompt: 'تصویر جدید محصول را ارسال کنید:' },
  file: { wizard: 'value_file', label: '📎 فایل محصول', prompt: 'فایل محصول را ارسال کنید (برای حذف: /skip):' },
  delivery: { wizard: 'value_text', label: '🔑 متن تحویل', prompt: 'متن تحویل (لایسنس/کد) را ارسال کنید:' },
};

export async function startProductField(ctx, id, field) {
  const f = PRODUCT_FIELDS[field];
  if (!f) {
    await ctx.answer('فیلد نامعتبر');
    return;
  }
  if (field === 'price') {
    const product = await db(ctx.env).first('SELECT * FROM products WHERE id = ?', id);
    if (product && (await getProductServiceType(ctx.env, product)) === 'telegram' && (await getTelegramKind(ctx.env, product)) === 'stars') return startStarsPriceEdit(ctx, id, 'product');
    if (product && (await getProductServiceType(ctx.env, product)) === 'virtual_number') return startWizard(ctx, f.wizard, { kind: 'product', id, field }, {}, { prompt: 'قیمت هر شماره را به تومان (فقط عدد) ارسال کنید؛ مبلغ سفارش = تعداد × این قیمت.', title: '✏️ ویرایش قیمت هر شماره' });
  }
  await startWizard(ctx, f.wizard, { kind: 'product', id, field }, {}, { prompt: f.prompt, title: `✏️ ویرایش ${f.label}` });
}

const APP_FIELDS = {
  name: { wizard: 'value_text', label: '🏷 نام', prompt: 'نام جدید اپلیکیشن را ارسال کنید:' },
  description: { wizard: 'value_text', label: '📄 توضیحات', prompt: 'توضیحات جدید را ارسال کنید:' },
  version: { wizard: 'value_text', label: '🔢 نسخه', prompt: 'شماره نسخه جدید را ارسال کنید: (مثال 1.2.0)' },
  size: { wizard: 'value_text', label: '💾 حجم', prompt: 'حجم فایل را وارد کنید: (مثال 12.5 MB)' },
  cover: { wizard: 'value_photo', label: '🖼 کاور', prompt: 'تصویر کاور جدید را ارسال کنید:' },
};

export async function startAppField(ctx, id, field) {
  const f = APP_FIELDS[field];
  if (!f) {
    await ctx.answer('فیلد نامعتبر');
    return;
  }
  await startWizard(ctx, f.wizard, { kind: 'app', id, field }, {}, { prompt: f.prompt, title: `✏️ ویرایش ${f.label}` });
}

export async function startCategoryField(ctx, id, field) {
  const prompt = field === 'emoji' ? 'ایموجی جدید دسته را ارسال کنید:' : 'نام جدید دسته را ارسال کنید:';
  await startWizard(ctx, 'value_text', { kind: 'category', id, field }, {}, { prompt, title: '✏️ ویرایش دسته‌بندی' });
}

export async function startEduCatField(ctx, id, field) {
  const prompt = field === 'emoji' ? 'ایموجی جدید را ارسال کنید:' : 'نام جدید دسته آموزش را ارسال کنید:';
  await startWizard(ctx, 'value_text', { kind: 'edu_cat', id, field }, {}, { prompt, title: '✏️ ویرایش دسته آموزش' });
}

export async function startLessonField(ctx, id, field) {
  const prompts = {
    title: 'عنوان جدید آموزش را ارسال کنید:',
    description: 'توضیحات جدید آموزش را ارسال کنید:',
    content: 'متن آموزش را ارسال کنید:',
  };
  await startWizard(ctx, 'value_text', { kind: 'lesson', id, field }, {}, { prompt: prompts[field] || 'مقدار جدید را ارسال کنید:', title: '✏️ ویرایش آموزش' });
}

const SETTING_PROMPTS = {
  store_name: { prompt: 'نام فروشگاه را ارسال کنید:', wizard: 'value_text' },
  store_desc: { prompt: 'توضیحات فروشگاه را ارسال کنید:', wizard: 'value_text' },
  welcome_text: { prompt: 'پیام خوش‌آمدگویی را ارسال کنید (HTML مجاز است):', wizard: 'value_text' },
  card_number: { prompt: 'شماره کارت را ارسال کنید:', wizard: 'value_text' },
  card_owner: { prompt: 'نام صاحب کارت را ارسال کنید:', wizard: 'value_text' },
  payment_note: { prompt: 'متن راهنمای پرداخت را ارسال کنید:', wizard: 'value_text' },
  support_id: { prompt: 'آیدی پشتیبانی را ارسال کنید: (مثال @support یا شماره)', wizard: 'value_text' },
  ref_percent: { prompt: 'درصد پورسانت زیرمجموعه (۰ تا ۱۰۰) را ارسال کنید:', wizard: 'value_percent' },
  min_charge: { prompt: 'حداقل مبلغ شارژ کیف پول را به تومان وارد کنید:', wizard: 'value_int' },
};

export async function startSettingEdit(ctx, key) {
  const cfg = SETTING_PROMPTS[key];
  if (!cfg) {
    await ctx.answer('تنظیمات نامعتبر');
    return;
  }
  await startWizard(ctx, cfg.wizard, { kind: 'setting', key }, {}, { prompt: cfg.prompt, title: '⚙️ تنظیمات' });
}

export async function setProductCategory(ctx, productId, catId) {
  await db(ctx.env).run('UPDATE products SET category_id = ? WHERE id = ?', catId, productId);
  await ctx.answer('دسته محصول تغییر کرد');
  await productViewAdmin(ctx, productId);
}

defineWizard('user_message', {
  title: '💬 ارسال پیام به کاربر',
  steps: [{ key: 'text', type: 'text', prompt: 'متن پیام را ارسال کنید:' }],
  onDone: async (ctx, data, extra) => {
    await ctx.tg.sendMessage(
      extra.id,
      `${header('📩 پیام از مدیریت')}\n\n${esc(data.text)}`,
      kb([btn('🏠 منوی اصلی', 'm:home')])
    );
    await logAdmin(ctx.env, ctx.userId, 'user_message', `user:${extra.id}`);
    await ctx.reply('✅ پیام ارسال شد.');
    await userView(ctx, extra.id);
  },
});
