// ─────────────────────────────────────────────────────────────
// AT STORE — تست جامع جریان‌های ربات (بدون نیاز به تلگرام واقعی)
// اجرا: npm test
// ─────────────────────────────────────────────────────────────
import { createMockD1, createMockTg, lastText, buttons, findCall, textsTo } from './mock.mjs';
import { handleUpdate } from '../src/router.js';
import { ensureServiceCategories, ensureServiceProducts, ensureTelegramProducts, ensureVirtualNumberProducts, getVirtualNumberProduct, getVirtualNumberCountry, inferVirtualNumberProductCountry, getProductServiceType, getVpnPricing, saveVpnPricing, getVpnServer, createVpnServer, selectionComplete, selectionText, virtualNumberQuantity, virtualNumberTotal, purchaseDetails, savePurchaseDraft, deleteVirtualNumberProduct } from '../src/services.js';
import { getOrderDeliveryItems } from '../src/order-delivery.js';
import { TELEGRAM_KINDS, STARS_MIN_QUANTITY, BOOST_PLANS, DEFAULT_GIFTS, getTelegramProduct, getTelegramPrice, saveTelegramPrice, getTelegramGifts, getTelegramGift, saveTelegramGiftField, getStarsUnitHundredths, parseStarsUnitPrice, starsUnitMoney, starsTotal, starsProductDescription, boostProductTitle, telegramQuote, telegramSelectionComplete, telegramSelectionText, telegramStartingPrice, telegramPublicLink, telegramUsername, telegramQuantity } from '../src/telegram-services.js';

const ADMIN = 999;
const U1 = 111;
const U2 = 222;
const U3 = 333;
const U4 = 444;

let pass = 0;
let fail = 0;
const failures = [];

function check(name, cond, extra = '') {
  if (cond) {
    pass++;
    console.log(`  ✅ ${name}`);
  } else {
    fail++;
    failures.push(name);
    console.log(`  ❌ ${name}${extra ? ' → ' + extra : ''}`);
  }
}

function includes(name, haystack, needle) {
  check(name, String(haystack || '').includes(needle), `«${needle}» یافت نشد در: ${String(haystack).slice(0, 160)}`);
}

async function main() {
  const DB = await createMockD1();
  const env = { DB, BOT_TOKEN: 'test-token', ADMIN_ID: String(ADMIN), WEBHOOK_SECRET: 'sec' };
  const tg = createMockTg(ADMIN);
  const pending = [];
  const execCtx = { waitUntil: (p) => pending.push(p) };

  const q = async (sql, ...args) => {
    let stmt = DB.prepare(sql);
    if (args.length) stmt = stmt.bind(...args);
    const res = await stmt.all();
    return res.results || [];
  };
  const q1 = async (sql, ...args) => {
    const r = await q(sql, ...args);
    return r.length ? r[0] : null;
  };

  let updateId = 1;
  let messageId = 5000;
  const lastMsg = {};

  const send = async (userId, message) => {
    const update = {
      update_id: ++updateId,
      message: {
        message_id: ++messageId,
        date: Math.floor(Date.now() / 1000),
        chat: { id: userId, type: 'private' },
        from: { id: userId, is_bot: false, first_name: `کاربر${userId}`, username: `u${userId}`, language_code: 'fa' },
        ...message,
      },
    };
    await handleUpdate(env, update, execCtx, tg);
    await Promise.all(pending.splice(0));
  };

  const say = (userId, text) => send(userId, { text });
  const photo = (userId, fileId, extra = {}) =>
    send(userId, { photo: [{ file_id: fileId, file_size: 120000, width: 800, height: 600 }], ...extra });
  const doc = (userId, fileId, name = 'app.apk', extra = {}) =>
    send(userId, { document: { file_id: fileId, file_name: name, file_size: 5 * 1024 * 1024, mime_type: 'application/vnd.android.package-archive' }, ...extra });
  const video = (userId, fileId) => send(userId, { video: { file_id: fileId, file_size: 9000, duration: 10 } });

  const click = async (userId, data) => {
    const update = {
      update_id: ++updateId,
      callback_query: {
        id: `cb_${++updateId}`,
        from: { id: userId, is_bot: false, first_name: `کاربر${userId}`, username: `u${userId}` },
        chat_instance: 'ci',
        data,
        message: {
          message_id: ++messageId,
          date: Math.floor(Date.now() / 1000),
          chat: { id: userId, type: 'private' },
          text: 'menu',
        },
      },
    };
    await handleUpdate(env, update, execCtx, tg);
    await Promise.all(pending.splice(0));
  };

  // ═══════════════════════════════════════════════════════════
  console.log('\n▶ ۱) شروع کاربر عادی و منوی اصلی');
  await say(U1, '/start');
  const main1 = lastText(tg, U1);
  includes('پیام خوش‌آمدگویی AT STORE', main1, 'AT STORE');
  const b1 = buttons(tg, U1).map((b) => b.text);
  check('دکمه خرید موجود است', b1.some((t) => t.includes('خرید')), JSON.stringify(b1));
  check('دکمه آموزش موجود است', b1.some((t) => t.includes('آموزش')));
  check('دکمه پروفایل موجود است', b1.some((t) => t.includes('پروفایل')));
  check('دکمه کیف پول موجود است', b1.some((t) => t.includes('کیف پول')));
  check('دکمه زیرمجموعه‌گیری موجود است', b1.some((t) => t.includes('زیرمجموعه')));
  check('دکمه سفارشات موجود است', b1.some((t) => t.includes('سفارشات')));
  check('دکمه اپلیکیشن موجود است', b1.some((t) => t.includes('اپلیکیشن')));
  check('دکمه پنل مدیریت برای کاربر عادی مخفی است', !b1.some((t) => t.includes('پنل مدیریت')));
  const user1 = await q1('SELECT * FROM users WHERE id = ?', U1);
  check('کاربر در دیتابیس ثبت شد', !!user1 && Number(user1.balance) === 0);
  const botUsername = await q1("SELECT value FROM settings WHERE key = 'bot_username'");
  check('یوزرنیم ربات ذخیره شد', botUsername && botUsername.value === 'atstore_test_bot');

  // ═══════════════════════════════════════════════════════════
  console.log('\n▶ ۲) ورود مدیر و پنل مدیریت');
  await say(ADMIN, '/start');
  const bAdmin = buttons(tg, ADMIN).map((b) => b.text);
  check('دکمه پنل مدیریت برای مدیر نمایش داده می‌شود', bAdmin.some((t) => t.includes('پنل مدیریت')));
  await click(ADMIN, 'adm:home');
  includes('پنل مدیریت باز شد', lastText(tg, ADMIN), 'پنل مدیریت');
  const bPanel = buttons(tg, ADMIN).map((b) => b.text);
  check('بخش محصولات در پنل هست', bPanel.some((t) => t.includes('محصولات')));
  check('بخش سفارش‌ها در پنل هست', bPanel.some((t) => t.includes('سفارش')));
  check('بخش آمار در پنل هست', bPanel.some((t) => t.includes('آمار')));

  // دسترسی غیرمجاز
  await click(U1, 'adm:home');
  check('کاربر عادی به پنل دسترسی ندارد', !lastText(tg, U1).includes('در انتظار تایید پرداخت'));

  // ═══════════════════════════════════════════════════════════
  console.log('\n▶ ۳) ساخت دسته‌بندی توسط مدیر');
  await click(ADMIN, 'adm:cat');
  await click(ADMIN, 'adm:cn');
  includes('درخواست نام دسته', lastText(tg, ADMIN), 'نام دسته‌بندی');
  await say(ADMIN, 'محصولات دیجیتال');
  includes('درخواست ایموجی', lastText(tg, ADMIN), 'ایموجی');
  await say(ADMIN, '📦');
  const cat = await q1('SELECT * FROM categories ORDER BY id LIMIT 1');
  check('دسته‌بندی ساخته شد', !!cat && cat.title === 'محصولات دیجیتال', JSON.stringify(cat));

  // ═══════════════════════════════════════════════════════════
  console.log('\n▶ ۴) افزودن محصول (بدون فایل) توسط مدیر');
  await click(ADMIN, 'adm:pnew');
  await click(ADMIN, `adm:pnc:${cat.id}`);
  includes('درخواست نام محصول', lastText(tg, ADMIN), 'نام محصول');
  await say(ADMIN, 'اشتراک یک‌ماهه');
  await say(ADMIN, 'دسترسی کامل به سرویس برای ۳۰ روز');
  await say(ADMIN, '150,000');
  await say(ADMIN, '/skip'); // تصویر
  await say(ADMIN, '/skip'); // فایل
  await say(ADMIN, '/skip'); // متن تحویل
  const prod1 = await q1("SELECT * FROM products WHERE title = 'اشتراک یک‌ماهه'");
  check('محصول اول ثبت شد', !!prod1, JSON.stringify(prod1));
  check('قیمت محصول درست ذخیره شد', prod1 && Number(prod1.price) === 150000);
  check('محصول به دسته متصل شد', prod1 && Number(prod1.category_id) === Number(cat.id));

  console.log('\n▶ ۵) افزودن محصول با فایل تحویل');
  await click(ADMIN, 'adm:pnew');
  await click(ADMIN, `adm:pnc:${cat.id}`);
  await say(ADMIN, 'لایسنس طلایی');
  await say(ADMIN, 'نسخه ویژه با پشتیبانی');
  await say(ADMIN, '300000');
  await photo(ADMIN, 'PHOTO_PROD2');
  await doc(ADMIN, 'FILE_PROD2', 'license.zip');
  await say(ADMIN, 'LICENSE-KEY-ABC123');
  const prod2 = await q1("SELECT * FROM products WHERE title = 'لایسنس طلایی'");
  check('محصول دوم ثبت شد', !!prod2);
  check('تصویر محصول ذخیره شد', prod2 && prod2.photo_file_id === 'PHOTO_PROD2');
  check('فایل محصول ذخیره شد', prod2 && prod2.file_file_id === 'FILE_PROD2');
  check('نوع فایل محصول ثبت شد', prod2 && prod2.file_type === 'document');
  check('متن تحویل ذخیره شد', prod2 && prod2.delivery_text === 'LICENSE-KEY-ABC123');

  // ═══════════════════════════════════════════════════════════
  console.log('\n▶ ۶) جست‌وجوی محصول توسط کاربر');
  await click(U1, 'm:shop');
  includes('لیست دسته‌بندی‌ها', lastText(tg, U1), 'دسته‌بندی');
  const bCats = buttons(tg, U1).map((b) => b.data);
  check('دکمه دسته‌بندی وجود دارد', bCats.includes(`cat:${cat.id}`), JSON.stringify(bCats));
  await click(U1, `cat:${cat.id}`);
  const bProds = buttons(tg, U1).map((b) => b.data);
  check('لیست محصولات دسته نمایش داده شد', bProds.includes(`prod:${prod1.id}`) && bProds.includes(`prod:${prod2.id}`), JSON.stringify(bProds));
  await click(U1, `prod:${prod1.id}`);
  includes('نمایش جزئیات محصول', lastText(tg, U1), '150,000 تومان');
  await click(U1, `prod:${prod2.id}`);
  const photoCall = findCall(tg, 'sendPhoto', (p) => p.photo === 'PHOTO_PROD2' && String(p.chat_id) === String(U1));
  check('تصویر محصول به کاربر نمایش داده شد', photoCall.length > 0);

  // ═══════════════════════════════════════════════════════════
  console.log('\n▶ ۷) سفارش کارت‌به‌کارت + رسید + تایید مدیر');
  await click(U1, `buy:${prod1.id}`);
  includes('پیش‌فاکتور نمایش داده شد', lastText(tg, U1), 'پیش‌فاکتور');
  await click(U1, `pay:c:${prod1.id}`);
  includes('شماره کارت نمایش داده شد', lastText(tg, U1), 'شماره کارت');
  const order1 = await q1('SELECT * FROM orders WHERE user_id = ? ORDER BY id LIMIT 1', U1);
  check('سفارش با وضعیت awaiting_payment ثبت شد', order1 && order1.status === 'awaiting_payment', order1 && order1.status);
  await photo(U1, 'RECEIPT_1');
  const order1b = await q1('SELECT * FROM orders WHERE id = ?', order1.id);
  check('رسید ثبت و وضعیت awaiting_review شد', order1b.status === 'awaiting_review', order1b.status);
  check('رسید پرداخت ذخیره شد', order1b.receipt_file_id === 'RECEIPT_1');
  const adminReceiptPhoto = findCall(tg, 'sendPhoto', (p) => String(p.chat_id) === String(ADMIN) && p.photo === 'RECEIPT_1');
  check('رسید برای مدیر ارسال شد', adminReceiptPhoto.length > 0);

  await click(ADMIN, `adm:orok:${order1.id}`);
  const order1c = await q1('SELECT * FROM orders WHERE id = ?', order1.id);
  check('سفارش پس از تایید پرداخت در انتظار تحویل می‌ماند', order1c.status === 'paid' && !order1c.delivered_at, order1c.status);
  check('تایید پرداخت پیام تحویل خودکار نمی‌فرستد', !textsTo(tg, U1).join('\n').includes('سفارش شما تحویل داده شد'));
  check('دکمه ثبت تحویل دستی برای مدیر وجود دارد', buttons(tg, ADMIN).some((b) => b.data === `adm:ordel:${order1.id}` && b.text.includes('ثبت تحویل')));
  await click(ADMIN, `adm:ordel:${order1.id}`);
  const order1d = await q1('SELECT * FROM orders WHERE id = ?', order1.id);
  check('سفارش پس از ثبت دستی تحویل شد', order1d.status === 'delivered', order1d.status);
  check('تاریخ تحویل ثبت شد', !!order1d.delivered_at);
  includes('کاربر پیام تحویل گرفت', textsTo(tg, U1).join('\n'), 'تحویل داده شد');
  const adminLog = await q1("SELECT * FROM admin_logs WHERE action = 'order_approve'");
  check('فعالیت مدیر لاگ شد', !!adminLog);

  // ═══════════════════════════════════════════════════════════
  console.log('\n▶ ۸) شارژ کیف پول و تایید مدیر');
  await click(U1, 'wl:charge');
  includes('درخواست مبلغ شارژ', lastText(tg, U1), 'مبلغ');
  await say(U1, '5000'); // کمتر از حداقل تعیین‌شده
  includes('خطای حداقل مبلغ', lastText(tg, U1), 'حداقل');
  await click(U1, 'wl:charge');
  await say(U1, '300000');
  includes('اطلاعات کارت برای شارژ', lastText(tg, U1), 'شماره کارت');
  await photo(U1, 'RECEIPT_CHARGE');
  const tx1 = await q1("SELECT * FROM transactions WHERE user_id = ? AND type = 'charge' ORDER BY id LIMIT 1", U1);
  check('درخواست شارژ ثبت شد', !!tx1 && tx1.status === 'pending' && Number(tx1.amount) === 300000, JSON.stringify(tx1));
  await click(ADMIN, `adm:wok:${tx1.id}`);
  const user1b = await q1('SELECT * FROM users WHERE id = ?', U1);
  check('موجودی کیف پول افزایش یافت', Number(user1b.balance) === 300000, user1b.balance);
  const tx1b = await q1('SELECT * FROM transactions WHERE id = ?', tx1.id);
  check('تراکنش تایید شد', tx1b.status === 'done');
  check('موجودی پس از تراکنش ثبت شد', Number(tx1b.balance_after) === 300000);

  // تایید تکراری نباید موجودی را دوباره زیاد کند
  await click(ADMIN, `adm:wok:${tx1.id}`);
  const user1c = await q1('SELECT * FROM users WHERE id = ?', U1);
  check('جلوگیری از تایید تکراری شارژ', Number(user1c.balance) === 300000, user1c.balance);

  // ═══════════════════════════════════════════════════════════
  console.log('\n▶ ۹) خرید با کیف پول + تحویل دستی فایل');
  await click(U1, `prod:${prod2.id}`);
  await click(U1, `buy:${prod2.id}`);
  await click(U1, `pay:w:${prod2.id}`);
  const order2 = await q1("SELECT * FROM orders WHERE user_id = ? AND payment_method = 'wallet' ORDER BY id DESC LIMIT 1", U1);
  check('سفارش کیف پولی ثبت شد', !!order2);
  check('سفارش کیف پولی در انتظار تحویل دستی است', order2 && order2.status === 'paid' && !order2.delivered_at, order2 && order2.status);
  check('فایل محصول پیش از ثبت دستی ارسال نمی‌شود', findCall(tg, 'sendDocument', (p) => String(p.chat_id) === String(U1) && p.document === 'FILE_PROD2').length === 0);
  check('متن تحویل پیش از ثبت دستی ارسال نمی‌شود', !textsTo(tg, U1).join('\n').includes('LICENSE-KEY-ABC123'));
  await click(U1, `adm:ordel:${order2.id}`);
  check('کاربر عادی نمی‌تواند تحویل را ثبت کند', (await q1('SELECT status FROM orders WHERE id = ?', order2.id)).status === 'paid');
  await click(ADMIN, `adm:ordel:${order2.id}`);
  const order2d = await q1('SELECT * FROM orders WHERE id = ?', order2.id);
  check('سفارش کیف پولی پس از ثبت دستی تحویل شد', order2d.status === 'delivered', order2d.status);
  const sentFile = findCall(tg, 'sendDocument', (p) => String(p.chat_id) === String(U1) && p.document === 'FILE_PROD2');
  check('فایل محصول پس از ثبت دستی برای کاربر ارسال شد', sentFile.length > 0);
  const user1d = await q1('SELECT * FROM users WHERE id = ?', U1);
  check('موجودی کسر شد', Number(user1d.balance) === 0, user1d.balance);
  const purchaseTx = await q1("SELECT * FROM transactions WHERE user_id = ? AND type = 'purchase' ORDER BY id DESC LIMIT 1", U1);
  check('تراکنش خرید ثبت شد', !!purchaseTx && Number(purchaseTx.amount) === -300000);
  includes('متن تحویل پس از ثبت دستی ارسال شد', textsTo(tg, U1).join('\n'), 'LICENSE-KEY-ABC123');

  // خرید با موجودی ناکافی
  await click(U1, `buy:${prod2.id}`);
  await click(U1, `pay:w:${prod2.id}`);
  includes('خطای موجودی ناکافی', lastText(tg, U1), 'موجودی');

  // ═══════════════════════════════════════════════════════════
  console.log('\n▶ ۱۰) زیرمجموعه‌گیری و پورسانت');
  await say(U2, '/start ref_111');
  const u2 = await q1('SELECT * FROM users WHERE id = ?', U2);
  check('معرف کاربر ثبت شد', Number(u2.referrer_id) === U1, u2.referrer_id);
  await click(U1, 'm:ref');
  includes('لینک دعوت اختصاصی', lastText(tg, U1), `ref_${U1}`);
  includes('تعداد زیرمجموعه', lastText(tg, U1), 'تعداد زیرمجموعه‌ها');
  await click(U1, 'ref:list');
  includes('لیست زیرمجموعه‌ها', lastText(tg, U1), 'لیست زیرمجموعه‌ها');

  await click(ADMIN, `adm:uv:${U2}`);
  includes('پروفایل کاربر برای مدیر', lastText(tg, ADMIN), 'پروفایل کاربر');
  await click(ADMIN, `adm:uadj:${U2}:+`);
  await say(ADMIN, '500000');
  await say(ADMIN, '/skip');
  const u2b = await q1('SELECT * FROM users WHERE id = ?', U2);
  check('افزایش موجودی توسط مدیر', Number(u2b.balance) === 500000, u2b.balance);

  await click(U2, `prod:${prod2.id}`);
  await click(U2, `buy:${prod2.id}`);
  await click(U2, `pay:w:${prod2.id}`);
  const referralOrder = await q1('SELECT * FROM orders WHERE user_id = ? AND product_id = ? ORDER BY id DESC LIMIT 1', U2, prod2.id);
  const u1BeforeCommission = await q1('SELECT * FROM users WHERE id = ?', U1);
  check('پورسانت پیش از تحویل دستی پرداخت نمی‌شود', Number(u1BeforeCommission.balance) === 0, u1BeforeCommission.balance);
  await click(ADMIN, `adm:ordel:${referralOrder.id}`);
  const u1AfterCommission = await q1('SELECT * FROM users WHERE id = ?', U1);
  check('پورسانت ۱۰٪ پس از تحویل به معرف اضافه شد', Number(u1AfterCommission.balance) === 30000, u1AfterCommission.balance);
  const commissionTx = await q1("SELECT * FROM transactions WHERE user_id = ? AND type = 'commission'", U1);
  check('تراکنش پورسانت ثبت شد', !!commissionTx && Number(commissionTx.amount) === 30000);
  includes('پیام پورسانت به معرف', textsTo(tg, U1).join('\n'), 'پورسانت جدید');
  await click(ADMIN, `adm:ordel:${referralOrder.id}`);
  check('ارسال مجدد پورسانت را تکرار نمی‌کند', (await q1('SELECT balance FROM users WHERE id = ?', U1)).balance === 30000);

  // ═══════════════════════════════════════════════════════════
  console.log('\n▶ ۱۱) کد تخفیف');
  await click(ADMIN, 'adm:cpa');
  await say(ADMIN, 'AT20');
  await say(ADMIN, '20');
  await say(ADMIN, '0');
  const coupon = await q1('SELECT * FROM coupons WHERE code = ?', 'AT20');
  check('کد تخفیف ساخته شد', !!coupon && Number(coupon.percent) === 20);

  await click(U2, `prod:${prod1.id}`);
  await click(U2, `buy:${prod1.id}`);
  await click(U2, `cp:${prod1.id}`);
  await say(U2, 'AT20');
  includes('قیمت با تخفیف اعمال شد', lastText(tg, U2), '120,000');
  await click(U2, `pay:w:${prod1.id}`);
  const orderCoupon = await q1('SELECT * FROM orders WHERE user_id = ? AND coupon_code IS NOT NULL ORDER BY id DESC LIMIT 1', U2);
  check('سفارش با کد تخفیف ثبت شد', !!orderCoupon && Number(orderCoupon.total) === 120000, JSON.stringify(orderCoupon));
  const couponAfter = await q1('SELECT * FROM coupons WHERE code = ?', 'AT20');
  check('شمارنده استفاده کد افزایش یافت', Number(couponAfter.used_count) === 1);

  // کد نامعتبر
  await click(U2, `buy:${prod1.id}`);
  await click(U2, `cp:${prod1.id}`);
  await say(U2, 'BADCODE');
  includes('کد تخفیف نامعتبر رد شد', textsTo(tg, U2).slice(-3).join('\n'), 'نامعتبر');

  // ═══════════════════════════════════════════════════════════
  console.log('\n▶ ۱۲) اپلیکیشن‌ها: آپلود APK توسط مدیر و دانلود کاربر');
  await click(ADMIN, 'adm:apa');
  await say(ADMIN, 'اپلیکیشن تست');
  await say(ADMIN, 'توضیحات اپلیکیشن تست');
  await say(ADMIN, '2.1.0');
  await photo(ADMIN, 'COVER_APP1');
  await doc(ADMIN, 'APK_FILE_1', 'test.apk');
  const app1 = await q1("SELECT * FROM apps WHERE name = 'اپلیکیشن تست'");
  check('اپلیکیشن ثبت شد', !!app1, JSON.stringify(app1));
  check('فایل APK ذخیره شد (file_id)', app1 && app1.apk_file_id === 'APK_FILE_1');
  check('کاور ذخیره شد', app1 && app1.cover_file_id === 'COVER_APP1');
  check('حجم فایل محاسبه شد', app1 && String(app1.size_label).includes('MB'), app1 && app1.size_label);
  check('نسخه ثبت شد', app1 && app1.version === '2.1.0');
  check('اپلیکیشن منتشر شد', app1 && Number(app1.is_active) === 1);

  await click(U1, 'm:apps');
  const bApps = buttons(tg, U1).map((b) => b.data);
  check('لیست اپلیکیشن‌ها نمایش داده شد', bApps.includes(`app:${app1.id}`), JSON.stringify(bApps));
  await click(U1, `app:${app1.id}`);
  const appPhoto = findCall(tg, 'sendPhoto', (p) => String(p.chat_id) === String(U1) && p.photo === 'COVER_APP1');
  check('کاور اپلیکیشن نمایش داده شد', appPhoto.length > 0);
  await click(U1, `apdl:${app1.id}`);
  const apkSent = findCall(tg, 'sendDocument', (p) => String(p.chat_id) === String(U1) && p.document === 'APK_FILE_1');
  check('فایل APK برای کاربر ارسال شد', apkSent.length > 0);
  const app1b = await q1('SELECT * FROM apps WHERE id = ?', app1.id);
  check('شمارنده دانلود افزایش یافت', Number(app1b.downloads) === 1, app1b.downloads);

  // مخفی کردن اپلیکیشن
  await click(ADMIN, `adm:apt:${app1.id}`);
  const app1c = await q1('SELECT * FROM apps WHERE id = ?', app1.id);
  check('اپلیکیشن مخفی شد', Number(app1c.is_active) === 0);
  await click(U1, 'm:apps');
  check('اپلیکیشن مخفی برای کاربر نمایش داده نمی‌شود', !buttons(tg, U1).map((b) => b.data).includes(`app:${app1.id}`));
  await click(ADMIN, `adm:apt:${app1.id}`); // انتشار مجدد

  // جایگزینی نسخه APK
  await click(ADMIN, `adm:apk:${app1.id}`);
  await doc(ADMIN, 'APK_FILE_2', 'test-v3.apk');
  await say(ADMIN, '3.0.0');
  const app1d = await q1('SELECT * FROM apps WHERE id = ?', app1.id);
  check('نسخه APK جایگزین شد', app1d.apk_file_id === 'APK_FILE_2', app1d.apk_file_id);
  check('شماره نسخه بروزرسانی شد', app1d.version === '3.0.0');

  // ═══════════════════════════════════════════════════════════
  console.log('\n▶ ۱۳) آموزش‌ها');
  await click(ADMIN, 'adm:edcn');
  await say(ADMIN, 'راهنمای خرید');
  await say(ADMIN, '📘');
  const eduCat = await q1("SELECT * FROM edu_categories WHERE title = 'راهنمای خرید'");
  check('دسته آموزش ساخته شد', !!eduCat);

  await click(ADMIN, 'adm:edla');
  await click(ADMIN, `adm:edlac:${eduCat.id}`);
  await say(ADMIN, 'نحوه ثبت سفارش');
  await say(ADMIN, 'آموزش گام به گام');
  await say(ADMIN, 'برای ثبت سفارش ابتدا محصول را انتخاب کنید.');
  const lesson = await q1("SELECT * FROM lessons WHERE title = 'نحوه ثبت سفارش'");
  check('آموزش متنی ثبت شد', !!lesson && lesson.content_type === 'text', JSON.stringify(lesson));

  await click(ADMIN, 'adm:edla');
  await click(ADMIN, `adm:edlac:${eduCat.id}`);
  await say(ADMIN, 'ویدیو آموزش خرید');
  await say(ADMIN, '/skip');
  await video(ADMIN, 'VIDEO_LESSON_1');
  const lesson2 = await q1("SELECT * FROM lessons WHERE title = 'ویدیو آموزش خرید'");
  check('آموزش ویدیویی ثبت شد', !!lesson2 && lesson2.content_type === 'video', JSON.stringify(lesson2));

  await click(U1, 'm:edu');
  check('دسته آموزش نمایش داده شد', buttons(tg, U1).map((b) => b.data).includes(`ec:${eduCat.id}`));
  await click(U1, `ec:${eduCat.id}`);
  check('لیست آموزش‌ها نمایش داده شد', buttons(tg, U1).map((b) => b.data).includes(`ls:${lesson.id}`));
  await click(U1, `ls:${lesson.id}`);
  includes('متن آموزش نمایش داده شد', lastText(tg, U1), 'برای ثبت سفارش ابتدا محصول');
  await click(U1, `ls:${lesson2.id}`);
  const videoSent = findCall(tg, 'sendVideo', (p) => String(p.chat_id) === String(U1) && p.video === 'VIDEO_LESSON_1');
  check('ویدیو آموزش ارسال شد', videoSent.length > 0);

  // ═══════════════════════════════════════════════════════════
  console.log('\n▶ ۱۴) سفارشات کاربر و پروفایل');
  await click(U1, 'm:orders');
  includes('لیست سفارشات کاربر', lastText(tg, U1), 'سفارشات من');
  const orderBtn = buttons(tg, U1).find((b) => b.data && b.data.startsWith('ord:'));
  check('دکمه جزئیات سفارش موجود است', !!orderBtn);
  await click(U1, orderBtn.data);
  includes('جزئیات سفارش', lastText(tg, U1), 'جزئیات سفارش');
  await click(U1, 'm:profile');
  const prof = lastText(tg, U1);
  includes('پروفایل: نام', prof, 'آیدی عددی');
  includes('پروفایل: تعداد خرید', prof, 'تعداد خریدها');
  includes('پروفایل: زیرمجموعه', prof, 'تعداد زیرمجموعه‌ها');
  includes('پروفایل: موجودی', prof, 'موجودی کیف پول');
  await click(U1, 'wl:hist');
  includes('تاریخچه تراکنش‌ها', lastText(tg, U1), 'تاریخچه تراکنش');

  // ═══════════════════════════════════════════════════════════
  console.log('\n▶ ۱۵) تنظیمات: خاموش/روشن کردن بخش‌ها');
  await click(ADMIN, 'adm:st');
  includes('منوی تنظیمات', lastText(tg, ADMIN), 'تنظیمات فروشگاه');
  await click(ADMIN, 'adm:stg:shop_enabled');
  const shopSet = await q1("SELECT value FROM settings WHERE key = 'shop_enabled'");
  check('بخش خرید خاموش شد', shopSet.value === '0');
  await click(U1, 'm:shop');
  includes('پیام غیرفعال بودن بخش خرید', lastText(tg, U1), 'غیرفعال');
  await click(ADMIN, 'adm:stg:shop_enabled');

  await click(ADMIN, 'adm:s:card_number');
  await say(ADMIN, '6037-9911-2233-4455');
  const cardSet = await q1("SELECT value FROM settings WHERE key = 'card_number'");
  check('شماره کارت بروزرسانی شد', cardSet.value === '6037-9911-2233-4455');

  // ═══════════════════════════════════════════════════════════
  console.log('\n▶ ۱۶) مسدودسازی کاربر');
  await say(U3, '/start');
  await click(ADMIN, `adm:ublock:${U3}`);
  const u3 = await q1('SELECT * FROM users WHERE id = ?', U3);
  check('کاربر مسدود شد', Number(u3.is_blocked) === 1);
  await say(U3, '/start');
  includes('پیام مسدود بودن به کاربر', lastText(tg, U3), 'مسدود');
  await click(ADMIN, `adm:uunblock:${U3}`);
  const u3b = await q1('SELECT * FROM users WHERE id = ?', U3);
  check('کاربر آزاد شد', Number(u3b.is_blocked) === 0);

  // ═══════════════════════════════════════════════════════════
  console.log('\n▶ ۱۷) عضویت اجباری کانال');
  await click(ADMIN, 'adm:chn');
  await say(ADMIN, '@test_channel');
  const chan = await q1('SELECT * FROM channels ORDER BY id DESC LIMIT 1');
  check('کانال ثبت شد', !!chan, JSON.stringify(chan));
  const fj = await q1("SELECT value FROM settings WHERE key = 'force_join'");
  check('عضویت اجباری فعال شد', fj.value === '1');

  tg._membership = { [`${chan.chat_id}:${U4}`]: 'left' };
  await say(U4, '/start');
  includes('پیام عضویت اجباری', lastText(tg, U4), 'عضویت اجباری');
  await click(U4, 'join');
  includes('عدم تایید عضویت', lastText(tg, U4), 'عضویت اجباری');
  tg._membership[`${chan.chat_id}:${U4}`] = 'member';
  await click(U4, 'join');
  includes('پس از عضویت منوی اصلی نمایش داده شد', lastText(tg, U4), 'AT STORE');
  await click(ADMIN, 'adm:stg:force_join'); // خاموش کردن برای ادامه تست‌ها
  await click(ADMIN, `adm:chd:${chan.id}`); // حذف کانال
  const chanAfter = await q1('SELECT COUNT(*) AS c FROM channels');
  check('کانال حذف شد', Number(chanAfter.c) === 0);

  // ═══════════════════════════════════════════════════════════
  console.log('\n▶ ۱۸) آمار، لاگ، پشتیبان‌گیری و پیام همگانی');
  await click(ADMIN, 'adm:stats');
  const stats = lastText(tg, ADMIN);
  includes('آمار: فروش امروز', stats, 'فروش امروز');
  includes('آمار: کاربران', stats, 'کاربران');
  includes('آمار: درآمد کل', stats, 'درآمد کل');

  await click(ADMIN, 'adm:log');
  includes('لاگ فعالیت‌ها', lastText(tg, ADMIN), 'لاگ فعالیت');

  await click(ADMIN, 'adm:bk');
  const backupCall = findCall(tg, 'uploadDocument', (p) => String(p.chat_id) === String(ADMIN));
  check('فایل پشتیبان ارسال شد', backupCall.length > 0 && backupCall[0].payload.size > 100, JSON.stringify(backupCall[0] && backupCall[0].payload.size));
  includes('پیام تایید پشتیبان‌گیری', lastText(tg, ADMIN), 'پشتیبان');

  const beforeBroadcast = tg.calls.length;
  await click(ADMIN, 'adm:bct:text');
  await say(ADMIN, '🎉 پیام همگانی تست');
  includes('پیش‌نمایش پیام همگانی', lastText(tg, ADMIN), 'پیش‌نمایش');
  await click(ADMIN, 'adm:bcsend');
  const bcMessages = findCall(tg, 'sendMessage', (p) => p.text === '🎉 پیام همگانی تست');
  check('پیام همگانی برای همه کاربران ارسال شد', bcMessages.length >= 3, String(bcMessages.length));
  includes('گزارش پایان ارسال همگانی', lastText(tg, ADMIN), 'ارسال همگانی پایان یافت');

  // ═══════════════════════════════════════════════════════════
  console.log('\n▶ ۱۹) مدیریت سفارش‌ها و کاربران توسط مدیر');
  await click(ADMIN, 'adm:or');
  includes('منوی سفارش‌ها', lastText(tg, ADMIN), 'مدیریت سفارش‌ها');
  await click(ADMIN, 'adm:ol:all:1');
  includes('لیست همه سفارش‌ها', lastText(tg, ADMIN), 'سفارش');
  await click(ADMIN, 'adm:ufind');
  await say(ADMIN, '@u111');
  includes('جستجوی کاربر', lastText(tg, ADMIN), 'پروفایل کاربر');
  await click(ADMIN, `adm:uor:${U1}`);
  includes('سفارش‌های کاربر', lastText(tg, ADMIN), 'سفارش‌های کاربر');
  await click(ADMIN, 'adm:wtx:1');
  includes('لیست تراکنش‌ها', lastText(tg, ADMIN), 'تراکنش');
  await click(ADMIN, 'adm:rft');
  includes('برترین دعوت‌کنندگان', lastText(tg, ADMIN), 'برترین دعوت‌کنندگان');
  await click(ADMIN, 'adm:aps');
  includes('آمار دانلود', lastText(tg, ADMIN), 'آمار دانلود');

  // ═══════════════════════════════════════════════════════════
  console.log('\n▶ ۲۰) حذف محصول و دسته‌بندی');
  await click(ADMIN, `adm:pdel:${prod1.id}`);
  await click(ADMIN, `adm:pdelc:${prod1.id}`);
  const prodGone = await q1('SELECT * FROM products WHERE id = ?', prod1.id);
  check('محصول حذف شد', !prodGone);
  const ordersKept = await q1('SELECT * FROM orders WHERE product_id = ?', prod1.id);
  check('سفارش‌های محصول حذف نشدند', !!ordersKept);

  // ═══════════════════════════════════════════════════════════
  console.log('\n▶ ۲۱) لغو فرم با /cancel');
  await click(ADMIN, 'adm:cpa');
  await say(ADMIN, '/cancel');
  includes('لغو فرم', lastText(tg, ADMIN), 'لغو');
  const couponsBefore = await q1('SELECT COUNT(*) AS c FROM coupons');
  check('کد تخفیف نیمه‌کاره ساخته نشد', Number(couponsBefore.c) === 1, couponsBefore.c);


  // ═══════════════════════════════════════════════════════════
  console.log('\n▶ ۲۳) ویرایش محصول، دسته، آموزش، اپ و کد تخفیف');
  await click(ADMIN, `adm:pv:${prod2.id}`);
  await click(ADMIN, `adm:pf:${prod2.id}:price`);
  await say(ADMIN, '350000');
  const p2price = await q1('SELECT price FROM products WHERE id = ?', prod2.id);
  check('قیمت محصول ویرایش شد', Number(p2price.price) === 350000, p2price.price);

  await click(ADMIN, `adm:pf:${prod2.id}:description`);
  await say(ADMIN, 'توضیحات بروز شده');
  const p2desc = await q1('SELECT description FROM products WHERE id = ?', prod2.id);
  check('توضیحات محصول ویرایش شد', p2desc.description === 'توضیحات بروز شده');

  await click(ADMIN, `adm:pf:${prod2.id}:file`);
  await say(ADMIN, '/skip');
  const p2file = await q1('SELECT file_file_id, file_type FROM products WHERE id = ?', prod2.id);
  check('فایل محصول حذف شد (skip)', p2file.file_file_id === null && p2file.file_type === null, JSON.stringify(p2file));

  await click(ADMIN, `adm:pf:${prod2.id}:file`);
  await doc(ADMIN, 'FILE_PROD2B', 'license2.zip');
  const p2file2 = await q1('SELECT file_file_id FROM products WHERE id = ?', prod2.id);
  check('فایل محصول مجدداً تنظیم شد', p2file2.file_file_id === 'FILE_PROD2B');

  await click(ADMIN, `adm:cf:${cat.id}:title`);
  await say(ADMIN, 'دسته بروز شده');
  const cat2 = await q1('SELECT title FROM categories WHERE id = ?', cat.id);
  check('نام دسته ویرایش شد', cat2.title === 'دسته بروز شده');

  await click(ADMIN, `adm:edlv:${lesson.id}`);
  includes('صفحه مدیریت آموزش', lastText(tg, ADMIN), 'مدیریت آموزش');
  await click(ADMIN, `adm:edlt:${lesson.id}`);
  const lAct = await q1('SELECT is_active FROM lessons WHERE id = ?', lesson.id);
  check('آموزش غیرفعال شد', Number(lAct.is_active) === 0);
  await click(ADMIN, `adm:edlt:${lesson.id}`);
  await click(ADMIN, `adm:edlf:${lesson.id}:title`);
  await say(ADMIN, 'عنوان جدید آموزش');
  const lTitle = await q1('SELECT title FROM lessons WHERE id = ?', lesson.id);
  check('عنوان آموزش ویرایش شد', lTitle.title === 'عنوان جدید آموزش');

  await click(ADMIN, `adm:apf:${app1.id}:version`);
  await say(ADMIN, '5.0.0');
  const appVer = await q1('SELECT version FROM apps WHERE id = ?', app1.id);
  check('نسخه اپلیکیشن ویرایش شد', appVer.version === '5.0.0');

  await click(ADMIN, 'adm:cp');
  const couponRow = await q1("SELECT id FROM coupons WHERE code = 'AT20'");
  await click(ADMIN, `adm:cpv:${couponRow.id}`);
  includes('صفحه مدیریت کد تخفیف', lastText(tg, ADMIN), 'مدیریت کد تخفیف');
  await click(ADMIN, `adm:cpt:${couponRow.id}`);
  const cpToggle = await q1('SELECT is_active FROM coupons WHERE id = ?', couponRow.id);
  check('کد تخفیف غیرفعال شد', Number(cpToggle.is_active) === 0);
  await click(ADMIN, `adm:cpt:${couponRow.id}`);

  await click(ADMIN, 'adm:rfs');
  await say(ADMIN, '15');
  const refPct = await q1("SELECT value FROM settings WHERE key = 'ref_percent'");
  check('درصد پورسانت تغییر کرد', refPct.value === '15', refPct.value);

  // ═══════════════════════════════════════════════════════════
  console.log('\n▶ ۲۴) رد پرداخت، لغو سفارش و ارسال رسید مجدد');
  await say(U3, '/start');
  await click(U3, `prod:${prod2.id}`);
  await click(U3, `buy:${prod2.id}`);
  await click(U3, `pay:c:${prod2.id}`);
  const ordRej = await q1('SELECT * FROM orders WHERE user_id = ? ORDER BY id DESC LIMIT 1', U3);
  await photo(U3, 'RECEIPT_REJECT');
  await click(ADMIN, `adm:orno:${ordRej.id}`);
  const ordRej2 = await q1('SELECT status FROM orders WHERE id = ?', ordRej.id);
  check('سفارش رد شد', ordRej2.status === 'rejected', ordRej2.status);
  includes('پیام رد سفارش به کاربر', textsTo(tg, U3).join('\n'), 'رد شد');

  await click(U3, `buy:${prod2.id}`);
  await click(U3, `pay:c:${prod2.id}`);
  const ordCancel = await q1('SELECT * FROM orders WHERE user_id = ? ORDER BY id DESC LIMIT 1', U3);
  await click(U3, `ordcancel:${ordCancel.id}`);
  const ordCancel2 = await q1('SELECT status FROM orders WHERE id = ?', ordCancel.id);
  check('سفارش لغو شد', ordCancel2.status === 'canceled', ordCancel2.status);

  await click(U3, `buy:${prod2.id}`);
  await click(U3, `pay:c:${prod2.id}`);
  const ordReceipt = await q1('SELECT * FROM orders WHERE user_id = ? ORDER BY id DESC LIMIT 1', U3);
  await click(U3, `ordreceipt:${ordReceipt.id}`);
  includes('درخواست ارسال رسید', lastText(tg, U3), 'تصویر رسید');
  await photo(U3, 'RECEIPT_AGAIN');
  const ordReceipt2 = await q1('SELECT status, receipt_file_id FROM orders WHERE id = ?', ordReceipt.id);
  check('رسید مجدد ثبت شد', ordReceipt2.status === 'awaiting_review' && ordReceipt2.receipt_file_id === 'RECEIPT_AGAIN');

  // ═══════════════════════════════════════════════════════════
  console.log('\n▶ ۲۵) پیام مستقیم مدیر، پشتیبانی و راهنما');
  await click(ADMIN, `adm:umsg:${U3}`);
  await say(ADMIN, 'پیام تست از مدیر');
  includes('پیام مستقیم به کاربر ارسال شد', textsTo(tg, U3).join('\n'), 'پیام تست از مدیر');
  await click(U3, 'm:support');
  includes('بخش پشتیبانی', lastText(tg, U3), 'پشتیبانی');
  await say(U3, '/help');
  includes('دستور راهنما', lastText(tg, U3), 'راهنما');

  // ═══════════════════════════════════════════════════════════
  console.log('\n▶ ۲۶) حذف اپلیکیشن و دسته آموزش');
  await click(ADMIN, `adm:apd:${app1.id}`);
  await click(ADMIN, `adm:apdc:${app1.id}`);
  const appGone = await q1('SELECT * FROM apps WHERE id = ?', app1.id);
  check('اپلیکیشن حذف شد', !appGone);
  await click(ADMIN, `adm:edcd:${eduCat.id}`);
  const eduGone = await q1('SELECT * FROM edu_categories WHERE id = ?', eduCat.id);
  check('دسته آموزش حذف شد', !eduGone);
  const lessonKept = await q1('SELECT category_id FROM lessons WHERE id = ?', lesson.id);
  check('آموزش‌های دسته حذف نشدند', lessonKept && lessonKept.category_id === null);

  // ═══════════════════════════════════════════════════════════
  console.log('\n▶ ۲۷) بررسی نقطه پایانی /health');
  const { default: worker } = await import('../src/index.js');
  const healthRes = await worker.fetch(new Request('https://atstore.example.workers.dev/health'), env, execCtx);
  const healthJson = await healthRes.json();
  check('health ok', healthJson.ok === true, JSON.stringify(healthJson));
  check('health تعداد کاربران را برمی‌گرداند', typeof healthJson.users === 'number');

  // ═══════════════════════════════════════════════════════════
  console.log('\n▶ ۲۸) راه‌اندازی دیتابیس تازه و وب‌هوک');
  const setupDb = await createMockD1();
  setupDb._raw.run("DROP TABLE users; DELETE FROM settings WHERE key = 'store_name'; DROP TABLE service_flows; DROP TABLE vpn_plans; DROP TABLE vpn_pricing; DROP TABLE vpn_servers; DROP TABLE virtual_number_products; DROP TABLE service_purchase_drafts; DROP TABLE order_service_selections; DROP TABLE order_delivery_items;");
  const setupEnv = { ...env, DB: setupDb, SETUP_SECRET: 'setup-test' };
  const setupCalls = [];
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async (url, opts) => {
    const method = new URL(url).pathname.split('/').pop();
    const payload = opts.body ? JSON.parse(opts.body) : {};
    setupCalls.push({ method, payload });
    const result = method === 'getMe'
      ? { id: ADMIN, username: 'atstore_test_bot', first_name: 'AT STORE' }
      : true;
    return new Response(JSON.stringify({ ok: true, result }), { headers: { 'content-type': 'application/json' } });
  };
  try {
    const { default: setupWorker } = await import('../src/index.js');
    const setupRequest = () => new Request('https://atstore.example.workers.dev/setup?key=setup-test&action=all');
    const setupRes = await setupWorker.fetch(setupRequest(), setupEnv, execCtx);
    const setupJson = await setupRes.json();
    check('راه‌اندازی دیتابیس تازه موفق است', setupRes.status === 200 && setupJson.ok === true, JSON.stringify(setupJson));
    const setupUsers = await setupDb.prepare("SELECT name FROM sqlite_master WHERE type = 'table' AND name = 'users'").first();
    check('جدول کاربران پس از توضیحات SQL ساخته شد', !!setupUsers);
    const setupStore = await setupDb.prepare("SELECT value FROM settings WHERE key = 'store_name'").first();
    check('تنظیم نام فروشگاه پس از توضیحات SQL ساخته شد', setupStore && setupStore.value === 'AT STORE');
    const setupServiceTables = await setupDb.prepare("SELECT COUNT(*) AS c FROM sqlite_master WHERE type = 'table' AND name IN ('service_flows', 'vpn_plans', 'vpn_pricing', 'vpn_servers', 'virtual_number_products', 'service_purchase_drafts', 'order_service_selections', 'order_delivery_items')").first();
    check('جداول مسیر خرید خدمات و صف تحویل در راه‌اندازی ساخته شدند', setupServiceTables && setupServiceTables.c === 8, JSON.stringify(setupServiceTables));
    const setupVirtual = await getVirtualNumberProduct(setupEnv, 'us');
    check('راه‌اندازی شماره مجازی آمریکا را با قیمت هر شماره اضافه می‌کند', !!setupVirtual && setupVirtual.title === 'شماره مجازی آمریکا' && setupVirtual.price === 120000 && setupVirtual.is_active === 1 && (await getVirtualNumberCountry(setupEnv, setupVirtual)) === 'آمریکا', JSON.stringify(setupVirtual));
    const setupHook = setupCalls.find((call) => call.method === 'setWebhook');
    check('وب‌هوک با آدرس و کلید امن ثبت شد', !!setupHook && setupHook.payload.url === 'https://atstore.example.workers.dev/webhook' && setupHook.payload.secret_token === 'sec');
    const setupAgain = await setupWorker.fetch(setupRequest(), setupEnv, execCtx);
    const setupAgainJson = await setupAgain.json();
    check('راه‌اندازی دوباره بدون خطا انجام می‌شود', setupAgain.status === 200 && setupAgainJson.ok === true, JSON.stringify(setupAgainJson));
    const failingDb = { ...setupDb, batch: async () => { throw new Error('simulated D1 failure'); } };
    const failedSetup = await setupWorker.fetch(setupRequest(), { ...setupEnv, DB: failingDb }, execCtx);
    const failedSetupJson = await failedSetup.json();
    check('خطای اجرای اسکیما در راه‌اندازی گزارش می‌شود', failedSetup.status === 500 && failedSetupJson.ok === false, JSON.stringify(failedSetupJson));
  } finally {
    globalThis.fetch = originalFetch;
  }

  // ═══════════════════════════════════════════════════════════
  console.log('\n▶ ۲۹) مسیر خرید خدمات و پلن‌های VPN');
  const serviceUser = 777;
  const serviceNow = new Date().toISOString();
  const addServiceCategory = async (title) => {
    await DB.prepare('INSERT INTO categories (title, emoji, created_at) VALUES (?, ?, ?)').bind(title, '📦', serviceNow).run();
    return q1('SELECT * FROM categories WHERE title = ? ORDER BY id DESC LIMIT 1', title);
  };
  const addServiceProduct = async (title, categoryId, price) => {
    await DB.prepare('INSERT INTO products (category_id, title, description, price, created_at) VALUES (?, ?, ?, ?, ?)')
      .bind(categoryId, title, 'خدمت تست', price, serviceNow).run();
    return q1('SELECT * FROM products WHERE title = ? ORDER BY id DESC LIMIT 1', title);
  };
  const vpnCategory = await addServiceCategory('فروش VPN');
  const vpnProduct = await addServiceProduct('VPN اختصاصی', vpnCategory.id, 100000);
  const customVpn = await addServiceProduct('VPN سفارشی', vpnCategory.id, 80000);
  const numberCategory = await q1('SELECT * FROM categories WHERE title = ? ORDER BY id LIMIT 1', 'خدمات شماره مجازی') || await addServiceCategory('خدمات شماره مجازی');
  const numberProduct = await addServiceProduct('شماره مجازی', numberCategory.id, 70000);
  const telegramCategory = await addServiceCategory('خدمات تلگرام');
  const telegramProduct = await addServiceProduct('خدمات تلگرام', telegramCategory.id, 90000);

  await say(ADMIN, '/admin');
  await click(ADMIN, `adm:pv:${vpnProduct.id}`);
  includes('نوع VPN از نام تشخیص داده شد', lastText(tg, ADMIN), 'نوع خدمت: VPN');
  check('مدیریت پلن VPN در محصول نمایش داده شد', buttons(tg, ADMIN).some((b) => b.data === `adm:vpl:${vpnProduct.id}`));
  await click(ADMIN, `adm:vpl:${vpnProduct.id}`);
  await click(ADMIN, `adm:vpa:${vpnProduct.id}`);
  await say(ADMIN, '30');
  await say(ADMIN, '30');
  await say(ADMIN, '150000');
  const vpnPlan = await q1('SELECT * FROM vpn_plans WHERE product_id = ?', vpnProduct.id);
  check('پلن VPN با حجم، مدت و قیمت ثبت شد', !!vpnPlan && vpnPlan.volume_gb === 30 && vpnPlan.duration_days === 30 && vpnPlan.price === 150000, JSON.stringify(vpnPlan));

  await say(serviceUser, '/start');
  await click(serviceUser, `prod:${vpnProduct.id}`);
  includes('جزئیات VPN قیمت شروع پلن را نشان می‌دهد', lastText(tg, serviceUser), 'قیمت از');
  await click(serviceUser, `buy:${vpnProduct.id}`);
  includes('انتخاب پلن VPN نمایش داده شد', lastText(tg, serviceUser), 'حجم و مدت');
  check('دکمه پلن VPN موجود است', buttons(tg, serviceUser).some((b) => b.data === `sv:plan:${vpnProduct.id}:${vpnPlan.id}`));
  await click(serviceUser, `sv:plan:${vpnProduct.id}:${vpnPlan.id}`);
  includes('پیش‌فاکتور قیمت پلن را نشان می‌دهد', lastText(tg, serviceUser), '150,000 تومان');
  includes('پیش‌فاکتور حجم انتخابی را نشان می‌دهد', lastText(tg, serviceUser), '30 گیگابایت');
  includes('پیش‌فاکتور مدت انتخابی را نشان می‌دهد', lastText(tg, serviceUser), '۱ ماه');
  await DB.prepare('UPDATE users SET balance = ? WHERE id = ?').bind(500000, serviceUser).run();
  await click(serviceUser, `pay:w:${vpnProduct.id}`);
  const vpnWalletOrder = await q1('SELECT * FROM orders WHERE user_id = ? AND product_id = ? ORDER BY id DESC LIMIT 1', serviceUser, vpnProduct.id);
  const vpnWalletSelection = await q1('SELECT * FROM order_service_selections WHERE order_id = ?', vpnWalletOrder.id);
  check('انتخاب VPN در سفارش کیف‌پولی ذخیره شد', !!vpnWalletSelection && JSON.parse(vpnWalletSelection.selection).plan_id === vpnPlan.id && vpnWalletOrder.price === 150000, JSON.stringify(vpnWalletSelection));
  const serviceBalance = await q1('SELECT balance FROM users WHERE id = ?', serviceUser);
  check('قیمت پلن از کیف پول کسر شد', serviceBalance.balance === 350000, serviceBalance.balance);
  includes('اطلاع فروش مدیر شامل مشخصات VPN است', textsTo(tg, ADMIN).join('\n'), '30 گیگابایت');

  await click(serviceUser, `buy:${vpnProduct.id}`);
  await click(serviceUser, `sv:plan:${vpnProduct.id}:${vpnPlan.id}`);
  await click(serviceUser, `pay:c:${vpnProduct.id}`);
  const vpnCardOrder = await q1('SELECT * FROM orders WHERE user_id = ? AND product_id = ? AND payment_method = ? ORDER BY id DESC LIMIT 1', serviceUser, vpnProduct.id, 'card');
  const vpnCardSelection = await q1('SELECT * FROM order_service_selections WHERE order_id = ?', vpnCardOrder.id);
  check('انتخاب VPN در سفارش کارت‌به‌کارت ذخیره شد', !!vpnCardSelection && JSON.parse(vpnCardSelection.selection).duration_days === 30 && vpnCardOrder.total === 150000, JSON.stringify(vpnCardSelection));
  await photo(serviceUser, 'SERVICE_RECEIPT');
  const serviceReceipt = findCall(tg, 'sendPhoto', (p) => p.photo === 'SERVICE_RECEIPT' && String(p.chat_id) === String(ADMIN));
  check('رسید مدیر شامل مشخصات VPN است', serviceReceipt.length > 0 && serviceReceipt[0].payload.caption.includes('30 گیگابایت'));
  await click(ADMIN, `adm:od:${vpnCardOrder.id}`);
  includes('پنل مدیر مشخصات VPN سفارش را می‌بیند', lastText(tg, ADMIN), '۳۰ روز');
  await click(serviceUser, `ord:${vpnCardOrder.id}`);
  includes('کاربر مشخصات VPN سفارش را می‌بیند', lastText(tg, serviceUser), '30 گیگابایت');

  await DB.prepare('INSERT INTO coupons (code, percent, created_at) VALUES (?, ?, ?)').bind('SERVICE10', 10, serviceNow).run();
  await click(serviceUser, `buy:${vpnProduct.id}`);
  await click(serviceUser, `sv:plan:${vpnProduct.id}:${vpnPlan.id}`);
  await click(serviceUser, `cp:${vpnProduct.id}`);
  await say(serviceUser, 'SERVICE10');
  includes('کد تخفیف روی قیمت پلن اعمال می‌شود', lastText(tg, serviceUser), '135,000 تومان');
  await click(serviceUser, `pay:c:${vpnProduct.id}`);
  const couponServiceOrder = await q1('SELECT * FROM orders WHERE user_id = ? AND coupon_code = ? ORDER BY id DESC LIMIT 1', serviceUser, 'SERVICE10');
  check('قیمت پلن و انتخاب VPN با تخفیف ذخیره می‌شود', !!couponServiceOrder && couponServiceOrder.price === 150000 && couponServiceOrder.total === 135000, JSON.stringify(couponServiceOrder));

  await click(serviceUser, `buy:${customVpn.id}`);
  includes('VPN بدون پلن ابتدا حجم می‌پرسد', lastText(tg, serviceUser), 'حجم');
  await say(serviceUser, '۵۰');
  includes('VPN سپس مدت می‌پرسد', lastText(tg, serviceUser), 'چند روز');
  await say(serviceUser, '۹۰');
  includes('VPN سفارشی قیمت پایه را حفظ می‌کند', lastText(tg, serviceUser), '80,000 تومان');
  await click(serviceUser, `pay:c:${customVpn.id}`);
  const customOrder = await q1('SELECT * FROM orders WHERE user_id = ? AND product_id = ? ORDER BY id DESC LIMIT 1', serviceUser, customVpn.id);
  const customSelection = await q1('SELECT * FROM order_service_selections WHERE order_id = ?', customOrder.id);
  check('حجم و مدت دلخواه VPN ذخیره شد', !!customSelection && JSON.parse(customSelection.selection).volume_gb === 50 && JSON.parse(customSelection.selection).duration_days === 90, JSON.stringify(customSelection));

  await click(serviceUser, `prod:${numberProduct.id}`);
  includes('قیمت شماره مجازی به‌صورت هر شماره نمایش داده می‌شود', lastText(tg, serviceUser), 'قیمت هر شماره');
  await click(serviceUser, `buy:${numberProduct.id}`);
  includes('شماره مجازی ابتدا کشور می‌پرسد', lastText(tg, serviceUser), 'کشور');
  check('کشورهای پیشنهادی شماره مجازی قابل انتخاب‌اند', buttons(tg, serviceUser).some((b) => b.data === `sv:country:${numberProduct.id}:de`));
  await click(serviceUser, `pay:c:${numberProduct.id}`);
  check('بدون انتخاب کشور و تعداد سفارش شماره مجازی ثبت نمی‌شود', !(await q1('SELECT id FROM orders WHERE user_id = ? AND product_id = ?', serviceUser, numberProduct.id)));
  await say(serviceUser, '123');
  includes('کشور شماره مجازی نمی‌تواند فقط عدد باشد', lastText(tg, serviceUser), 'نام کشور');
  await say(serviceUser, 'آلمان');
  includes('شماره مجازی پس از کشور تعداد می‌پرسد', lastText(tg, serviceUser), 'تعداد');
  check('شماره مجازی دیگر اپلیکیشن نمی‌پرسد', !lastText(tg, serviceUser).includes('اپلیکیشن'));
  check('تعدادهای سریع شماره مجازی قابل انتخاب‌اند', buttons(tg, serviceUser).some((b) => b.data === `sv:quantity:${numberProduct.id}:3`));
  await say(serviceUser, '0');
  includes('تعداد صفر شماره مجازی رد می‌شود', lastText(tg, serviceUser), 'بزرگ‌تر از صفر');
  await say(serviceUser, '1.5');
  includes('تعداد اعشاری شماره مجازی رد می‌شود', lastText(tg, serviceUser), 'عدد صحیح');
  await say(serviceUser, '۳');
  includes('شماره مجازی در پیش‌فاکتور کشور را نشان می‌دهد', lastText(tg, serviceUser), 'آلمان');
  includes('پیش‌فاکتور تعداد شماره را نشان می‌دهد', lastText(tg, serviceUser), '3 شماره');
  includes('پیش‌فاکتور قیمت کل شماره‌ها را نشان می‌دهد', lastText(tg, serviceUser), '210,000 تومان');
  check('فاکتور شماره مجازی روش‌های پرداخت را دارد', buttons(tg, serviceUser).some((b) => b.data === `pay:c:${numberProduct.id}`) && buttons(tg, serviceUser).some((b) => b.data === `pay:w:${numberProduct.id}`));
  await click(serviceUser, `pay:c:${numberProduct.id}`);
  const numberOrder = await q1('SELECT * FROM orders WHERE user_id = ? AND product_id = ? ORDER BY id DESC LIMIT 1', serviceUser, numberProduct.id);
  const numberSelection = await q1('SELECT * FROM order_service_selections WHERE order_id = ?', numberOrder.id);
  check('کشور و تعداد شماره مجازی بدون اپلیکیشن در سفارش ذخیره شد', !!numberSelection && JSON.parse(numberSelection.selection).country === 'آلمان' && JSON.parse(numberSelection.selection).quantity === 3 && JSON.parse(numberSelection.selection).unit_price === 70000 && !JSON.parse(numberSelection.selection).platform && numberOrder.price === 210000 && numberOrder.total === 210000, JSON.stringify(numberSelection));
  const numberWalletUser = 778;
  await say(numberWalletUser, '/start');
  await DB.prepare('UPDATE users SET balance = ? WHERE id = ?').bind(200000, numberWalletUser).run();
  await click(numberWalletUser, `buy:${numberProduct.id}`);
  await click(numberWalletUser, `sv:country:${numberProduct.id}:de`);
  includes('انتخاب دکمه کشور مستقیماً به تعداد می‌رود', lastText(tg, numberWalletUser), 'چند شماره');
  await click(numberWalletUser, `sv:quantity:${numberProduct.id}:2`);
  includes('انتخاب دکمه تعداد فاکتور با قیمت ضرب‌شده می‌سازد', lastText(tg, numberWalletUser), '140,000 تومان');
  await click(numberWalletUser, `cp:${numberProduct.id}`);
  await say(numberWalletUser, 'SERVICE10');
  includes('تخفیف روی مجموع تعداد شماره‌ها اعمال می‌شود', lastText(tg, numberWalletUser), '126,000 تومان');
  await click(numberWalletUser, `pay:w:${numberProduct.id}`);
  const numberWalletOrder = await q1('SELECT * FROM orders WHERE user_id = ? AND product_id = ? AND payment_method = ? ORDER BY id DESC LIMIT 1', numberWalletUser, numberProduct.id, 'wallet');
  check('خرید کیف‌پولی شماره مجازی مبلغ کل و تخفیف را ثبت می‌کند', !!numberWalletOrder && numberWalletOrder.price === 140000 && numberWalletOrder.discount === 14000 && numberWalletOrder.total === 126000 && numberWalletOrder.status === 'paid', JSON.stringify(numberWalletOrder));
  await click(numberWalletUser, `buy:${numberProduct.id}`);
  includes('خرید تازه شماره مجازی دوباره از کشور شروع می‌شود', lastText(tg, numberWalletUser), 'کدام کشور');
  await say(numberWalletUser, '/cancel');
  check('اعتبارسنجی تعداد و محاسبه مبلغ شماره مجازی درست است', virtualNumberQuantity('۱٬۰۰۰') === 1000 && virtualNumberQuantity('2abc') === null && virtualNumberQuantity('-1') === null && virtualNumberTotal(70000, 3) === 210000 && virtualNumberTotal(70000, 0) === null && virtualNumberTotal(Number.MAX_SAFE_INTEGER, 2) === null);
  check('شماره مجازی بدون تعداد آماده خرید نیست و اپلیکیشن ضروری نیست', !selectionComplete('virtual_number', { service_type: 'virtual_number', country: 'آلمان', platform: 'واتساپ' }) && selectionComplete('virtual_number', { service_type: 'virtual_number', country: 'آلمان', quantity: 1 }));
  check('نمایش سفارش قدیمی شماره مجازی سرویس را حفظ می‌کند', selectionText({ service_type: 'virtual_number', country: 'آلمان', platform: 'واتساپ' }).includes('واتساپ'));

  await click(serviceUser, `buy:${telegramProduct.id}`);
  includes('خدمات تلگرام نوع خدمت می‌پرسد', lastText(tg, serviceUser), 'چه خدمت تلگرامی');
  await say(serviceUser, 'افزایش اعضا');
  includes('خدمات تلگرام مقصد اختیاری می‌پرسد', lastText(tg, serviceUser), 'مقصد');
  await say(serviceUser, '@example_channel');
  includes('خدمات تلگرام در پیش‌فاکتور نمایش داده شد', lastText(tg, serviceUser), 'افزایش اعضا');
  await click(serviceUser, `pay:c:${telegramProduct.id}`);
  const telegramOrder = await q1('SELECT * FROM orders WHERE user_id = ? AND product_id = ? ORDER BY id DESC LIMIT 1', serviceUser, telegramProduct.id);
  const telegramSelection = await q1('SELECT * FROM order_service_selections WHERE order_id = ?', telegramOrder.id);
  check('خدمت و مقصد تلگرام ذخیره شد', !!telegramSelection && JSON.parse(telegramSelection.selection).service === 'افزایش اعضا' && JSON.parse(telegramSelection.selection).target === '@example_channel', JSON.stringify(telegramSelection));

  const customCategory = await addServiceCategory('دسته سفارشی');
  const customProduct = await addServiceProduct('محصول سفارشی', customCategory.id, 60000);
  await click(ADMIN, `adm:cty:${customCategory.id}`);
  await click(ADMIN, `adm:sts:category:${customCategory.id}:vpn`);
  await click(serviceUser, `buy:${customProduct.id}`);
  includes('نوع خدمت دسته روی محصولاتش اعمال می‌شود', lastText(tg, serviceUser), 'حجم');
  await say(serviceUser, '/cancel');
  await click(ADMIN, `adm:pty:${customProduct.id}`);
  await click(ADMIN, `adm:sts:product:${customProduct.id}:standard`);
  await click(serviceUser, `buy:${customProduct.id}`);
  includes('نوع محصول می‌تواند نوع دسته را لغو کند', lastText(tg, serviceUser), 'پیش‌فاکتور');

  // ═══════════════════════════════════════════════════════════
  console.log('\n▶ ۳۰) دسته‌های آماده و قیمت‌گذاری خودکار VPN');
  const categoryDb = await createMockD1();
  await categoryDb.prepare('INSERT INTO categories (title, emoji, created_at) VALUES (?, ?, ?)').bind('VPN', '🌐', serviceNow).run();
  const aliasCategory = await categoryDb.prepare('SELECT id FROM categories WHERE title = ?').bind('VPN').first();
  const defaultIds = await ensureServiceCategories({ DB: categoryDb });
  const defaultCount = await categoryDb.prepare('SELECT COUNT(*) AS c FROM categories').first();
  check('سه دسته خدمت آماده ساخته شد و نام مشابه VPN دوباره ساخته نشد', defaultCount.c === 3 && defaultIds.vpn === aliasCategory.id, JSON.stringify(defaultIds));
  await ensureServiceCategories({ DB: categoryDb });
  const defaultCountAgain = await categoryDb.prepare('SELECT COUNT(*) AS c FROM categories').first();
  check('ساخت دسته‌های آماده تکراری نیست', defaultCountAgain.c === 3, defaultCountAgain.c);
  await categoryDb.prepare('DROP TABLE vpn_pricing').run();
  const missingPricing = await getVpnPricing({ DB: categoryDb }, 1);
  const migratedPricingTable = await categoryDb.prepare("SELECT COUNT(*) AS c FROM sqlite_master WHERE type = 'table' AND name = 'vpn_pricing'").first();
  check('جدول قیمت VPN در دیتابیس قدیمی خودکار ساخته می‌شود', missingPricing === null && migratedPricingTable.c === 1, JSON.stringify(migratedPricingTable));
  await categoryDb.prepare('DROP TABLE vpn_pricing').run();
  const savedAfterMigration = await saveVpnPricing({ DB: categoryDb }, 1, { min_volume_gb: 1, max_volume_gb: 2, min_duration_days: 1, max_duration_days: 2, price_per_gb: 100 });
  check('ذخیره قیمت VPN بدون راه‌اندازی مجدد دیتابیس ممکن است', savedAfterMigration && !!(await getVpnPricing({ DB: categoryDb }, 1)), savedAfterMigration);
  await categoryDb.prepare('DROP TABLE vpn_servers').run();
  await categoryDb.prepare('DELETE FROM vpn_pricing WHERE product_id = 1').run();
  const migratedServerId = await createVpnServer({ DB: categoryDb }, 'سرور مهاجرت');
  const migratedServer = await getVpnServer({ DB: categoryDb }, migratedServerId);
  check('سرور اختصاصی در دیتابیس قدیمی بدون راه‌اندازی مجدد ساخته می‌شود', !!migratedServer && migratedServer.dedicated && migratedServer.min_volume_gb === 10, JSON.stringify(migratedServer));

  await say(ADMIN, '/admin');
  await click(ADMIN, 'adm:pr');
  check('دکمه افزودن VPN در بخش محصولات وجود دارد', buttons(tg, ADMIN).some((b) => b.data === 'adm:vnew'));
  await click(ADMIN, 'adm:pnew');
  const addCategoryButtons = buttons(tg, ADMIN).map((b) => b.text);
  check('افزودن محصول سه دسته خدمت را آماده نشان می‌دهد', addCategoryButtons.some((t) => t.includes('فروش VPN')) && addCategoryButtons.some((t) => t.includes('خدمات تلگرام')) && addCategoryButtons.some((t) => t.includes('خدمات شماره مجازی')), JSON.stringify(addCategoryButtons));
  check('گزینه اختصاصی VPN داخل افزودن محصول وجود دارد', buttons(tg, ADMIN)[0].data === 'adm:vnew');
  await click(ADMIN, `adm:pnc:${vpnCategory.id}`);
  includes('انتخاب دسته VPN فرم اختصاصی را باز می‌کند', lastText(tg, ADMIN), 'نام فارسی سرور VPN');
  await say(ADMIN, 'VPN پویا');
  const dynamicVpn = await q1('SELECT * FROM products WHERE title = ?', 'VPN پویا');
  includes('افزودن VPN پنل اختصاصی را باز می‌کند', lastText(tg, ADMIN), 'سرور VPN #');
  check('سرور جدید تا تنظیم قیمت غیرفعال است', !!dynamicVpn && dynamicVpn.is_active === 0, JSON.stringify(dynamicVpn));
  await click(ADMIN, `adm:vpre:${dynamicVpn.id}`);
  includes('افزودن محصول VPN فرم قیمت‌گذاری را باز می‌کند', lastText(tg, ADMIN), 'حداقل حجم خرید');
  await say(ADMIN, '10');
  await say(ADMIN, '5');
  includes('حداکثر حجم نمی‌تواند کمتر از حداقل باشد', lastText(tg, ADMIN), 'حداقل مقدار مجاز 10');
  await say(ADMIN, '100');
  await say(ADMIN, '7');
  await say(ADMIN, '3');
  includes('حداکثر مدت نمی‌تواند کمتر از حداقل باشد', lastText(tg, ADMIN), 'حداقل مقدار مجاز 7');
  await say(ADMIN, '90');
  await say(ADMIN, '5000');
  const dynamicPricing = await q1('SELECT * FROM vpn_pricing WHERE product_id = ?', dynamicVpn.id);
  check('محدوده حجم، مدت و قیمت هر گیگ ذخیره شد', !!dynamicPricing && dynamicPricing.min_volume_gb === 10 && dynamicPricing.max_volume_gb === 100 && dynamicPricing.min_duration_days === 7 && dynamicPricing.max_duration_days === 90 && dynamicPricing.price_per_gb === 5000, JSON.stringify(dynamicPricing));
  await click(ADMIN, `adm:vpr:${dynamicVpn.id}`);
  includes('پنل مدیر محدوده و قیمت هر گیگ را نشان می‌دهد', lastText(tg, ADMIN), '5,000 تومان');
  await click(ADMIN, `adm:vst:${dynamicVpn.id}`);
  const dynamicActivated = await q1('SELECT is_active FROM products WHERE id = ?', dynamicVpn.id);
  check('سرور پس از تنظیم قیمت قابل فعال‌سازی است', dynamicActivated.is_active === 1, dynamicActivated.is_active);

  await DB.prepare('INSERT INTO vpn_plans (product_id, volume_gb, duration_days, price, created_at) VALUES (?, ?, ?, ?, ?)')
    .bind(dynamicVpn.id, 20, 30, 999999, serviceNow).run();
  await click(serviceUser, `prod:${dynamicVpn.id}`);
  includes('جزئیات محصول محدوده و قیمت هر گیگ را نشان می‌دهد', lastText(tg, serviceUser), '10 تا 100 گیگابایت');
  await click(serviceUser, `buy:${dynamicVpn.id}`);
  includes('قیمت‌گذاری پویا بر پلن ثابت اولویت دارد', lastText(tg, serviceUser), '10 تا 100 گیگابایت');
  await say(serviceUser, '5');
  includes('حجم کمتر از حداقل رد می‌شود', lastText(tg, serviceUser), 'حداقل مقدار مجاز 10');
  await say(serviceUser, '101');
  includes('حجم بیشتر از حداکثر رد می‌شود', lastText(tg, serviceUser), 'حداکثر مقدار مجاز 100');
  await say(serviceUser, '20');
  includes('محدوده مدت به مشتری نمایش داده می‌شود', lastText(tg, serviceUser), '7 تا 90 روز');
  await say(serviceUser, '3');
  includes('مدت کمتر از حداقل رد می‌شود', lastText(tg, serviceUser), 'حداقل مقدار مجاز 7');
  await say(serviceUser, '91');
  includes('مدت بیشتر از حداکثر رد می‌شود', lastText(tg, serviceUser), 'حداکثر مقدار مجاز 90');
  await say(serviceUser, '45');
  includes('قیمت خودکار با فرمول حجم × قیمت هر گیگ نمایش داده می‌شود', lastText(tg, serviceUser), '20 × 5,000');
  includes('قیمت نهایی از مدت ضرب نمی‌شود', lastText(tg, serviceUser), '100,000 تومان');
  await click(serviceUser, `pay:c:${dynamicVpn.id}`);
  const dynamicOrder = await q1('SELECT * FROM orders WHERE user_id = ? AND product_id = ? AND payment_method = ? ORDER BY id DESC LIMIT 1', serviceUser, dynamicVpn.id, 'card');
  const dynamicSelection = await q1('SELECT * FROM order_service_selections WHERE order_id = ?', dynamicOrder.id);
  check('قیمت محاسبه‌شده و نرخ هر گیگ در سفارش ذخیره شد', !!dynamicSelection && dynamicOrder.total === 100000 && JSON.parse(dynamicSelection.selection).price_per_gb === 5000 && JSON.parse(dynamicSelection.selection).duration_days === 45, JSON.stringify(dynamicSelection));

  await click(serviceUser, `buy:${dynamicVpn.id}`);
  await say(serviceUser, '20');
  await say(serviceUser, '45');
  await click(serviceUser, `pay:w:${dynamicVpn.id}`);
  const dynamicWalletOrder = await q1('SELECT * FROM orders WHERE user_id = ? AND product_id = ? AND payment_method = ? ORDER BY id DESC LIMIT 1', serviceUser, dynamicVpn.id, 'wallet');
  const dynamicBalance = await q1('SELECT balance FROM users WHERE id = ?', serviceUser);
  check('قیمت خودکار برای کیف پول هم درست محاسبه می‌شود', !!dynamicWalletOrder && dynamicWalletOrder.total === 100000 && dynamicBalance.balance === 250000, JSON.stringify(dynamicWalletOrder));

  await click(serviceUser, `buy:${dynamicVpn.id}`);
  await say(serviceUser, '20');
  await say(serviceUser, '45');
  await DB.prepare('UPDATE service_purchase_drafts SET selection = ? WHERE chat_id = ? AND product_id = ?')
    .bind(JSON.stringify({ service_type: 'vpn', volume_gb: 200, duration_days: 45, price_per_gb: 5000 }), serviceUser, dynamicVpn.id).run();
  const ordersBeforeInvalid = await q1('SELECT COUNT(*) AS c FROM orders WHERE user_id = ? AND product_id = ?', serviceUser, dynamicVpn.id);
  await click(serviceUser, `pay:c:${dynamicVpn.id}`);
  const ordersAfterInvalid = await q1('SELECT COUNT(*) AS c FROM orders WHERE user_id = ? AND product_id = ?', serviceUser, dynamicVpn.id);
  check('انتخاب خارج از محدوده در پرداخت هم رد می‌شود', ordersAfterInvalid.c === ordersBeforeInvalid.c && lastText(tg, serviceUser).includes('10 تا 100'), JSON.stringify({ before: ordersBeforeInvalid.c, after: ordersAfterInvalid.c }));

  // ═══════════════════════════════════════════════════════════
  console.log('\n▶ ۳۱) پنل اختصاصی سرور VPN و فیلدهای قابل ویرایش');
  await click(U1, 'adm:vnew');
  check('کاربر عادی به فرم افزودن VPN دسترسی ندارد', !buttons(tg, U1).some((b) => b.data === 'adm:vnew'));
  await click(ADMIN, 'adm:pnew');
  await click(ADMIN, 'adm:vnew');
  includes('دکمه اختصاصی فرم سرور را باز می‌کند', lastText(tg, ADMIN), 'نام فارسی سرور VPN');
  await say(ADMIN, 'سرور اقتصادی');
  const serverProduct = await q1('SELECT * FROM products WHERE title = ?', 'سرور اقتصادی');
  const initialServer = await getVpnServer(env, serverProduct.id);
  check('سرور اختصاصی با محدوده پیش‌فرض و بدون قیمت ساخته شد', !!initialServer && initialServer.dedicated && initialServer.price_per_gb === null && initialServer.min_volume_gb === 10 && initialServer.max_volume_gb === 1000 && initialServer.min_duration_days === 1 && initialServer.max_duration_days === 30, JSON.stringify(initialServer));
  const serverButtons = buttons(tg, ADMIN);
  check('پنل سرور همه دکمه‌های ویرایش را دارد', ['title', 'english_name', 'icon', 'sort_order', 'description', 'english_description', 'price_per_gb', 'daily_fee', 'base_fee', 'min_volume_gb', 'max_volume_gb', 'min_duration_days', 'max_duration_days'].every((f) => serverButtons.some((b) => b.data === `adm:vsf:${serverProduct.id}:${f}`)), JSON.stringify(serverButtons));
  await click(ADMIN, `adm:pv:${serverProduct.id}`);
  includes('باز کردن سرور از لیست مستقیماً پنل اختصاصی را نشان می‌دهد', lastText(tg, ADMIN), 'سرور VPN #');
  await click(ADMIN, `adm:pvg:${serverProduct.id}`);
  includes('تنظیمات عمومی محصول از پنل سرور در دسترس است', lastText(tg, ADMIN), 'مدیریت محصول');
  await click(ADMIN, `adm:vpr:${serverProduct.id}`);
  await click(ADMIN, `adm:vst:${serverProduct.id}`);
  const inactiveServer = await q1('SELECT is_active FROM products WHERE id = ?', serverProduct.id);
  check('فعال‌سازی سرور بدون قیمت مسدود است', inactiveServer.is_active === 0 && lastText(tg, ADMIN).includes('قیمت هر گیگ'), JSON.stringify(inactiveServer));
  await DB.prepare('UPDATE products SET is_active = 1 WHERE id = ?').bind(serverProduct.id).run();
  await click(serviceUser, `buy:${serverProduct.id}`);
  includes('خرید سرور بدون قیمت حتی اگر فعال شده باشد مسدود است', lastText(tg, serviceUser), 'هنوز قیمت‌گذاری نشده');
  await DB.prepare('UPDATE products SET is_active = 0 WHERE id = ?').bind(serverProduct.id).run();

  const editServer = async (field, value) => {
    await click(ADMIN, `adm:vsf:${serverProduct.id}:${field}`);
    await say(ADMIN, value);
  };
  await editServer('title', 'سرور اقتصادی ویرایش‌شده');
  await editServer('english_name', 'Economic');
  await editServer('icon', '🇮🇹');
  await editServer('description', 'سرور اقتصادی برای همه دستگاه‌ها');
  await editServer('english_description', 'Economic server for all devices');
  await editServer('sort_order', '0');
  await editServer('daily_fee', '1000');
  await editServer('base_fee', '2000');
  await click(ADMIN, `adm:vsf:${serverProduct.id}:max_volume_gb`);
  await say(ADMIN, '5');
  includes('حداکثر حجم در پنل سرور کمتر از حداقل پذیرفته نمی‌شود', lastText(tg, ADMIN), 'حداقل مقدار مجاز 10');
  await say(ADMIN, '100');
  await editServer('min_volume_gb', '5');
  await click(ADMIN, `adm:vsf:${serverProduct.id}:min_duration_days`);
  await say(ADMIN, '31');
  includes('حداقل مدت در پنل سرور بیشتر از حداکثر پذیرفته نمی‌شود', lastText(tg, ADMIN), 'حداکثر مقدار مجاز 30');
  await say(ADMIN, '2');
  await editServer('max_duration_days', '20');
  await click(ADMIN, `adm:vsf:${serverProduct.id}:price_per_gb`);
  await say(ADMIN, '0');
  includes('قیمت هر گیگ در پنل سرور باید مثبت باشد', lastText(tg, ADMIN), 'بزرگ‌تر از صفر');
  await say(ADMIN, '5000');
  const configuredServer = await getVpnServer(env, serverProduct.id);
  const serverProductRow = await q1('SELECT * FROM products WHERE id = ?', serverProduct.id);
  check('فیلدهای دوزبانه، آیکون و ترتیب سرور ذخیره شد', serverProductRow.title === 'سرور اقتصادی ویرایش‌شده' && configuredServer.english_name === 'Economic' && configuredServer.icon === '🇮🇹' && configuredServer.english_description === 'Economic server for all devices' && serverProductRow.description === 'سرور اقتصادی برای همه دستگاه‌ها' && serverProductRow.sort_order === 0, JSON.stringify({ configuredServer, serverProductRow }));
  check('محدوده و هزینه‌های سرور جداگانه ذخیره شد', configuredServer.min_volume_gb === 5 && configuredServer.max_volume_gb === 100 && configuredServer.min_duration_days === 2 && configuredServer.max_duration_days === 20 && configuredServer.price_per_gb === 5000 && configuredServer.daily_fee === 1000 && configuredServer.base_fee === 2000, JSON.stringify(configuredServer));
  includes('پنل سرور نام انگلیسی و هزینه‌ها را نمایش می‌دهد', lastText(tg, ADMIN), 'Economic');
  includes('پنل سرور هزینه روز و پایه را نمایش می‌دهد', lastText(tg, ADMIN), '2,000 تومان');
  await click(ADMIN, `adm:vst:${serverProduct.id}`);
  const activeServer = await q1('SELECT is_active FROM products WHERE id = ?', serverProduct.id);
  check('سرور پس از تنظیم قیمت فعال می‌شود', activeServer.is_active === 1, activeServer.is_active);

  await click(serviceUser, `cat:${serverProduct.category_id}`);
  check('آیکون سرور در فهرست مشتری نمایش داده می‌شود', buttons(tg, serviceUser).some((b) => b.data === `prod:${serverProduct.id}` && b.text.includes('🇮🇹')));
  await click(serviceUser, `prod:${serverProduct.id}`);
  includes('مشتری نام انگلیسی سرور را می‌بیند', lastText(tg, serviceUser), 'Economic');
  includes('مشتری توضیحات انگلیسی سرور را می‌بیند', lastText(tg, serviceUser), 'Economic server for all devices');
  includes('قیمت شروع سرور هزینه پایه و روز را هم در نظر می‌گیرد', lastText(tg, serviceUser), '29,000 تومان');
  await click(serviceUser, `buy:${serverProduct.id}`);
  await say(serviceUser, '20');
  await say(serviceUser, '3');
  includes('هزینه روز و پایه در فرمول پیش‌فاکتور نمایش داده می‌شود', lastText(tg, serviceUser), '20 × 5,000 + 3 × 1,000 + 2,000');
  includes('مبلغ نهایی سرور با هزینه روز و پایه درست است', lastText(tg, serviceUser), '105,000 تومان');
  await click(serviceUser, `pay:c:${serverProduct.id}`);
  const serverOrder = await q1('SELECT * FROM orders WHERE user_id = ? AND product_id = ? ORDER BY id DESC LIMIT 1', serviceUser, serverProduct.id);
  const serverSelection = await q1('SELECT * FROM order_service_selections WHERE order_id = ?', serverOrder.id);
  check('هزینه روز و پایه در سفارش سرور ذخیره شد', !!serverSelection && serverOrder.total === 105000 && JSON.parse(serverSelection.selection).daily_fee === 1000 && JSON.parse(serverSelection.selection).base_fee === 2000, JSON.stringify(serverSelection));

  await click(ADMIN, `adm:vdel:${serverProduct.id}`);
  includes('حذف سرور VPN تایید جداگانه می‌خواهد', lastText(tg, ADMIN), 'حذف سرور VPN');
  await click(ADMIN, `adm:vpr:${serverProduct.id}`);
  const beforeDelete = await q1('SELECT id FROM products WHERE id = ?', serverProduct.id);
  check('انصراف از حذف سرور محصول را حفظ می‌کند', !!beforeDelete, JSON.stringify(beforeDelete));
  await click(ADMIN, `adm:vdel:${serverProduct.id}`);
  await click(ADMIN, `adm:vdelc:${serverProduct.id}`);
  const deletedServer = await q1('SELECT id FROM products WHERE id = ?', serverProduct.id);
  const deletedPricing = await q1('SELECT product_id FROM vpn_pricing WHERE product_id = ?', serverProduct.id);
  const deletedMetadata = await q1('SELECT product_id FROM vpn_servers WHERE product_id = ?', serverProduct.id);
  const keptServerOrder = await q1('SELECT id FROM orders WHERE id = ?', serverOrder.id);
  check('حذف سرور تنظیماتش را پاک می‌کند ولی سفارش را حفظ می‌کند', !deletedServer && !deletedPricing && !deletedMetadata && !!keptServerOrder, JSON.stringify({ deletedServer, deletedPricing, deletedMetadata, keptServerOrder }));

  // ═══════════════════════════════════════════════════════════
  console.log('\n▶ ۳۲) محصولات آماده و خرید خدمات تلگرام');
  const telegramUser = 888;
  await say(telegramUser, '/start');
  await DB.prepare('UPDATE users SET balance = ? WHERE id = ?').bind(20000000, telegramUser).run();
  const telegramCatalog = {};
  for (const kind of Object.keys(TELEGRAM_KINDS)) telegramCatalog[kind] = await getTelegramProduct(env, kind);
  check('پنج محصول تلگرام به‌صورت آماده ثبت شدند', Object.values(telegramCatalog).every((p) => p && p.is_active === 1), JSON.stringify(telegramCatalog));
  check('قیمت‌های نمونه استارز، پریمیوم، گیفت و بوست درست ثبت شدند', telegramCatalog.stars.price === 4794 && telegramCatalog.premium.price === 3830000 && telegramCatalog.gift.price === 75000 && telegramCatalog.boost.price === 5000);
  check('قیمت پیش‌فرض هر سه پلن پریمیوم به تومان درست است', (await getTelegramPrice(env, telegramCatalog.premium, 'premium:3')) === 3830000 && (await getTelegramPrice(env, telegramCatalog.premium, 'premium:6')) === 5109000 && (await getTelegramPrice(env, telegramCatalog.premium, 'premium:12')) === 9160000);
  check('قیمت شروع و محاسبه هر سه پلن پریمیوم درست است', (await telegramStartingPrice(env, telegramCatalog.premium, 'premium')) === 3830000 && (await telegramQuote(env, telegramCatalog.premium, 'premium', { service_type: 'telegram', kind: 'premium', months: '3', recipient_type: 'self' })) === 3830000 && (await telegramQuote(env, telegramCatalog.premium, 'premium', { service_type: 'telegram', kind: 'premium', months: '6', recipient_type: 'self' })) === 5109000 && (await telegramQuote(env, telegramCatalog.premium, 'premium', { service_type: 'telegram', kind: 'premium', months: '12', recipient_type: 'self' })) === 9160000);
  check('قیمت پیش‌فرض دقیق هر استارز به‌صورت صدم تومان ذخیره شد', (await getStarsUnitHundredths(env, telegramCatalog.stars)) === 479382 && (await getTelegramPrice(env, telegramCatalog.stars, 'stars:unit')) === 4793.82);
  check('ده گیفت عادی آماده ثبت شدند', (await getTelegramGifts(env)).length === 10);
  check('قیمت همه گیفت‌های آماده برابر تعداد ستاره ضربدر ۵٬۰۰۰ تومان است', (await getTelegramGifts(env)).every((gift) => gift.price === gift.stars * 5000) && DEFAULT_GIFTS.every((gift) => gift.price === gift.stars * 5000));
  check('نام بوست کانال و قیمت هر چهار مدت درست ثبت شدند', telegramCatalog.boost.title === '🚀 بوست کانال' && BOOST_PLANS.map((plan) => plan.price).join(',') === '5000,30000,43000,65000' && (await telegramStartingPrice(env, telegramCatalog.boost, 'boost')) === 5000 && (await getTelegramPrice(env, telegramCatalog.boost, 'boost:n')) === 7114);
  await click(ADMIN, 'adm:tm');
  check('منوی مستقل خدمات تلگرام در مدیریت همه محصولات را نشان می‌دهد', buttons(tg, ADMIN).filter((b) => b.data.startsWith('adm:tprod:')).length === 5);
  check('نام بوست کانال در منوی مدیریت درست نمایش داده می‌شود', buttons(tg, ADMIN).some((b) => b.data === `adm:tprod:boost:${telegramCatalog.boost.category_id}` && b.text.includes('بوست کانال')));
  await click(ADMIN, `adm:tprod:stars:${telegramCatalog.stars.category_id}`);
  check('پنل قیمت اختصاصی محصول تلگرام در دسترس است', buttons(tg, ADMIN).some((b) => b.data === `adm:tprice:${telegramCatalog.stars.id}`));
  await click(telegramUser, 'm:shop');
  check('دسته خدمات تلگرام در فروشگاه موجود است', buttons(tg, telegramUser).some((b) => b.data === `cat:${telegramCatalog.stars.category_id}`));
  await click(telegramUser, `cat:${telegramCatalog.stars.category_id}`);
  check('پنج محصول در دسته تلگرام برای مشتری نمایش داده می‌شود', Object.values(telegramCatalog).every((p) => buttons(tg, telegramUser).some((b) => b.data === `prod:${p.id}`)));
  check('نام بوست کانال در فروشگاه درست نمایش داده می‌شود', buttons(tg, telegramUser).some((b) => b.data === `prod:${telegramCatalog.boost.id}` && b.text.includes('بوست کانال') && !b.text.includes('پست')));

  await click(telegramUser, `prod:${telegramCatalog.stars.id}`);
  includes('قیمت هر دانه استارز در صفحه محصول نمایش داده می‌شود', lastText(tg, telegramUser), 'قیمت هر استارز: <b>4,793.82 تومان');
  includes('حداقل خرید استارز در صفحه محصول نمایش داده می‌شود', lastText(tg, telegramUser), 'حداقل خرید ۵۰ استارز');
  await click(telegramUser, `buy:${telegramCatalog.stars.id}`);
  includes('استارز حداقل خرید ۵۰ را می‌پرسد', lastText(tg, telegramUser), 'حداقل خرید ۵۰');
  includes('قیمت هر دانه در فرم تعداد استارز نمایش داده می‌شود', lastText(tg, telegramUser), '4,793.82 تومان');
  await say(telegramUser, '0');
  includes('تعداد صفر استارز رد می‌شود', lastText(tg, telegramUser), 'بزرگ‌تر از صفر');
  await say(telegramUser, '۱');
  includes('خرید یک استارز زیر حداقل رد می‌شود', lastText(tg, telegramUser), 'حداقل خرید ۵۰');
  await say(telegramUser, '49');
  includes('تعداد کمتر از ۵۰ استارز رد می‌شود', lastText(tg, telegramUser), 'حداقل خرید ۵۰');
  await say(telegramUser, '50abc');
  includes('ورودی غیرعددی استارز رد می‌شود', lastText(tg, telegramUser), 'فقط عدد صحیح');
  await say(telegramUser, '۵۰');
  includes('گیرنده استارز انتخاب می‌شود', lastText(tg, telegramUser), 'بدون @');
  check('دکمه برای خودم در انتخاب گیرنده وجود دارد', buttons(tg, telegramUser).some((b) => b.data === `tg:self:${telegramCatalog.stars.id}`));
  await say(telegramUser, '@other_user');
  includes('یوزرنیم با @ رد می‌شود', lastText(tg, telegramUser), 'بدون @');
  await say(telegramUser, 'other_user');
  includes('فاکتور استارز قیمت نمونه ۵۰ عدد را حفظ می‌کند', lastText(tg, telegramUser), '239,691 تومان');
  includes('فاکتور استارز قیمت هر دانه و محاسبه تعداد را نشان می‌دهد', lastText(tg, telegramUser), '50 × 4,793.82 = <b>239,691 تومان');
  includes('فاکتور استارز گیرنده را نشان می‌دهد', lastText(tg, telegramUser), '@other_user');
  includes('فاکتور استارز کد پیگیری دارد', lastText(tg, telegramUser), 'کد پیگیری');
  check('فاکتور استارز تأیید، لغو و کد تخفیف دارد', ['confirm', 'cancel'].every((a) => buttons(tg, telegramUser).some((b) => b.data === `tg:${a}:${telegramCatalog.stars.id}`)) && buttons(tg, telegramUser).some((b) => b.data === `cp:${telegramCatalog.stars.id}`));
  const starsDraft = await q1('SELECT * FROM service_purchase_drafts WHERE chat_id = ? AND product_id = ?', telegramUser, telegramCatalog.stars.id);
  const starsTracking = JSON.parse(starsDraft.selection).tracking_code;
  check('کد پیگیری استارز عددی و پایدار است', /^\d{7}$/.test(starsTracking));
  await click(telegramUser, `pay:c:${telegramCatalog.stars.id}`);
  check('پرداخت پیش از تأیید فاکتور مسدود است', !(await q1('SELECT id FROM orders WHERE user_id = ? AND product_id = ?', telegramUser, telegramCatalog.stars.id)));
  await click(telegramUser, `cp:${telegramCatalog.stars.id}`);
  await say(telegramUser, 'SERVICE10');
  includes('کد تخفیف در فاکتور استارز اعمال می‌شود', lastText(tg, telegramUser), '215,722 تومان');
  check('کد پیگیری پس از تخفیف تغییر نمی‌کند', JSON.parse((await q1('SELECT selection FROM service_purchase_drafts WHERE chat_id = ? AND product_id = ?', telegramUser, telegramCatalog.stars.id)).selection).tracking_code === starsTracking);
  await click(telegramUser, `tg:confirm:${telegramCatalog.stars.id}`);
  check('پس از تأیید دکمه پرداخت ظاهر می‌شود', buttons(tg, telegramUser).some((b) => b.data === `pay:c:${telegramCatalog.stars.id}`));
  await click(telegramUser, `pay:c:${telegramCatalog.stars.id}`);
  const starsOrder = await q1('SELECT * FROM orders WHERE user_id = ? AND product_id = ? ORDER BY id DESC LIMIT 1', telegramUser, telegramCatalog.stars.id);
  const starsSelection = JSON.parse((await q1('SELECT selection FROM order_service_selections WHERE order_id = ?', starsOrder.id)).selection);
  check('سفارش استارز قیمت، تخفیف و کد پیگیری را ذخیره می‌کند', starsOrder.price === 239691 && starsOrder.total === 215722 && starsSelection.tracking_code === starsTracking && starsSelection.recipient === 'other_user' && starsSelection.quantity === 50 && starsSelection.unit_hundredths === 479382);
  await photo(telegramUser, 'TELEGRAM_RECEIPT');
  await click(ADMIN, `adm:orok:${starsOrder.id}`);
  check('خدمات تلگرام هم پس از پرداخت در انتظار تحویل می‌ماند', (await q1('SELECT status FROM orders WHERE id = ?', starsOrder.id)).status === 'paid');
  await click(ADMIN, `adm:od:${starsOrder.id}`);
  includes('مدیر مشخصات و کد پیگیری تلگرام را می‌بیند', lastText(tg, ADMIN), starsTracking);
  await click(ADMIN, `adm:ordel:${starsOrder.id}`);
  check('مدیر تحویل خدمات تلگرام را ثبت می‌کند', (await q1('SELECT status FROM orders WHERE id = ?', starsOrder.id)).status === 'delivered');

  await click(telegramUser, `buy:${telegramCatalog.stars.id}`);
  await say(telegramUser, '۵۱');
  await click(telegramUser, `tg:self:${telegramCatalog.stars.id}`);
  includes('خرید ۵۱ استارز با نرخ هر دانه محاسبه می‌شود', lastText(tg, telegramUser), '244,485 تومان');
  includes('فاکتور استارز گردشدن به تومان را نشان می‌دهد', lastText(tg, telegramUser), '51 × 4,793.82 ≈ <b>244,485 تومان');
  await click(telegramUser, `tg:confirm:${telegramCatalog.stars.id}`);
  await click(telegramUser, `pay:w:${telegramCatalog.stars.id}`);
  const walletStarsOrder = await q1('SELECT * FROM orders WHERE user_id = ? AND product_id = ? AND payment_method = ? ORDER BY id DESC LIMIT 1', telegramUser, telegramCatalog.stars.id, 'wallet');
  const walletStarsSelection = JSON.parse((await q1('SELECT selection FROM order_service_selections WHERE order_id = ?', walletStarsOrder.id)).selection);
  check('سفارش کیف‌پولی ۵۱ استارز مبلغ و مشخصات درست ذخیره می‌کند', walletStarsOrder.price === 244485 && walletStarsOrder.total === 244485 && walletStarsOrder.status === 'paid' && walletStarsSelection.quantity === 51 && walletStarsSelection.unit_hundredths === 479382);
  await click(ADMIN, `adm:ordel:${walletStarsOrder.id}`);

  await click(telegramUser, `buy:${telegramCatalog.stars.id}`);
  await say(telegramUser, '50');
  await click(telegramUser, `tg:self:${telegramCatalog.stars.id}`);
  await DB.prepare('UPDATE service_purchase_drafts SET selection = ? WHERE chat_id = ? AND product_id = ?').bind(JSON.stringify({ service_type: 'telegram', kind: 'stars', quantity: 49, recipient_type: 'self', confirmed: true }), telegramUser, telegramCatalog.stars.id).run();
  const starsOrdersBeforeInvalid = await q1('SELECT COUNT(*) AS c FROM orders WHERE user_id = ? AND product_id = ?', telegramUser, telegramCatalog.stars.id);
  await click(telegramUser, `pay:w:${telegramCatalog.stars.id}`);
  includes('پرداخت پیش‌نویس استارز زیر حداقل به فرم تعداد برمی‌گردد', lastText(tg, telegramUser), 'حداقل خرید ۵۰');
  check('پرداخت استارز زیر ۵۰ حتی با تأیید پیش‌نویس مسدود است', (await q1('SELECT COUNT(*) AS c FROM orders WHERE user_id = ? AND product_id = ?', telegramUser, telegramCatalog.stars.id)).c === starsOrdersBeforeInvalid.c);
  await click(telegramUser, `tg:cancel:${telegramCatalog.stars.id}`);

  const repeatStarsUser = 889;
  await say(repeatStarsUser, '/start');
  await click(repeatStarsUser, `buy:${telegramCatalog.stars.id}`);
  await say(repeatStarsUser, '75');
  await click(repeatStarsUser, `tg:self:${telegramCatalog.stars.id}`);
  includes('فاکتور اول استارز تعداد واردشده توسط کاربر را نشان می‌دهد', lastText(tg, repeatStarsUser), 'تعداد استارز: <b>75</b>');
  await click(repeatStarsUser, `prod:${telegramCatalog.stars.id}`);
  await click(repeatStarsUser, `buy:${telegramCatalog.stars.id}`);
  includes('خرید دوباره استارز پس از برگشت به محصول تعداد را از کاربر می‌پرسد', lastText(tg, repeatStarsUser), 'تعداد استارز مورد نظر');
  check('خرید دوباره پیش‌نویس تعداد قبلی استارز را پاک می‌کند', !(await q1('SELECT product_id FROM service_purchase_drafts WHERE chat_id = ? AND product_id = ? AND json_extract(selection, \'$.quantity\') IS NOT NULL', repeatStarsUser, telegramCatalog.stars.id)));
  await say(repeatStarsUser, '80');
  includes('پس از ورود تعداد جدید، فاکتور هنوز ساخته نمی‌شود', lastText(tg, repeatStarsUser), 'انتخاب گیرنده');
  await click(repeatStarsUser, `tg:self:${telegramCatalog.stars.id}`);
  includes('فاکتور جدید استارز فقط تعداد تازه انتخاب‌شده را نشان می‌دهد', lastText(tg, repeatStarsUser), 'تعداد استارز: <b>80</b>');
  await click(repeatStarsUser, `buy:${telegramCatalog.stars.id}`);
  includes('فشار دوباره دکمه خرید هم تعداد قبلی را خودکار استفاده نمی‌کند', lastText(tg, repeatStarsUser), 'تعداد استارز مورد نظر');
  await click(repeatStarsUser, `tg:cancel:${telegramCatalog.stars.id}`);

  await click(telegramUser, `buy:${telegramCatalog.premium.id}`);
  check('پلن‌های ۳، ۶ و ۱۲ ماه پریمیوم به‌صورت دکمه نمایش داده می‌شوند', ['3', '6', '12'].every((v) => buttons(tg, telegramUser).some((b) => b.data === `tg:plan:${telegramCatalog.premium.id}:${v}`)));
  check('قیمت هر پلن پریمیوم روی دکمه همان ماه نمایش داده می‌شود', buttons(tg, telegramUser).some((b) => b.data === `tg:plan:${telegramCatalog.premium.id}:3` && b.text.includes('3,830,000 تومان')) && buttons(tg, telegramUser).some((b) => b.data === `tg:plan:${telegramCatalog.premium.id}:6` && b.text.includes('5,109,000 تومان')) && buttons(tg, telegramUser).some((b) => b.data === `tg:plan:${telegramCatalog.premium.id}:12` && b.text.includes('9,160,000 تومان')));
  await click(telegramUser, `tg:plan:${telegramCatalog.premium.id}:3`);
  check('ماه‌های پریمیوم در انتخاب گیرنده هم دکمه‌ای هستند', ['3', '6', '12'].every((v) => buttons(tg, telegramUser).some((b) => b.data === `tg:plan:${telegramCatalog.premium.id}:${v}`)) && buttons(tg, telegramUser).some((b) => b.data === `tg:plan:${telegramCatalog.premium.id}:3` && b.text.includes('✅')));
  await click(telegramUser, `tg:plan:${telegramCatalog.premium.id}:6`);
  check('تغییر ماه در فرم گیرنده با دکمه انجام می‌شود', buttons(tg, telegramUser).some((b) => b.data === `tg:plan:${telegramCatalog.premium.id}:6` && b.text.includes('✅')));
  await click(telegramUser, `tg:self:${telegramCatalog.premium.id}`);
  includes('فاکتور پریمیوم قیمت پلن انتخاب‌شده با دکمه را نشان می‌دهد', lastText(tg, telegramUser), '5,109,000 تومان');
  check('ماه‌های پریمیوم در فاکتور هم دکمه‌ای هستند', ['3', '6', '12'].every((v) => buttons(tg, telegramUser).some((b) => b.data === `tg:plan:${telegramCatalog.premium.id}:${v}`)) && buttons(tg, telegramUser).some((b) => b.data === `tg:plan:${telegramCatalog.premium.id}:12` && b.text === '۱۲ ماه'));
  await click(telegramUser, `tg:plan:${telegramCatalog.premium.id}:12`);
  includes('تغییر به ۱۲ ماه از فاکتور مبلغ را به‌روز می‌کند', lastText(tg, telegramUser), '9,160,000 تومان');
  includes('تغییر ماه پریمیوم گیرنده انتخاب‌شده را حفظ می‌کند', lastText(tg, telegramUser), 'برای خودم');
  await click(telegramUser, `tg:plan:${telegramCatalog.premium.id}:3`);
  includes('فاکتور پریمیوم قیمت نمونه ۳ ماه را نشان می‌دهد', lastText(tg, telegramUser), '3,830,000 تومان');
  includes('فاکتور پریمیوم گیرنده خود را نشان می‌دهد', lastText(tg, telegramUser), 'برای خودم');
  await click(telegramUser, `tg:confirm:${telegramCatalog.premium.id}`);
  await click(telegramUser, `pay:w:${telegramCatalog.premium.id}`);
  const premiumOrder = await q1('SELECT * FROM orders WHERE user_id = ? AND product_id = ? ORDER BY id DESC LIMIT 1', telegramUser, telegramCatalog.premium.id);
  check('پریمیوم کیف‌پولی قیمت پلن و گیرنده خود را ذخیره می‌کند', premiumOrder.total === 3830000 && premiumOrder.status === 'paid' && JSON.parse((await q1('SELECT selection FROM order_service_selections WHERE order_id = ?', premiumOrder.id)).selection).recipient_type === 'self');
  await click(ADMIN, `adm:ordel:${premiumOrder.id}`);

  await click(telegramUser, `buy:${telegramCatalog.gift.id}`);
  check('دسته‌های عادی و مناسبتی گیفت وجود دارند', ['regular', 'seasonal'].every((v) => buttons(tg, telegramUser).some((b) => b.data === `tg:category:${telegramCatalog.gift.id}:${v}`)));
  await click(telegramUser, `tg:category:${telegramCatalog.gift.id}:seasonal`);
  includes('دسته مناسبتی خالی به‌درستی اطلاع می‌دهد', lastText(tg, telegramUser), 'مناسبتی موجود نیست');
  await click(telegramUser, `tg:back:${telegramCatalog.gift.id}`);
  await click(telegramUser, `tg:category:${telegramCatalog.gift.id}:regular`);
  check('همه ده گیفت عادی قابل انتخاب‌اند', buttons(tg, telegramUser).filter((b) => b.data.startsWith(`tg:gift:${telegramCatalog.gift.id}:`)).length === 10);
  await click(telegramUser, `tg:gift:${telegramCatalog.gift.id}:heart`);
  includes('تعداد پیش‌فرض گیفت یک است', lastText(tg, telegramUser), 'تعداد انتخاب شده: <b>1</b>');
  await click(telegramUser, `tg:q:${telegramCatalog.gift.id}:m1`);
  includes('تعداد گیفت کمتر از یک نمی‌شود', lastText(tg, telegramUser), 'تعداد انتخاب شده: <b>1</b>');
  await click(telegramUser, `tg:q:${telegramCatalog.gift.id}:p10`);
  await click(telegramUser, `tg:q:${telegramCatalog.gift.id}:m10`);
  await click(telegramUser, `tg:q:${telegramCatalog.gift.id}:p1`);
  includes('دکمه‌های کم و زیاد تعداد گیفت را تغییر می‌دهند', lastText(tg, telegramUser), 'تعداد انتخاب شده: <b>2</b>');
  await click(telegramUser, `tg:next:${telegramCatalog.gift.id}`);
  await say(telegramUser, 'gift_user');
  includes('فاکتور گیفت مبلغ تعداد را محاسبه می‌کند', lastText(tg, telegramUser), '150,000 تومان');
  includes('فاکتور گیفت گیرنده را نشان می‌دهد', lastText(tg, telegramUser), '@gift_user');
  check('وضعیت پیش‌فرض گیفت مخفی، پیام و زمان درست است', lastText(tg, telegramUser).includes('گیفت مخفی: <b>بله') && lastText(tg, telegramUser).includes('پیام گیفت: <b>خیر') && lastText(tg, telegramUser).includes('زمان ارسال: <b>آنی'));
  await click(telegramUser, `tg:hide:${telegramCatalog.gift.id}`);
  includes('گیفت مخفی قابل تغییر است', lastText(tg, telegramUser), 'گیفت مخفی: <b>خیر');
  await click(telegramUser, `tg:message:${telegramCatalog.gift.id}`);
  await say(telegramUser, 'تبریک');
  includes('پیام اختیاری گیفت در فاکتور می‌آید', lastText(tg, telegramUser), 'پیام گیفت: <b>تبریک');
  await click(telegramUser, `tg:time:${telegramCatalog.gift.id}`);
  await click(telegramUser, `tg:schedule:${telegramCatalog.gift.id}`);
  await say(telegramUser, '۱۴۰۵/۰۲/۱۵ ساعت ۱۴:۳۰');
  includes('زمان دلخواه گیفت در فاکتور می‌آید', lastText(tg, telegramUser), '۱۴۰۵/۰۲/۱۵');
  await click(telegramUser, `tg:time:${telegramCatalog.gift.id}`);
  await click(telegramUser, `tg:instant:${telegramCatalog.gift.id}`);
  includes('زمان گیفت به آنی برمی‌گردد', lastText(tg, telegramUser), 'زمان ارسال: <b>آنی');
  await click(telegramUser, `tg:confirm:${telegramCatalog.gift.id}`);
  await click(telegramUser, `pay:c:${telegramCatalog.gift.id}`);
  const giftOrder = await q1('SELECT * FROM orders WHERE user_id = ? AND product_id = ? ORDER BY id DESC LIMIT 1', telegramUser, telegramCatalog.gift.id);
  const giftSelection = JSON.parse((await q1('SELECT selection FROM order_service_selections WHERE order_id = ?', giftOrder.id)).selection);
  check('سفارش گیفت تعداد، گیرنده، مخفی و پیام را ذخیره می‌کند', giftOrder.total === 150000 && giftSelection.quantity === 2 && giftSelection.recipient === 'gift_user' && giftSelection.gift_hidden === false && giftSelection.gift_message === 'تبریک');

  await click(telegramUser, `buy:${telegramCatalog.boost.id}`);
  includes('نام صحیح بوست کانال در مسیر خرید نمایش داده می‌شود', lastText(tg, telegramUser), '🚀 بوست کانال');
  check('بوست گزینه تضمینی و بدون تضمین دارد', ['yes', 'no'].every((v) => buttons(tg, telegramUser).some((b) => b.data === `tg:mode:${telegramCatalog.boost.id}:${v}`)));
  await click(telegramUser, `tg:mode:${telegramCatalog.boost.id}:yes`);
  check('چهار مدت تضمینی بوست وجود دارد', ['1', '7', '15', '30'].every((v) => buttons(tg, telegramUser).some((b) => b.data === `tg:range:${telegramCatalog.boost.id}:${v}`)) && !buttons(tg, telegramUser).some((b) => ['12', '60'].some((v) => b.data === `tg:range:${telegramCatalog.boost.id}:${v}`)));
  check('قیمت هر مدت بوست روی دکمه همان مدت نمایش داده می‌شود', [['1', '۱ روزه', '5,000 تومان'], ['7', '۷ روزه', '30,000 تومان'], ['15', '۱۵ روزه', '43,000 تومان'], ['30', '۳۰ روزه', '65,000 تومان']].every(([key, label, price]) => buttons(tg, telegramUser).some((b) => b.data === `tg:range:${telegramCatalog.boost.id}:${key}` && b.text.includes(label) && b.text.includes(price))));
  check('محاسبه هر چهار مدت بوست برای تعداد دلخواه درست است', (await telegramQuote(env, telegramCatalog.boost, 'boost', { service_type: 'telegram', kind: 'boost', guarantee: 'yes', range: '1', quantity: 2, target: 'https://t.me/public_channel' })) === 10000 && (await telegramQuote(env, telegramCatalog.boost, 'boost', { service_type: 'telegram', kind: 'boost', guarantee: 'yes', range: '7', quantity: 2, target: 'https://t.me/public_channel' })) === 60000 && (await telegramQuote(env, telegramCatalog.boost, 'boost', { service_type: 'telegram', kind: 'boost', guarantee: 'yes', range: '15', quantity: 2, target: 'https://t.me/public_channel' })) === 86000 && (await telegramQuote(env, telegramCatalog.boost, 'boost', { service_type: 'telegram', kind: 'boost', guarantee: 'yes', range: '30', quantity: 2, target: 'https://t.me/public_channel' })) === 130000);
  await click(telegramUser, `tg:range:${telegramCatalog.boost.id}:1`);
  await say(telegramUser, '0');
  includes('بوست کمتر از یک رد می‌شود', lastText(tg, telegramUser), '۱ تا ۲۰٬۰۰۰');
  await say(telegramUser, '20001');
  includes('بوست بیشتر از ۲۰٬۰۰۰ رد می‌شود', lastText(tg, telegramUser), '۱ تا ۲۰٬۰۰۰');
  await say(telegramUser, '1abc');
  includes('تعداد غیرعددی بوست رد می‌شود', lastText(tg, telegramUser), 'عدد صحیح');
  await say(telegramUser, '1');
  await say(telegramUser, 'https://t.me/+private');
  includes('لینک دعوت خصوصی برای بوست رد می‌شود', lastText(tg, telegramUser), 'خصوصی');
  await say(telegramUser, 'https://example.com/channel');
  includes('لینک خارجی برای بوست رد می‌شود', lastText(tg, telegramUser), 'عمومی');
  await say(telegramUser, '@public_channel');
  includes('بوست قیمت نمونه ۱ عدد را نشان می‌دهد', lastText(tg, telegramUser), '5,000 تومان');
  includes('فاکتور بوست مدت جدید ۱ روزه را نشان می‌دهد', lastText(tg, telegramUser), '۱ روزه');
  check('مدت جدید بوست برای سفارش در پیش‌نویس ذخیره می‌شود', JSON.parse((await q1('SELECT selection FROM service_purchase_drafts WHERE chat_id = ? AND product_id = ?', telegramUser, telegramCatalog.boost.id)).selection).range_label === '۱ روزه');
  includes('بوست لینک کانال عمومی را نرمال می‌کند', lastText(tg, telegramUser), 'https://t.me/public_channel');
  await click(telegramUser, `tg:cancel:${telegramCatalog.boost.id}`);
  check('لغو خرید پیش‌نویس تلگرام را پاک می‌کند', !(await q1('SELECT product_id FROM service_purchase_drafts WHERE chat_id = ? AND product_id = ?', telegramUser, telegramCatalog.boost.id)));
  await click(telegramUser, `buy:${telegramCatalog.boost.id}`);
  await click(telegramUser, `tg:mode:${telegramCatalog.boost.id}:no`);
  await say(telegramUser, '۲۰٬۰۰۰');
  await say(telegramUser, 'public_channel');
  includes('حداکثر ۲۰٬۰۰۰ بوست و قیمت آن محاسبه می‌شود', lastText(tg, telegramUser), '142,280,000 تومان');
  includes('بوست بدون تضمین در فاکتور مشخص است', lastText(tg, telegramUser), 'بدون جبران ریزش (بدون تضمین)');
  await click(telegramUser, `tg:confirm:${telegramCatalog.boost.id}`);
  await click(telegramUser, `pay:c:${telegramCatalog.boost.id}`);
  const boostOrder = await q1('SELECT * FROM orders WHERE user_id = ? AND product_id = ? ORDER BY id DESC LIMIT 1', telegramUser, telegramCatalog.boost.id);
  check('سفارش بوست بدون تضمین و لینک ذخیره می‌شود', boostOrder.total === 142280000 && JSON.parse((await q1('SELECT selection FROM order_service_selections WHERE order_id = ?', boostOrder.id)).selection).target === 'https://t.me/public_channel');

  await click(telegramUser, `buy:${telegramCatalog.reaction.id}`);
  await say(telegramUser, '2');
  await say(telegramUser, 'https://t.me/public_channel');
  includes('ری‌اکشن لینک پست بدون شماره را رد می‌کند', lastText(tg, telegramUser), 'شماره پست');
  await say(telegramUser, 'https://t.me/public_channel/123?single');
  includes('ری‌اکشن لینک پست و قیمت تعداد را نشان می‌دهد', lastText(tg, telegramUser), '10,000 تومان');
  includes('ری‌اکشن پیش‌فرض ستاره است', lastText(tg, telegramUser), 'ری‌اکشن: <b>⭐');
  await click(telegramUser, `tg:emoji:${telegramCatalog.reaction.id}`);
  await say(telegramUser, '❤️');
  includes('ری‌اکشن اختیاری قابل تغییر است', lastText(tg, telegramUser), 'ری‌اکشن: <b>❤️');
  await click(telegramUser, `tg:confirm:${telegramCatalog.reaction.id}`);
  await click(telegramUser, `pay:c:${telegramCatalog.reaction.id}`);
  const reactionOrder = await q1('SELECT * FROM orders WHERE user_id = ? AND product_id = ? ORDER BY id DESC LIMIT 1', telegramUser, telegramCatalog.reaction.id);
  check('سفارش ری‌اکشن تعداد و لینک پست را ذخیره می‌کند', reactionOrder.total === 10000 && JSON.parse((await q1('SELECT selection FROM order_service_selections WHERE order_id = ?', reactionOrder.id)).selection).target === 'https://t.me/public_channel/123');

  await click(ADMIN, `adm:tprice:${telegramCatalog.premium.id}`);
  check('پنل مدیریت قیمت‌های جدید هر سه پلن پریمیوم را نشان می‌دهد', ['3,830,000 تومان', '5,109,000 تومان', '9,160,000 تومان'].every((value) => buttons(tg, ADMIN).some((b) => b.text.includes(value))));
  await click(ADMIN, `adm:pv:${telegramCatalog.premium.id}`);
  includes('نمای عمومی محصول در مدیریت قیمت جدید ۳ ماه را نشان می‌دهد', lastText(tg, ADMIN), '3,830,000 تومان');
  const premiumAdminPage = Math.ceil((await q1('SELECT COUNT(*) AS c FROM products WHERE id >= ?', telegramCatalog.premium.id)).c / 8);
  await click(ADMIN, `adm:pl:${premiumAdminPage}`);
  check('لیست عمومی محصولات در مدیریت قیمت جدید پریمیوم را نشان می‌دهد', buttons(tg, ADMIN).some((b) => b.data === `adm:pv:${telegramCatalog.premium.id}` && b.text.includes('3,830,000 تومان')));
  await click(ADMIN, `adm:tprice:${telegramCatalog.premium.id}`);
  await click(ADMIN, `adm:tpe:${telegramCatalog.premium.id}:6`);
  await say(ADMIN, '7000000');
  check('قیمت مستقل پلن ۶ ماه از پنل ذخیره می‌شود', (await getTelegramPrice(env, telegramCatalog.premium, 'premium:6')) === 7000000 && (await getTelegramPrice(env, telegramCatalog.premium, 'premium:3')) === 3830000 && (await getTelegramPrice(env, telegramCatalog.premium, 'premium:12')) === 9160000);
  await click(ADMIN, `adm:tprice:${telegramCatalog.boost.id}`);
  check('پنل مدیریت بوست چهار قیمت جدید و بدون تضمین قبلی را نشان می‌دهد', [['1', '5,000 تومان'], ['7', '30,000 تومان'], ['15', '43,000 تومان'], ['30', '65,000 تومان'], ['n', '7,114 تومان']].every(([key, price]) => buttons(tg, ADMIN).some((b) => b.data === `adm:tpe:${telegramCatalog.boost.id}:${key}` && b.text.includes(price))));
  await click(ADMIN, `adm:tpe:${telegramCatalog.boost.id}:7`);
  await say(ADMIN, '8000');
  check('قیمت مستقل مدت ۷ روز بوست از پنل ذخیره می‌شود', (await getTelegramPrice(env, telegramCatalog.boost, 'boost:7')) === 8000 && (await getTelegramPrice(env, telegramCatalog.boost, 'boost:1')) === 5000 && (await getTelegramPrice(env, telegramCatalog.boost, 'boost:15')) === 43000 && (await getTelegramPrice(env, telegramCatalog.boost, 'boost:30')) === 65000 && (await getTelegramPrice(env, telegramCatalog.boost, 'boost:n')) === 7114);
  await click(ADMIN, `adm:tga:${telegramCatalog.gift.id}`);
  await say(ADMIN, 'گیفت ویژه');
  await say(ADMIN, '75');
  await say(ADMIN, '150000');
  await say(ADMIN, '🎉');
  const seasonalGift = await q1("SELECT * FROM telegram_gifts WHERE title = 'گیفت ویژه'");
  check('مدیر می‌تواند گیفت مناسبتی اضافه کند', !!seasonalGift && seasonalGift.stars === 75 && seasonalGift.price === 150000 && seasonalGift.category === 'seasonal');
  await click(telegramUser, `buy:${telegramCatalog.gift.id}`);
  await click(telegramUser, `tg:category:${telegramCatalog.gift.id}:seasonal`);
  check('گیفت مناسبتی اضافه‌شده برای مشتری نمایش داده می‌شود', buttons(tg, telegramUser).some((b) => b.data === `tg:gift:${telegramCatalog.gift.id}:${seasonalGift.id}`));
  await click(ADMIN, `adm:tge:${telegramCatalog.gift.id}:heart:price`);
  await say(ADMIN, '80000');
  check('ویرایش قیمت گیفت قلب قیمت پایه محصول را هم به‌روز می‌کند', (await q1('SELECT price FROM products WHERE id = ?', telegramCatalog.gift.id)).price === 80000);
  await click(ADMIN, `adm:tprice:${telegramCatalog.stars.id}`);
  includes('پنل قیمت استارز قیمت هر دانه را توضیح می‌دهد', lastText(tg, ADMIN), 'قیمت هر دانه استارز');
  check('دکمه ویرایش قیمت هر استارز در پنل اختصاصی موجود است', buttons(tg, ADMIN).some((b) => b.data === `adm:tpe:${telegramCatalog.stars.id}:unit` && b.text.includes('4,793.82 تومان')));
  await click(ADMIN, `adm:tpe:${telegramCatalog.stars.id}:unit`);
  includes('مدیر قیمت هر دانه استارز را در فرم می‌بیند', lastText(tg, ADMIN), 'قیمت هر دانه استارز');
  await say(ADMIN, '0');
  includes('مدیر نمی‌تواند قیمت صفر برای استارز ثبت کند', lastText(tg, ADMIN), 'بزرگ‌تر از صفر');
  await say(ADMIN, '12.345');
  includes('قیمت استارز بیش از دو رقم اعشار رد می‌شود', lastText(tg, ADMIN), 'حداکثر دو رقم اعشار');
  await say(ADMIN, '۵٬۰۰۰٫۲۵');
  check('مدیر قیمت اعشاری هر دانه را با ارقام فارسی ذخیره می‌کند', (await getStarsUnitHundredths(env, telegramCatalog.stars)) === 500025 && (await getTelegramPrice(env, telegramCatalog.stars, 'stars:unit')) === 5000.25 && (await q1('SELECT price FROM products WHERE id = ?', telegramCatalog.stars.id)).price === 5000);
  check('قیمت استارز برای سایر خدمات تغییر نمی‌کند', (await getTelegramPrice(env, telegramCatalog.premium, 'premium:3')) === 3830000 && (await getTelegramPrice(env, telegramCatalog.boost, 'boost:1')) === 5000);
  await click(telegramUser, `buy:${telegramCatalog.stars.id}`);
  await say(telegramUser, '51');
  await click(telegramUser, `tg:self:${telegramCatalog.stars.id}`);
  includes('مبلغ تعداد دلخواه با نرخ جدید مدیر محاسبه می‌شود', lastText(tg, telegramUser), '255,013 تومان');
  await click(telegramUser, `tg:confirm:${telegramCatalog.stars.id}`);
  await click(ADMIN, `adm:pf:${telegramCatalog.stars.id}:price`);
  includes('ویرایش عمومی محصول هم قیمت هر دانه استارز را می‌پرسد', lastText(tg, ADMIN), 'قیمت هر دانه استارز');
  await say(ADMIN, '250000');
  check('قیمت هر استارز از مدیریت عمومی هم به‌صورت دانه‌ای ذخیره می‌شود', (await q1('SELECT price FROM products WHERE id = ?', telegramCatalog.stars.id)).price === 250000 && (await getStarsUnitHundredths(env, telegramCatalog.stars)) === 25000000);
  await click(telegramUser, `tg:confirm:${telegramCatalog.stars.id}`);
  includes('تغییر نرخ مدیر مبلغ پیش‌فاکتور باز را دوباره محاسبه می‌کند', lastText(tg, telegramUser), '12,750,000 تومان');
  check('پس از تغییر نرخ مدیر تأیید فاکتور قبلی دوباره لازم است', buttons(tg, telegramUser).some((b) => b.data === `tg:confirm:${telegramCatalog.stars.id}`) && !buttons(tg, telegramUser).some((b) => b.data === `pay:w:${telegramCatalog.stars.id}`));
  await click(telegramUser, `tg:confirm:${telegramCatalog.stars.id}`);
  await click(telegramUser, `pay:w:${telegramCatalog.stars.id}`);
  const editedStarsOrder = await q1('SELECT * FROM orders WHERE user_id = ? AND product_id = ? AND payment_method = ? ORDER BY id DESC LIMIT 1', telegramUser, telegramCatalog.stars.id, 'wallet');
  const editedStarsSelection = JSON.parse((await q1('SELECT selection FROM order_service_selections WHERE order_id = ?', editedStarsOrder.id)).selection);
  check('سفارش استارز نرخ جدید مدیر و تعداد دلخواه را ذخیره می‌کند', editedStarsOrder.price === 12750000 && editedStarsOrder.total === 12750000 && editedStarsSelection.quantity === 51 && editedStarsSelection.unit_hundredths === 25000000);
  await click(ADMIN, `adm:ordel:${editedStarsOrder.id}`);
  await click(ADMIN, `adm:pf:${telegramCatalog.stars.id}:price`);
  await say(ADMIN, '1234.56');
  check('ویرایش عمومی استارز هم قیمت اعشاری را دقیق ذخیره می‌کند', (await getStarsUnitHundredths(env, telegramCatalog.stars)) === 123456 && (await q1('SELECT price FROM products WHERE id = ?', telegramCatalog.stars.id)).price === 1235);

  await click(ADMIN, `adm:orok:${vpnCardOrder.id}`);
  check('VPN هم پس از تایید پرداخت در انتظار تحویل می‌ماند', (await q1('SELECT status FROM orders WHERE id = ?', vpnCardOrder.id)).status === 'paid');
  await click(ADMIN, `adm:ordel:${vpnCardOrder.id}`);
  await click(ADMIN, `adm:orok:${numberOrder.id}`);
  check('شماره مجازی هم پس از تایید پرداخت در انتظار تحویل می‌ماند', (await q1('SELECT status FROM orders WHERE id = ?', numberOrder.id)).status === 'paid');
  await click(ADMIN, `adm:ordel:${numberOrder.id}`);
  check('فیلتر انتظار تحویل فقط سفارش‌های پرداخت‌شده را نشان می‌دهد', (await q1("SELECT COUNT(*) AS c FROM orders WHERE status = 'paid'")).c >= 1);
  await click(ADMIN, 'adm:ol:delivery:1');
  includes('فیلتر تحویل دستی در مدیریت موجود است', lastText(tg, ADMIN), 'سفارش');

  const isolatedDb = await createMockD1();
  const isolatedEnv = { DB: isolatedDb };
  await isolatedDb.prepare('DROP TABLE telegram_products; DROP TABLE telegram_prices; DROP TABLE telegram_gifts;').run();
  await ensureTelegramProducts(isolatedEnv);
  const isolatedProducts = await isolatedDb.prepare('SELECT COUNT(*) AS c FROM telegram_products').first();
  check('محصولات تلگرام در دیتابیس قدیمی خودکار مهاجرت می‌شوند', isolatedProducts.c === 5);
  await ensureTelegramProducts(isolatedEnv);
  const isolatedCount = await isolatedDb.prepare('SELECT COUNT(*) AS c FROM products').first();
  check('ساخت خودکار محصولات تلگرام تکراری نیست', isolatedCount.c === 5);
  const isolatedStars = await getTelegramProduct(isolatedEnv, 'stars');
  await isolatedDb.prepare('DELETE FROM products WHERE id = ?').bind(isolatedStars.id).run();
  await isolatedDb.prepare('DELETE FROM telegram_products WHERE product_id = ?').bind(isolatedStars.id).run();
  await ensureTelegramProducts(isolatedEnv);
  check('محصول حذف‌شده تلگرام خودکار دوباره ساخته نمی‌شود', (await isolatedDb.prepare('SELECT COUNT(*) AS c FROM products').first()).c === 4);
  check('لینک عمومی و پست تلگرام اعتبارسنجی می‌شود', telegramPublicLink('t.me/public_channel') === 'https://t.me/public_channel' && telegramPublicLink('https://t.me/public_channel/123?single', true) === 'https://t.me/public_channel/123' && !telegramPublicLink('https://t.me/+private') && !telegramPublicLink('https://evil.com/channel'));
  check('یوزرنیم و تعداد فارسی به‌درستی اعتبارسنجی می‌شوند', telegramUsername('valid_user') === 'valid_user' && !telegramUsername('@valid_user') && telegramQuantity('۵۰') === 50 && telegramQuantity('50abc') === null);
  check('تعداد استارز از ۵۰ و با جداکننده فارسی پذیرفته می‌شود', STARS_MIN_QUANTITY === 50 && telegramQuantity('۱', STARS_MIN_QUANTITY) === null && telegramQuantity('۴۹', STARS_MIN_QUANTITY) === null && telegramQuantity('۵۰', STARS_MIN_QUANTITY) === 50 && telegramQuantity('۵۱', STARS_MIN_QUANTITY) === 51 && telegramQuantity('۱٬۰۰۰', STARS_MIN_QUANTITY) === 1000 && telegramQuantity('0') === null && telegramQuantity('-1') === null && telegramQuantity('1.5') === null && telegramQuantity('1e3') === null);
  check('انتخاب استارز کمتر از ۵۰ رد و ۵۰ یا بیشتر پذیرفته می‌شود', !telegramSelectionComplete('stars', { service_type: 'telegram', kind: 'stars', quantity: 1, recipient_type: 'self' }) && !telegramSelectionComplete('stars', { service_type: 'telegram', kind: 'stars', quantity: 49, recipient_type: 'self' }) && telegramSelectionComplete('stars', { service_type: 'telegram', kind: 'stars', quantity: 50, recipient_type: 'self' }) && telegramSelectionComplete('stars', { service_type: 'telegram', kind: 'stars', quantity: 51, recipient_type: 'self' }));
  check('قیمت هر استارز ارقام فارسی، جداکننده و اعشار را می‌پذیرد', parseStarsUnitPrice('4,793.82') === 479382 && parseStarsUnitPrice('۴٬۷۹۳٫۸۲') === 479382 && parseStarsUnitPrice('4.793,82') === 479382 && parseStarsUnitPrice('5000') === 500000 && parseStarsUnitPrice('0.01') === 1);
  check('قیمت استارز منفی، صفر، غیرعددی و بیش از دو رقم اعشار رد می‌شود', [null, '', '0', '-1', '1.234', '5000abc', '90071992547409.92'].every((v) => parseStarsUnitPrice(v) === null));
  check('قیمت هر استارز بدون از دست دادن اعشار نمایش داده می‌شود', starsUnitMoney(479382) === '4,793.82 تومان' && starsUnitMoney(500025) === '5,000.25 تومان' && starsUnitMoney(1) === '0.01 تومان' && starsUnitMoney(500000) === '5,000 تومان');
  check('محاسبه استارز برای تعداد مجاز و گردشدن به تومان درست است', starsTotal(1, 479382) === null && starsTotal(49, 479382) === null && starsTotal(50, 479382) === 239691 && starsTotal(51, 479382) === 244485 && starsTotal(100, 1) === 1 && starsTotal(Number.MAX_SAFE_INTEGER, 479382) === null);
  check('فرمول سفارش قدیمی زیر ۵۰ همچنان قابل نمایش است', telegramSelectionText({ service_type: 'telegram', kind: 'stars', quantity: 1, unit_hundredths: 479382 }).includes('1 × 4,793.82'));
  check('توضیح پیش‌فرض قدیمی استارز اصلاح و توضیح سفارشی حفظ می‌شود', starsProductDescription('خرید استارز تلگرام برای خودتان یا کاربر دیگر؛ هر تعداد دلخواه از ۱ عدد.') === TELEGRAM_KINDS.stars.description && starsProductDescription('توضیح سفارشی مدیر') === 'توضیح سفارشی مدیر');

  const legacyDb = await createMockD1();
  const legacyEnv = { DB: legacyDb };
  await legacyDb.prepare('INSERT INTO categories (title, created_at) VALUES (?, ?)').bind('خدمات تلگرام', serviceNow).run();
  const legacyCategory = await legacyDb.prepare('SELECT id FROM categories WHERE title = ?').bind('خدمات تلگرام').first();
  await legacyDb.prepare('INSERT INTO products (category_id, title, description, price, created_at) VALUES (?, ?, ?, ?, ?)').bind(legacyCategory.id, '⭐ استارز', 'خرید استارز تلگرام برای خودتان یا کاربر دیگر؛ هر تعداد دلخواه از ۱ عدد.', 239691, serviceNow).run();
  const legacyStars = await legacyDb.prepare('SELECT * FROM products WHERE title = ?').bind('⭐ استارز').first();
  await legacyDb.prepare('INSERT INTO telegram_products (product_id, kind) VALUES (?, ?)').bind(legacyStars.id, 'stars').run();
  await legacyDb.prepare('INSERT INTO settings (key, value) VALUES (?, ?)').bind('telegram_catalog_seeded', '1').run();
  await ensureTelegramProducts(legacyEnv);
  const migratedStars = await getTelegramProduct(legacyEnv, 'stars');
  check('قیمت بسته ۵۰تایی موجود به قیمت دقیق هر دانه مهاجرت می‌کند', migratedStars.price === 4794 && (await getStarsUnitHundredths(legacyEnv, migratedStars)) === 479382 && (await telegramStartingPrice(legacyEnv, migratedStars, 'stars')) === 4793.82);
  check('مهاجرت قیمت استارز قیمت قبلی ۵۰ عدد را حفظ می‌کند', (await telegramQuote(legacyEnv, migratedStars, 'stars', { service_type: 'telegram', kind: 'stars', quantity: 50, recipient_type: 'self' })) === 239691);
  check('مهاجرت توضیح پیش‌فرض استارز حداقل ۵۰ را اصلاح می‌کند', migratedStars.description === TELEGRAM_KINDS.stars.description);
  check('خرید زیر حداقل در دیتابیس قدیمی هم مسدود است', (await telegramQuote(legacyEnv, migratedStars, 'stars', { service_type: 'telegram', kind: 'stars', quantity: 49, recipient_type: 'self' })) === null);
  await ensureTelegramProducts(legacyEnv);
  check('مهاجرت قیمت استارز تکراری نیست', (await getStarsUnitHundredths(legacyEnv, migratedStars)) === 479382 && (await getTelegramProduct(legacyEnv, 'stars')).price === 4794);
  await legacyDb.prepare('DELETE FROM telegram_prices WHERE product_id = ?').bind(legacyStars.id).run();
  await legacyDb.prepare('DELETE FROM settings WHERE key = ?').bind(`telegram_stars_unit_migrated:${legacyStars.id}`).run();
  await legacyDb.prepare('UPDATE products SET price = ? WHERE id = ?').bind(250000, legacyStars.id).run();
  await ensureTelegramProducts(legacyEnv);
  check('قیمت سفارشی قدیمی ۵۰تایی مدیر هم به نرخ دانه‌ای تبدیل می‌شود', (await getStarsUnitHundredths(legacyEnv, await getTelegramProduct(legacyEnv, 'stars'))) === 500000 && (await getTelegramProduct(legacyEnv, 'stars')).price === 5000);
  await legacyDb.prepare('INSERT INTO products (category_id, title, price, created_at) VALUES (?, ?, ?, ?)').bind(legacyCategory.id, 'Telegram Stars Custom', 7000, serviceNow).run();
  const customStars = await legacyDb.prepare('SELECT * FROM products WHERE title = ?').bind('Telegram Stars Custom').first();
  check('قیمت محصول سفارشی استارز که ثبت نشده، به‌اشتباه بر ۵۰ تقسیم نمی‌شود', (await getStarsUnitHundredths(legacyEnv, customStars)) === 700000);
  await legacyDb.prepare('UPDATE products SET price = ? WHERE id = ?').bind(8000, legacyStars.id).run();
  check('تغییر مستقیم قیمت پایه محصول هم با نرخ دانه‌ای همگام می‌شود', (await getStarsUnitHundredths(legacyEnv, migratedStars)) === 800000);

  const premiumDb = await createMockD1();
  const premiumEnv = { DB: premiumDb };
  await ensureTelegramProducts(premiumEnv);
  const oldPremium = await getTelegramProduct(premiumEnv, 'premium');
  const premiumMarker = `telegram_premium_prices_migrated:${oldPremium.id}`;
  await premiumDb.prepare('DELETE FROM settings WHERE key = ?').bind(premiumMarker).run();
  await premiumDb.prepare('UPDATE products SET price = ? WHERE id = ?').bind(3861343, oldPremium.id).run();
  await ensureTelegramProducts(premiumEnv);
  check('قیمت پایه قدیمی پریمیوم در دیتابیس موجود به ۳ ماه جدید مهاجرت می‌کند', (await getTelegramProduct(premiumEnv, 'premium')).price === 3830000 && (await getTelegramPrice(premiumEnv, { ...oldPremium, price: 3861343 }, 'premium:3')) === 3830000);
  check('پلن‌های ۶ و ۱۲ ماه بدون قیمت اختصاصی از پیش‌فرض جدید استفاده می‌کنند', (await getTelegramPrice(premiumEnv, oldPremium, 'premium:6')) === 5109000 && (await getTelegramPrice(premiumEnv, oldPremium, 'premium:12')) === 9160000 && (await premiumDb.prepare('SELECT COUNT(*) AS c FROM telegram_prices WHERE product_id = ?').bind(oldPremium.id).first()).c === 0);
  await ensureTelegramProducts(premiumEnv);
  check('مهاجرت قیمت‌های پریمیوم تکراری نیست', (await getTelegramProduct(premiumEnv, 'premium')).price === 3830000 && (await premiumDb.prepare('SELECT value FROM settings WHERE key = ?').bind(premiumMarker).first()).value === '1');

  await premiumDb.prepare('DELETE FROM settings WHERE key = ?').bind(premiumMarker).run();
  await premiumDb.prepare('UPDATE products SET price = ? WHERE id = ?').bind(3861343, oldPremium.id).run();
  await premiumDb.prepare("INSERT INTO telegram_prices (product_id, option_key, price) VALUES (?, 'premium:3', 3861343), (?, 'premium:6', 7722686), (?, 'premium:12', 15445372)").bind(oldPremium.id, oldPremium.id, oldPremium.id).run();
  await getTelegramPrice(premiumEnv, oldPremium, 'premium:6');
  const migratedPremiumRows = (await premiumDb.prepare('SELECT option_key, price FROM telegram_prices WHERE product_id = ? ORDER BY option_key').bind(oldPremium.id).all()).results;
  check('قیمت‌های ذخیره‌شده قدیمی هر سه پلن در اولین خواندن اصلاح می‌شوند', migratedPremiumRows.length === 3 && migratedPremiumRows.every((row) => row.price === ({ 'premium:3': 3830000, 'premium:6': 5109000, 'premium:12': 9160000 })[row.option_key]) && (await getTelegramProduct(premiumEnv, 'premium')).price === 3830000);
  await saveTelegramPrice(premiumEnv, oldPremium, 'premium:6', 7722686);
  await saveTelegramPrice(premiumEnv, oldPremium, 'premium:3', 3861343);
  await ensureTelegramProducts(premiumEnv);
  check('قیمت قدیمی که مدیر پس از مهاجرت ثبت می‌کند دوباره تغییر نمی‌کند', (await getTelegramPrice(premiumEnv, oldPremium, 'premium:6')) === 7722686 && (await getTelegramPrice(premiumEnv, oldPremium, 'premium:3')) === 3861343 && (await getTelegramProduct(premiumEnv, 'premium')).price === 3861343 && (await getTelegramPrice(premiumEnv, oldPremium, 'premium:12')) === 9160000);

  await premiumDb.prepare('DELETE FROM settings WHERE key = ?').bind(premiumMarker).run();
  await premiumDb.prepare('UPDATE products SET price = ? WHERE id = ?').bind(4200000, oldPremium.id).run();
  await premiumDb.prepare("UPDATE telegram_prices SET price = CASE option_key WHEN 'premium:3' THEN 4200000 WHEN 'premium:6' THEN 7722686 ELSE 10000000 END WHERE product_id = ?").bind(oldPremium.id).run();
  await ensureTelegramProducts(premiumEnv);
  check('مهاجرت قیمت سفارشی مستقل ۳ و ۱۲ ماه را حفظ می‌کند', (await getTelegramProduct(premiumEnv, 'premium')).price === 4200000 && (await getTelegramPrice(premiumEnv, oldPremium, 'premium:3')) === 4200000 && (await getTelegramPrice(premiumEnv, oldPremium, 'premium:6')) === 5109000 && (await getTelegramPrice(premiumEnv, oldPremium, 'premium:12')) === 10000000);
  await premiumDb.prepare('DELETE FROM settings WHERE key = ?').bind(premiumMarker).run();
  await premiumDb.prepare('UPDATE products SET price = ? WHERE id = ?').bind(4300000, oldPremium.id).run();
  await premiumDb.prepare("UPDATE telegram_prices SET price = 3861343 WHERE product_id = ? AND option_key = 'premium:3'").bind(oldPremium.id).run();
  await ensureTelegramProducts(premiumEnv);
  const customBaseWon = (await getTelegramPrice(premiumEnv, oldPremium, 'premium:3')) === 4300000 && (await getTelegramProduct(premiumEnv, 'premium')).price === 4300000;
  await premiumDb.prepare('DELETE FROM settings WHERE key = ?').bind(premiumMarker).run();
  await premiumDb.prepare('UPDATE products SET price = ? WHERE id = ?').bind(3861343, oldPremium.id).run();
  await premiumDb.prepare("UPDATE telegram_prices SET price = 4400000 WHERE product_id = ? AND option_key = 'premium:3'").bind(oldPremium.id).run();
  await ensureTelegramProducts(premiumEnv);
  check('اگر قیمت پایه و رکورد ۳ ماه متفاوت باشند، قیمت سفارشی بر پیش‌فرض قدیمی اولویت دارد', customBaseWon && (await getTelegramPrice(premiumEnv, oldPremium, 'premium:3')) === 4400000 && (await getTelegramProduct(premiumEnv, 'premium')).price === 4400000);
  await premiumDb.prepare('DELETE FROM telegram_prices WHERE product_id = ?').bind(oldPremium.id).run();
  await premiumDb.prepare('DELETE FROM settings WHERE key = ?').bind(premiumMarker).run();
  await premiumDb.prepare('UPDATE products SET price = ? WHERE id = ?').bind(4500000, oldPremium.id).run();
  await ensureTelegramProducts(premiumEnv);
  check('قیمت پایه سفارشی ۳ ماه بدون رکورد اختصاصی حفظ می‌شود', (await getTelegramPrice(premiumEnv, oldPremium, 'premium:3')) === 4500000 && (await getTelegramPrice(premiumEnv, oldPremium, 'premium:6')) === 5109000);
  await saveTelegramPrice(premiumEnv, oldPremium, 'premium:3', 4600000);
  check('ویرایش مستقل ۳ ماه قیمت پایه را همگام می‌کند', (await getTelegramProduct(premiumEnv, 'premium')).price === 4600000 && (await getTelegramPrice(premiumEnv, oldPremium, 'premium:3')) === 4600000 && (await getTelegramPrice(premiumEnv, oldPremium, 'premium:12')) === 9160000);

  await premiumDb.prepare('DELETE FROM telegram_prices WHERE product_id = ?').bind(oldPremium.id).run();
  await premiumDb.prepare('DELETE FROM settings WHERE key IN (?, ?)').bind(premiumMarker, 'telegram_catalog_seeded').run();
  await premiumDb.prepare('UPDATE products SET price = ? WHERE id = ?').bind(3861343, oldPremium.id).run();
  await ensureTelegramProducts(premiumEnv);
  check('مهاجرت پریمیوم در دیتابیس بدون نشانه کاتالوگ هم اعمال می‌شود', (await getTelegramProduct(premiumEnv, 'premium')).price === 3830000 && (await getTelegramPrice(premiumEnv, oldPremium, 'premium:6')) === 5109000 && (await getTelegramPrice(premiumEnv, oldPremium, 'premium:12')) === 9160000);

  const catalogDb = await createMockD1();
  const catalogEnv = { DB: catalogDb };
  await ensureTelegramProducts(catalogEnv);
  const oldBoost = await getTelegramProduct(catalogEnv, 'boost');
  const oldGift = await getTelegramProduct(catalogEnv, 'gift');
  const boostMarker = `telegram_boost_catalog_migrated:${oldBoost.id}`;
  const giftBaseMarker = `telegram_gift_base_migrated:${oldGift.id}`;
  const giftMarker = 'telegram_gift_prices_5000_migrated';
  await catalogDb.prepare('DELETE FROM settings WHERE key IN (?, ?, ?)').bind(boostMarker, giftBaseMarker, giftMarker).run();
  await catalogDb.prepare('UPDATE products SET title = ?, price = ? WHERE id = ?').bind('🚀 پست تلگرام', 7114, oldBoost.id).run();
  await catalogDb.prepare('UPDATE products SET price = ? WHERE id = ?').bind(73143, oldGift.id).run();
  const oldGiftPrices = { heart: 73143, gift: 121905, rose: 121905, cake: 243810, flower: 243810, bottle: 243810, rocket: 243810, cup: 487620, ring: 487620, diamond: 487620 };
  for (const [id, price] of Object.entries(oldGiftPrices)) await catalogDb.prepare('UPDATE telegram_gifts SET price = ? WHERE id = ?').bind(price, id).run();
  await catalogDb.prepare("INSERT INTO telegram_prices (product_id, option_key, price) VALUES (?, 'boost:1', 7114), (?, 'boost:12', 9000), (?, 'boost:30', 7114), (?, 'boost:60', 7114), (?, 'boost:n', 7114)").bind(oldBoost.id, oldBoost.id, oldBoost.id, oldBoost.id, oldBoost.id).run();
  await catalogDb.prepare('INSERT INTO service_purchase_drafts (chat_id, product_id, service_type, selection, updated_at) VALUES (?, ?, ?, ?, ?)').bind(890, oldBoost.id, 'telegram', JSON.stringify({ service_type: 'telegram', kind: 'boost', guarantee: 'yes', range: '30', quantity: 2, target: 'https://t.me/public_channel', confirmed: true, tracking_code: '1234567' }), serviceNow).run();
  await catalogDb.prepare("INSERT INTO orders (user_id, product_id, product_title, price, total, status, created_at) VALUES (?, ?, ?, ?, ?, 'paid', ?)").bind(890, oldBoost.id, '🚀 پست تلگرام', 7114, 7114, serviceNow).run();
  const oldBoostOrder = await catalogDb.prepare('SELECT id FROM orders WHERE user_id = ? AND product_id = ?').bind(890, oldBoost.id).first();
  await catalogDb.prepare('INSERT INTO order_service_selections (order_id, service_type, selection, created_at) VALUES (?, ?, ?, ?)').bind(oldBoostOrder.id, 'telegram', JSON.stringify({ service_type: 'telegram', kind: 'boost', guarantee: 'yes', range: '1', quantity: 1, target: 'https://t.me/public_channel' }), serviceNow).run();
  await ensureTelegramProducts(catalogEnv);
  const migratedBoost = await catalogDb.prepare('SELECT title, price FROM products WHERE id = ?').bind(oldBoost.id).first();
  check('نام و قیمت پایه قدیمی بوست کانال در دیتابیس موجود اصلاح می‌شود', migratedBoost.title === '🚀 بوست کانال' && migratedBoost.price === 5000 && (await getTelegramPrice(catalogEnv, oldBoost, 'boost:1')) === 5000);
  check('قیمت‌های ذخیره‌شده قدیمی و پیش‌فرض‌های جدید بوست درست مهاجرت می‌کنند', (await getTelegramPrice(catalogEnv, oldBoost, 'boost:7')) === 30000 && (await getTelegramPrice(catalogEnv, oldBoost, 'boost:15')) === 43000 && (await getTelegramPrice(catalogEnv, oldBoost, 'boost:30')) === 65000 && (await getTelegramPrice(catalogEnv, oldBoost, 'boost:n')) === 7114 && (await catalogDb.prepare("SELECT price FROM telegram_prices WHERE product_id = ? AND option_key = 'boost:12'").bind(oldBoost.id).first()).price === 9000);
  const oldBoostDraft = JSON.parse((await catalogDb.prepare('SELECT selection FROM service_purchase_drafts WHERE chat_id = ? AND product_id = ?').bind(890, oldBoost.id).first()).selection);
  check('پیش‌نویس بوست با مدت قدیمی مجبور به انتخاب مدت جدید می‌شود', oldBoostDraft.guarantee === 'yes' && oldBoostDraft.range === null && oldBoostDraft.quantity === null && oldBoostDraft.target === null && oldBoostDraft.stage === 'range' && oldBoostDraft.confirmed === 0);
  check('قیمت‌های قدیمی همه گیفت‌ها و قیمت پایه قلب مهاجرت می‌کنند', (await getTelegramGifts(catalogEnv)).every((gift) => gift.price === gift.stars * 5000) && (await getTelegramProduct(catalogEnv, 'gift')).price === 75000 && (await getTelegramGift(catalogEnv, 'heart')).price === 75000);
  check('نام‌های قدیمی بوست اصلاح و نام سفارشی حفظ می‌شود', boostProductTitle('پست کانال') === '🚀 بوست کانال' && boostProductTitle('🚀 پست تلگرام') === '🚀 بوست کانال' && boostProductTitle('بوست اختصاصی') === 'بوست اختصاصی');
  const historicalBoostSelection = JSON.parse((await catalogDb.prepare('SELECT selection FROM order_service_selections WHERE order_id = ?').bind(oldBoostOrder.id).first()).selection);
  check('سفارش قدیمی بوست برچسب قدیمی و سفارش جدید برچسب جدید را حفظ می‌کند', historicalBoostSelection.range_label === '۱ تا ۳ روز' && telegramSelectionText(historicalBoostSelection).includes('۱ تا ۳ روز') && telegramSelectionText({ service_type: 'telegram', kind: 'boost', guarantee: 'yes', range: '12', quantity: 1 }).includes('۱۲ تا ۳۰ روز') && telegramSelectionText({ service_type: 'telegram', kind: 'boost', guarantee: 'yes', range: '1', quantity: 1 }).includes('۱ روزه'));

  await catalogDb.prepare('DELETE FROM settings WHERE key IN (?, ?, ?)').bind(boostMarker, giftBaseMarker, giftMarker).run();
  await catalogDb.prepare('UPDATE products SET title = ?, price = ? WHERE id = ?').bind('بوست اختصاصی', 9000, oldBoost.id).run();
  await catalogDb.prepare("UPDATE telegram_prices SET price = CASE option_key WHEN 'boost:1' THEN 9000 WHEN 'boost:30' THEN 70000 ELSE price END WHERE product_id = ?").bind(oldBoost.id).run();
  await catalogDb.prepare("INSERT INTO telegram_prices (product_id, option_key, price) VALUES (?, 'boost:7', 33000), (?, 'boost:15', 44000)").bind(oldBoost.id, oldBoost.id).run();
  await catalogDb.prepare('UPDATE telegram_gifts SET price = ? WHERE id = ?').bind(80000, 'heart').run();
  await catalogDb.prepare('UPDATE telegram_gifts SET price = ? WHERE id = ?').bind(130000, 'rose').run();
  await catalogDb.prepare('UPDATE products SET price = ? WHERE id = ?').bind(80000, oldGift.id).run();
  await ensureTelegramProducts(catalogEnv);
  check('مهاجرت نام و قیمت‌های سفارشی بوست را حفظ می‌کند', (await getTelegramProduct(catalogEnv, 'boost')).title === 'بوست اختصاصی' && (await getTelegramPrice(catalogEnv, oldBoost, 'boost:1')) === 9000 && (await getTelegramPrice(catalogEnv, oldBoost, 'boost:7')) === 33000 && (await getTelegramPrice(catalogEnv, oldBoost, 'boost:15')) === 44000 && (await getTelegramPrice(catalogEnv, oldBoost, 'boost:30')) === 70000);
  check('مهاجرت قیمت‌های سفارشی گیفت و قیمت پایه قلب را حفظ می‌کند', (await getTelegramGift(catalogEnv, 'heart')).price === 80000 && (await getTelegramGift(catalogEnv, 'rose')).price === 130000 && (await getTelegramGift(catalogEnv, 'gift')).price === 125000 && (await getTelegramProduct(catalogEnv, 'gift')).price === 80000);
  await saveTelegramPrice(catalogEnv, oldBoost, 'boost:1', 7114);
  await saveTelegramGiftField(catalogEnv, 'heart', 'price', 73143);
  await ensureTelegramProducts(catalogEnv);
  check('قیمت قدیمی که مدیر پس از مهاجرت برای بوست یا گیفت ثبت می‌کند حفظ می‌شود', (await getTelegramPrice(catalogEnv, oldBoost, 'boost:1')) === 7114 && (await getTelegramProduct(catalogEnv, 'boost')).price === 7114 && (await getTelegramGift(catalogEnv, 'heart')).price === 73143 && (await getTelegramProduct(catalogEnv, 'gift')).price === 73143);

  // ═══════════════════════════════════════════════════════════
  console.log('\n▶ ۳۴) صف تحویل اختصاصی سفارش و ارسال فقط پس از تأیید مدیر');
  const queueUser = 881;
  const otherQueueUser = 882;
  await say(queueUser, '/start');
  await say(otherQueueUser, '/start');
  await DB.prepare('UPDATE users SET balance = ? WHERE id = ?').bind(100000, otherQueueUser).run();
  const queueCategory = await addServiceCategory('دسته تحویل تست');
  await DB.prepare('INSERT INTO products (category_id, title, description, price, file_file_id, file_type, delivery_text, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)')
    .bind(queueCategory.id, 'تحویل اختصاصی تست', 'آزمایش صف سفارش', 12000, 'QUEUE_PRODUCT_FILE', 'document', 'QUEUE_PRODUCT_TEXT', serviceNow).run();
  const queueProduct = await q1('SELECT * FROM products WHERE title = ?', 'تحویل اختصاصی تست');
  await click(queueUser, `buy:${queueProduct.id}`);
  await click(queueUser, `pay:c:${queueProduct.id}`);
  const queueOrder = await q1('SELECT * FROM orders WHERE user_id = ? AND product_id = ? ORDER BY id DESC LIMIT 1', queueUser, queueProduct.id);
  await click(ADMIN, `adm:od:${queueOrder.id}`);
  check('مدیر می‌تواند پس از ثبت سفارش و پیش از پرداخت محتوا اضافه کند', buttons(tg, ADMIN).some((b) => b.data === `adm:oqadd:${queueOrder.id}` && b.text.includes('فایل')));
  await click(queueUser, `adm:oqadd:${queueOrder.id}`);
  check('کاربر عادی نمی‌تواند صف تحویل سفارش را باز کند', (await q1('SELECT state FROM sessions WHERE chat_id = ?', queueUser)).state !== 'order_delivery' && (await getOrderDeliveryItems(env, queueOrder.id)).length === 0);
  await click(ADMIN, `adm:oqadd:${queueOrder.id}`);
  includes('فرم صف تحویل تأکید می‌کند تا تحویل چیزی ارسال نمی‌شود', lastText(tg, ADMIN), 'تا زدن دکمه');
  await say(ADMIN, 'QUEUE_SECRET_<&>');
  await doc(ADMIN, 'QUEUE_DOC_A', 'a.zip', { caption: 'QUEUE_CAPTION_A' });
  await photo(ADMIN, 'QUEUE_PHOTO', { caption: 'QUEUE_PHOTO_CAPTION' });
  await doc(ADMIN, 'QUEUE_DOC_B', 'b.zip');
  await send(ADMIN, { audio: { file_id: 'QUEUE_AUDIO', file_name: 'a.mp3', duration: 10 } });
  await send(ADMIN, { voice: { file_id: 'QUEUE_VOICE', duration: 5 } });
  await send(ADMIN, { animation: { file_id: 'QUEUE_ANIMATION', file_name: 'a.gif' } });
  await send(ADMIN, { sticker: { file_id: 'QUEUE_STICKER' } });
  await send(ADMIN, { message_id: 900001, text: 'QUEUE_DUP' });
  await send(ADMIN, { message_id: 900001, text: 'QUEUE_DUP' });
  await say(ADMIN, 'QUEUE_DELETE');
  const staged = await getOrderDeliveryItems(env, queueOrder.id);
  check('چند متن و فایل در صف همان سفارش ذخیره می‌شوند و پیام تکراری یک‌بار ثبت می‌شود', staged.length === 10 && staged.filter((item) => item.content.text === 'QUEUE_DUP').length === 1 && staged.every((item) => !item.sent_at), JSON.stringify(staged));
  check('محتوای فایل و کپشن در صف حفظ می‌شود', staged.some((item) => item.kind === 'document' && item.content.file_id === 'QUEUE_DOC_A' && item.content.file_name === 'a.zip' && item.content.caption === 'QUEUE_CAPTION_A') && staged.some((item) => item.kind === 'photo' && item.content.file_id === 'QUEUE_PHOTO'));
  check('رسانه‌های صوتی، ویدیویی و استیکر در صف پشتیبانی می‌شوند', ['audio', 'voice', 'animation', 'sticker'].every((kind) => staged.some((item) => item.kind === kind)));
  check('هیچ محتوای صف قبل از تحویل برای مشتری ارسال نمی‌شود', !textsTo(tg, queueUser).join('\n').includes('QUEUE_SECRET') && !findCall(tg, 'sendDocument', (p) => String(p.chat_id) === String(queueUser) && p.document === 'QUEUE_DOC_A').length && !findCall(tg, 'sendPhoto', (p) => String(p.chat_id) === String(queueUser) && p.photo === 'QUEUE_PHOTO').length);
  await click(ADMIN, `adm:oq:${queueOrder.id}:1`);
  check('فهرست صف تحویل صفحه‌بندی می‌شود', buttons(tg, ADMIN).some((b) => b.data === `adm:oq:${queueOrder.id}:2`));
  const queuedDoc = staged.find((item) => item.content.file_id === 'QUEUE_DOC_A');
  await click(ADMIN, `adm:oqp:${queueOrder.id}:${queuedDoc.id}`);
  check('پیش‌نمایش فایل فقط برای مدیر ارسال می‌شود', findCall(tg, 'sendDocument', (p) => String(p.chat_id) === String(ADMIN) && p.document === 'QUEUE_DOC_A').length === 1 && !findCall(tg, 'sendDocument', (p) => String(p.chat_id) === String(queueUser) && p.document === 'QUEUE_DOC_A').length);
  const removable = staged.find((item) => item.content.text === 'QUEUE_DELETE');
  await say(ADMIN, '/start');
  const slashContent = (await getOrderDeliveryItems(env, queueOrder.id)).find((item) => item.content.text === '/start');
  if (slashContent) await click(ADMIN, `adm:oqdel:${queueOrder.id}:${slashContent.id}`);
  await click(ADMIN, `adm:oqdel:${queueOrder.id}:${removable.id}`);
  check('مدیر می‌تواند محتوای ارسال‌نشده و متن شبیه دستور را از صف حذف کند', !!slashContent && (await getOrderDeliveryItems(env, queueOrder.id)).length === 9 && !(await getOrderDeliveryItems(env, queueOrder.id)).some((item) => item.id === removable.id));
  await send(ADMIN, {});
  includes('پیام نامعتبر در حالت صف هشدار می‌دهد', lastText(tg, ADMIN), 'متن یا فایل معتبر');

  await click(otherQueueUser, `buy:${queueProduct.id}`);
  await click(otherQueueUser, `pay:w:${queueProduct.id}`);
  const otherQueueOrder = await q1('SELECT * FROM orders WHERE user_id = ? AND product_id = ? ORDER BY id DESC LIMIT 1', otherQueueUser, queueProduct.id);
  await click(ADMIN, `adm:oqadd:${otherQueueOrder.id}`);
  await say(ADMIN, 'QUEUE_OTHER');
  check('محتوای دو سفارش جداگانه ذخیره می‌شود', (await getOrderDeliveryItems(env, queueOrder.id)).length === 9 && (await getOrderDeliveryItems(env, otherQueueOrder.id)).length === 1);
  await click(ADMIN, `adm:oqdone:${otherQueueOrder.id}`);
  check('پایان افزودن محتوا سشن مدیر را می‌بندد و سفارش را تحویل نمی‌دهد', !(await q1('SELECT state FROM sessions WHERE chat_id = ?', ADMIN)) && (await q1('SELECT status FROM orders WHERE id = ?', otherQueueOrder.id)).status === 'paid');
  await photo(queueUser, 'QUEUE_RECEIPT');
  await click(ADMIN, `adm:orok:${queueOrder.id}`);
  check('تایید پرداخت محتوای صف را برای مشتری ارسال نمی‌کند', (await q1('SELECT status FROM orders WHERE id = ?', queueOrder.id)).status === 'paid' && !textsTo(tg, queueUser).join('\n').includes('QUEUE_SECRET'));
  await click(ADMIN, `adm:oqadd:${queueOrder.id}`);
  await say(ADMIN, 'QUEUE_AFTER_PAID');
  await say(ADMIN, '/done');
  check('پس از پرداخت هم می‌توان محتوا به سفارش اضافه کرد', (await getOrderDeliveryItems(env, queueOrder.id)).length === 10);

  const originalDocument = tg.sendDocument;
  let failQueueDocument = true;
  tg.sendDocument = async (chat, file, opts = {}) => {
    if (String(chat) === String(queueUser) && file === 'QUEUE_DOC_B' && failQueueDocument) {
      failQueueDocument = false;
      tg.calls.push({ method: 'sendDocument', payload: { chat_id: chat, document: file, ...opts } });
      return { ok: false, description: 'simulated queue failure' };
    }
    return originalDocument(chat, file, opts);
  };
  await click(ADMIN, `adm:ordel:${queueOrder.id}`);
  const failedQueue = await getOrderDeliveryItems(env, queueOrder.id);
  check('خطای یک فایل سفارش را باز نگه می‌دارد و موارد موفق ثبت می‌شوند', (await q1('SELECT status, commission_paid FROM orders WHERE id = ?', queueOrder.id)).status === 'paid' && failedQueue.find((item) => item.content.file_id === 'QUEUE_DOC_A').sent_at && !failedQueue.find((item) => item.content.file_id === 'QUEUE_DOC_B').sent_at && (await q1('SELECT commission_paid FROM orders WHERE id = ?', queueOrder.id)).commission_paid === 0);
  check('در خطای تحویل پیام نهایی و فایل محصول پیش از تکمیل صف ارسال نمی‌شود', !textsTo(tg, queueUser).join('\n').includes('سفارش شما تحویل داده شد') && !findCall(tg, 'sendDocument', (p) => String(p.chat_id) === String(queueUser) && p.document === 'QUEUE_PRODUCT_FILE').length);
  await click(ADMIN, `adm:ordel:${queueOrder.id}`);
  tg.sendDocument = originalDocument;
  const deliveredQueue = await getOrderDeliveryItems(env, queueOrder.id);
  check('تلاش دوباره فقط موارد ناموفق را دوباره می‌فرستد و سفارش را می‌بندد', (await q1('SELECT status FROM orders WHERE id = ?', queueOrder.id)).status === 'delivered' && deliveredQueue.every((item) => item.sent_at) && findCall(tg, 'sendDocument', (p) => String(p.chat_id) === String(queueUser) && p.document === 'QUEUE_DOC_A').length === 1);
  check('همه فایل‌های اختصاصی و پیش‌فرض محصول پس از تحویل برای مشتری ارسال می‌شوند', ['QUEUE_DOC_A', 'QUEUE_DOC_B', 'QUEUE_PRODUCT_FILE'].every((file) => findCall(tg, 'sendDocument', (p) => String(p.chat_id) === String(queueUser) && p.document === file).length > 0) && textsTo(tg, queueUser).join('\n').includes('QUEUE_PRODUCT_TEXT'));
  check('متن و کپشن اختصاصی به‌صورت امن به مشتری ارسال می‌شوند', textsTo(tg, queueUser).includes('QUEUE_SECRET_&lt;&amp;&gt;') && findCall(tg, 'sendDocument', (p) => String(p.chat_id) === String(queueUser) && p.document === 'QUEUE_DOC_A' && p.caption === 'QUEUE_CAPTION_A').length === 1 && findCall(tg, 'sendPhoto', (p) => String(p.chat_id) === String(queueUser) && p.photo === 'QUEUE_PHOTO' && p.caption === 'QUEUE_PHOTO_CAPTION').length === 1);
  check('رسانه‌های اختصاصی برای مشتری درست ارسال می‌شوند', findCall(tg, 'sendAudio', (p) => String(p.chat_id) === String(queueUser) && p.audio === 'QUEUE_AUDIO').length === 1 && findCall(tg, 'sendVoice', (p) => String(p.chat_id) === String(queueUser) && p.voice === 'QUEUE_VOICE').length === 1 && findCall(tg, 'sendAnimation', (p) => String(p.chat_id) === String(queueUser) && p.animation === 'QUEUE_ANIMATION').length === 1 && findCall(tg, 'sendSticker', (p) => String(p.chat_id) === String(queueUser) && p.sticker === 'QUEUE_STICKER').length === 1);
  check('محتوای حذف‌شده یا سفارش دیگر برای مشتری ارسال نمی‌شود', !textsTo(tg, queueUser).join('\n').includes('QUEUE_DELETE') && !textsTo(tg, queueUser).join('\n').includes('QUEUE_OTHER') && !textsTo(tg, otherQueueUser).join('\n').includes('QUEUE_SECRET'));
  check('سفارش بسته دکمه افزودن محتوا ندارد', !buttons(tg, ADMIN).some((b) => b.data === `adm:oqadd:${queueOrder.id}`));
  await click(ADMIN, `adm:oqadd:${queueOrder.id}`);
  check('افزودن محتوا به سفارش تحویل‌شده مسدود است', !(await q1('SELECT state FROM sessions WHERE chat_id = ?', ADMIN)) && (await getOrderDeliveryItems(env, queueOrder.id)).length === 10);
  await click(ADMIN, `adm:ordel:${queueOrder.id}`);
  check('ارسال مجدد سفارش تحویل‌شده همه محتوای اختصاصی را دوباره می‌فرستد', findCall(tg, 'sendDocument', (p) => String(p.chat_id) === String(queueUser) && p.document === 'QUEUE_DOC_A').length === 2);
  await click(ADMIN, `adm:ordel:${otherQueueOrder.id}`);
  check('تحویل سفارش دوم فقط محتوای همان سفارش را می‌فرستد', textsTo(tg, otherQueueUser).includes('QUEUE_OTHER') && !textsTo(tg, otherQueueUser).join('\n').includes('QUEUE_SECRET') && (await q1('SELECT status FROM orders WHERE id = ?', otherQueueOrder.id)).status === 'delivered');

  const deliveryDb = await createMockD1();
  await deliveryDb.prepare('DROP TABLE order_delivery_items').run();
  check('صف تحویل در دیتابیس قدیمی خودکار ساخته می‌شود', (await getOrderDeliveryItems({ DB: deliveryDb }, 1)).length === 0 && !!(await deliveryDb.prepare("SELECT name FROM sqlite_master WHERE type = 'table' AND name = 'order_delivery_items'").first()));

  // ═══════════════════════════════════════════════════════════
  console.log('\n▶ ۳۵) محصول شماره مجازی آمریکا با تعداد انتخابی مشتری');
  const usa = await getVirtualNumberProduct(env, 'us');
  const usaCategory = usa && await q1('SELECT * FROM categories WHERE id = ?', usa.category_id);
  check('شماره مجازی آمریکا در دسته خدمات با قیمت ۱۲۰٬۰۰۰ تومان برای هر شماره فعال است', !!usa && usa.title === 'شماره مجازی آمریکا' && usa.price === 120000 && usa.is_active === 1 && usaCategory && usaCategory.title === 'خدمات شماره مجازی' && (await getProductServiceType(env, usa)) === 'virtual_number', JSON.stringify(usa));
  check('کشور آمریکا فقط برای محصول مخصوص ثابت است', (await getVirtualNumberCountry(env, usa)) === 'آمریکا' && (await getVirtualNumberCountry(env, numberProduct)) === null && inferVirtualNumberProductCountry('شماره مجازی') === null && inferVirtualNumberProductCountry('شماره مجازی آمریکا و آلمان') === null && inferVirtualNumberProductCountry('🇺🇸 شماره مجازی آمریکا') === 'us' && inferVirtualNumberProductCountry('Virtual Number USA') === 'us');
  await ensureServiceProducts(env);
  await ensureVirtualNumberProducts(env);
  check('بازدیدهای تکراری محصول شماره مجازی آمریکا را تکرار نمی‌کنند', (await getVirtualNumberProduct(env, 'us')).id === usa.id && (await q1('SELECT COUNT(*) AS c FROM products WHERE category_id = ? AND title = ?', usa.category_id, usa.title)).c === 1);

  const usaUser = 883;
  await say(usaUser, '/start');
  await DB.prepare('UPDATE users SET balance = ? WHERE id = ?').bind(1000000, usaUser).run();
  await click(usaUser, 'm:shop');
  check('دسته شماره مجازی در فروشگاه نمایش داده می‌شود', buttons(tg, usaUser).some((b) => b.data === `cat:${usa.category_id}`));
  await click(usaUser, `cat:${usa.category_id}`);
  check('محصول آمریکا با قیمت هر شماره در فهرست فروشگاه است', buttons(tg, usaUser).some((b) => b.data === `prod:${usa.id}` && b.text.includes('شماره مجازی آمریکا') && b.text.includes('120,000 تومان / شماره')));
  await click(usaUser, `prod:${usa.id}`);
  includes('جزئیات محصول آمریکا کشور ثابت را نشان می‌دهد', lastText(tg, usaUser), 'کشور: <b>آمریکا</b>');
  includes('جزئیات محصول آمریکا قیمت ۱۲۰٬۰۰۰ را برای هر شماره نشان می‌دهد', lastText(tg, usaUser), 'قیمت هر شماره: <b>120,000 تومان</b>');
  check('دکمه خرید محصول آمریکا اختصاصی است', buttons(tg, usaUser).some((b) => b.data === `buy:${usa.id}` && b.text.includes('خرید شماره مجازی آمریکا')));
  await click(usaUser, `buy:${usa.id}`);
  includes('خرید آمریکا مستقیماً تعداد را می‌پرسد و کشور را ثابت نشان می‌دهد', lastText(tg, usaUser), 'کشور: آمریکا (ثابت)');
  includes('فرم تعداد آمریکا قیمت هر شماره را نشان می‌دهد', lastText(tg, usaUser), 'قیمت هر شماره: 120,000 تومان');
  check('محصول آمریکا انتخاب کشور یا دکمه تغییر کشور ندارد', !buttons(tg, usaUser).some((b) => b.data.startsWith(`sv:country:${usa.id}:`) || b.text.includes('تغییر کشور')) && [1, 2, 3, 5, 10].every((n) => buttons(tg, usaUser).some((b) => b.data === `sv:quantity:${usa.id}:${n}`)));
  await click(usaUser, `sv:country:${usa.id}:de`);
  check('تلاش انتخاب کشور دیگر برای محصول آمریکا مسدود است', findCall(tg, 'answerCallbackQuery', (p) => p.text === 'این انتخاب در مرحله فعلی نیست').length > 0 && JSON.parse((await q1('SELECT data FROM sessions WHERE chat_id = ?', usaUser)).data).wizard === 'virtual_number_fixed_purchase');
  await say(usaUser, 'آلمان');
  includes('ورود نام کشور دیگر در فرم تعداد آمریکا پذیرفته نمی‌شود', lastText(tg, usaUser), 'تعداد باید عدد صحیح');
  await say(usaUser, '0');
  includes('تعداد صفر برای آمریکا رد می‌شود', lastText(tg, usaUser), 'بزرگ‌تر از صفر');
  await say(usaUser, '1.5');
  includes('تعداد اعشاری برای آمریکا رد می‌شود', lastText(tg, usaUser), 'عدد صحیح');
  await say(usaUser, '9007199254740991');
  includes('تعداد آمریکا با مبلغ خارج از محدوده امن رد می‌شود', lastText(tg, usaUser), 'بیش از حد مجاز');
  await click(usaUser, `pay:c:${usa.id}`);
  check('بدون انتخاب تعداد آمریکا سفارش ثبت نمی‌شود', !(await q1('SELECT id FROM orders WHERE user_id = ? AND product_id = ?', usaUser, usa.id)) && !(await q1('SELECT product_id FROM service_purchase_drafts WHERE chat_id = ? AND product_id = ?', usaUser, usa.id)));
  await say(usaUser, '۲');
  includes('فاکتور آمریکا تعداد فارسی انتخاب‌شده را نشان می‌دهد', lastText(tg, usaUser), '2 شماره');
  includes('فاکتور آمریکا فرمول ۲ ضربدر ۱۲۰٬۰۰۰ را نشان می‌دهد', lastText(tg, usaUser), '2 × 120,000 = <b>240,000 تومان');
  includes('فاکتور آمریکا کشور را حفظ می‌کند و اپلیکیشن نمی‌پرسد', lastText(tg, usaUser), 'کشور: <b>آمریکا</b>');
  check('فاکتور آمریکا بدون اپلیکیشن و با هر دو روش پرداخت است', !lastText(tg, usaUser).includes('اپلیکیشن') && ['c', 'w'].every((method) => buttons(tg, usaUser).some((b) => b.data === `pay:${method}:${usa.id}`)));
  await click(usaUser, `pay:c:${usa.id}`);
  const usaCard = await q1('SELECT * FROM orders WHERE user_id = ? AND product_id = ? AND payment_method = ? ORDER BY id DESC LIMIT 1', usaUser, usa.id, 'card');
  const usaCardSelection = usaCard && await q1('SELECT * FROM order_service_selections WHERE order_id = ?', usaCard.id);
  check('سفارش کارتی آمریکا کشور، تعداد و مبلغ ۲۴۰٬۰۰۰ را ذخیره می‌کند', !!usaCard && usaCard.price === 240000 && usaCard.total === 240000 && !!usaCardSelection && JSON.parse(usaCardSelection.selection).country === 'آمریکا' && JSON.parse(usaCardSelection.selection).quantity === 2 && JSON.parse(usaCardSelection.selection).unit_price === 120000 && !JSON.parse(usaCardSelection.selection).platform, JSON.stringify(usaCard));
  await photo(usaUser, 'USA_RECEIPT');
  check('رسید مدیر برای آمریکا کشور و تعداد خرید را نشان می‌دهد', findCall(tg, 'sendPhoto', (p) => String(p.chat_id) === String(ADMIN) && p.photo === 'USA_RECEIPT' && p.caption.includes('آمریکا') && p.caption.includes('2 شماره')).length === 1);
  await click(ADMIN, `adm:od:${usaCard.id}`);
  includes('مدیر مبلغ و مشخصات آمریکا را در جزئیات سفارش می‌بیند', lastText(tg, ADMIN), '240,000 تومان');
  await click(usaUser, `ord:${usaCard.id}`);
  includes('کاربر مشخصات و تعداد آمریکا را در سفارش می‌بیند', lastText(tg, usaUser), '2 شماره');
  await click(ADMIN, `adm:pv:${usa.id}`);
  includes('پنل مدیریت محصول آمریکا قیمت هر شماره را نمایش می‌دهد', lastText(tg, ADMIN), 'قیمت هر شماره: 120,000 تومان');
  const originalUpload = tg.uploadDocument;
  let virtualBackup;
  tg.uploadDocument = async (chat, bytes, filename, opts) => {
    virtualBackup = JSON.parse(new TextDecoder().decode(bytes));
    return originalUpload(chat, bytes, filename, opts);
  };
  try { await click(ADMIN, 'adm:bk'); }
  finally { tg.uploadDocument = originalUpload; }
  check('پشتیبان جدول ثبت کشور محصول آمریکا را هم شامل می‌شود', !!virtualBackup && virtualBackup.tables.virtual_number_products.some((row) => row.product_id === usa.id && row.country_code === 'us'));

  await click(usaUser, `buy:${usa.id}`);
  includes('خرید تازه آمریکا تعداد قبلی را خودکار استفاده نمی‌کند', lastText(tg, usaUser), 'چند شماره');
  await click(usaUser, `sv:quantity:${usa.id}:3`);
  includes('دکمه تعداد ۳ برای آمریکا مبلغ ۳۶۰٬۰۰۰ را محاسبه می‌کند', lastText(tg, usaUser), '3 × 120,000 = <b>360,000 تومان');
  await click(usaUser, `sv:reset:${usa.id}`);
  check('تغییر مشخصات فاکتور آمریکا فقط تعداد را دوباره می‌پرسد', lastText(tg, usaUser).includes('چند شماره') && !buttons(tg, usaUser).some((b) => b.data.startsWith(`sv:country:${usa.id}:`)));
  await click(usaUser, `sv:quantity:${usa.id}:3`);
  await click(usaUser, `pay:w:${usa.id}`);
  const usaWallet = await q1('SELECT * FROM orders WHERE user_id = ? AND product_id = ? AND payment_method = ? ORDER BY id DESC LIMIT 1', usaUser, usa.id, 'wallet');
  const usaWalletSelection = usaWallet && await q1('SELECT * FROM order_service_selections WHERE order_id = ?', usaWallet.id);
  check('خرید کیف‌پولی آمریکا تعداد ۳ و مبلغ ۳۶۰٬۰۰۰ را ثبت می‌کند', !!usaWallet && usaWallet.status === 'paid' && usaWallet.price === 360000 && usaWallet.total === 360000 && !!usaWalletSelection && JSON.parse(usaWalletSelection.selection).country === 'آمریکا' && JSON.parse(usaWalletSelection.selection).quantity === 3, JSON.stringify(usaWallet));
  check('مبلغ ۳۶۰٬۰۰۰ از کیف پول کسر و تراکنش آن ثبت می‌شود', (await q1('SELECT balance FROM users WHERE id = ?', usaUser)).balance === 640000 && (await q1("SELECT amount FROM transactions WHERE user_id = ? AND ref = ? AND type = 'purchase'", usaUser, `order:${usaWallet.id}`)).amount === -360000);
  await savePurchaseDraft(env, usaUser, usa.id, { service_type: 'virtual_number', country: 'آلمان', quantity: 2 });
  const invalidUsaDraft = await purchaseDetails(env, usa, usaUser);
  await click(usaUser, `pay:w:${usa.id}`);
  check('پیش‌نویس کشور دیگر برای آمریکا در پرداخت پذیرفته نمی‌شود', !invalidUsaDraft.ready && (await q1('SELECT COUNT(*) AS c FROM orders WHERE user_id = ? AND product_id = ?', usaUser, usa.id)).c === 2 && lastText(tg, usaUser).includes('کشور: آمریکا (ثابت)'));
  await say(usaUser, '/cancel');

  const virtualDb = await createMockD1();
  const virtualEnv = { DB: virtualDb };
  await virtualDb.prepare('DROP TABLE virtual_number_products').run();
  await virtualDb.prepare('INSERT INTO categories (title, emoji, created_at) VALUES (?, ?, ?)').bind('شماره مجازی', '📱', serviceNow).run();
  const aliasVirtual = await virtualDb.prepare('SELECT * FROM categories WHERE title = ?').bind('شماره مجازی').first();
  await virtualDb.prepare('INSERT INTO products (category_id, title, price, created_at) VALUES (?, ?, ?, ?)').bind(aliasVirtual.id, 'شماره مجازی آمریکا', 90000, serviceNow).run();
  await virtualDb.prepare('INSERT INTO products (category_id, title, price, created_at) VALUES (?, ?, ?, ?)').bind(aliasVirtual.id, 'شماره مجازی', 50000, serviceNow).run();
  const aliasUsa = await virtualDb.prepare('SELECT * FROM products WHERE title = ?').bind('شماره مجازی آمریکا').first();
  const aliasGeneric = await virtualDb.prepare('SELECT * FROM products WHERE title = ?').bind('شماره مجازی').first();
  const virtualCategoryId = await ensureVirtualNumberProducts(virtualEnv);
  check('محصول آمریکا موجود در دسته مشابه بدون تکرار با قیمت درخواستی به‌روزرسانی می‌شود', virtualCategoryId === aliasVirtual.id && (await getVirtualNumberProduct(virtualEnv, 'us')).id === aliasUsa.id && (await getVirtualNumberProduct(virtualEnv, 'us')).price === 120000 && (await virtualDb.prepare('SELECT COUNT(*) AS c FROM products').first()).c === 2);
  check('ساخت جدول شماره مجازی در دیتابیس قدیمی خودکار است و محصول عمومی تغییر نمی‌کند', !!(await virtualDb.prepare("SELECT name FROM sqlite_master WHERE type = 'table' AND name = 'virtual_number_products'").first()) && (await getVirtualNumberCountry(virtualEnv, aliasGeneric)) === null && (await virtualDb.prepare('SELECT price FROM products WHERE id = ?').bind(aliasGeneric.id).first()).price === 50000);
  await virtualDb.prepare('UPDATE products SET title = ?, price = ?, is_active = 0 WHERE id = ?').bind('نام ویرایش‌شده', 130000, aliasUsa.id).run();
  await ensureVirtualNumberProducts(virtualEnv);
  const editedUsa = await getVirtualNumberProduct(virtualEnv, 'us');
  check('تغییر نام، قیمت و غیرفعال‌سازی مدیر در بازدیدهای بعدی حفظ می‌شود', editedUsa.title === 'نام ویرایش‌شده' && editedUsa.price === 130000 && editedUsa.is_active === 0 && (await getVirtualNumberCountry(virtualEnv, editedUsa)) === 'آمریکا' && (await getProductServiceType(virtualEnv, editedUsa)) === 'virtual_number');
  await deleteVirtualNumberProduct(virtualEnv, aliasUsa.id);
  await virtualDb.prepare('DELETE FROM products WHERE id = ?').bind(aliasUsa.id).run();
  await ensureVirtualNumberProducts(virtualEnv);
  check('حذف محصول آمریکا آن را خودکار دوباره ایجاد نمی‌کند', !(await getVirtualNumberProduct(virtualEnv, 'us')) && (await virtualDb.prepare('SELECT COUNT(*) AS c FROM products').first()).c === 1);

  // ═══════════════════════════════════════════════════════════
  console.log('\n' + '─'.repeat(50));
  console.log(`نتیجه: ${pass} موفق | ${fail} ناموفق`);
  if (fail) {
    console.log('موارد ناموفق:');
    failures.forEach((f) => console.log(' - ' + f));
    process.exit(1);
  }
}

main().catch((e) => {
  console.error('TEST_CRASH', e);
  process.exit(1);
});
