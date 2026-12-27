// ─────────────────────────────────────────────────────────────
// AT STORE — تست جامع جریان‌های ربات (بدون نیاز به تلگرام واقعی)
// اجرا: npm test
// ─────────────────────────────────────────────────────────────
import { createMockD1, createMockTg, lastText, buttons, findCall, textsTo } from './mock.mjs';
import { handleUpdate } from '../src/router.js';
import { ensureServiceCategories, getVpnPricing, saveVpnPricing, getVpnServer, createVpnServer } from '../src/services.js';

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
  check('سفارش پس از تایید تحویل شد', order1c.status === 'delivered', order1c.status);
  check('تاریخ تحویل ثبت شد', !!order1c.delivered_at);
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
  console.log('\n▶ ۹) خرید با کیف پول + تحویل خودکار فایل');
  await click(U1, `prod:${prod2.id}`);
  await click(U1, `buy:${prod2.id}`);
  await click(U1, `pay:w:${prod2.id}`);
  const order2 = await q1("SELECT * FROM orders WHERE user_id = ? AND payment_method = 'wallet' ORDER BY id DESC LIMIT 1", U1);
  check('سفارش کیف پولی ثبت شد', !!order2);
  check('سفارش کیف پولی تحویل شد', order2 && order2.status === 'delivered', order2 && order2.status);
  const sentFile = findCall(tg, 'sendDocument', (p) => String(p.chat_id) === String(U1) && p.document === 'FILE_PROD2');
  check('فایل محصول برای کاربر ارسال شد', sentFile.length > 0);
  const user1d = await q1('SELECT * FROM users WHERE id = ?', U1);
  check('موجودی کسر شد', Number(user1d.balance) === 0, user1d.balance);
  const purchaseTx = await q1("SELECT * FROM transactions WHERE user_id = ? AND type = 'purchase' ORDER BY id DESC LIMIT 1", U1);
  check('تراکنش خرید ثبت شد', !!purchaseTx && Number(purchaseTx.amount) === -300000);
  includes('متن تحویل ارسال شد', textsTo(tg, U1).join('\n'), 'LICENSE-KEY-ABC123');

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
  const u1AfterCommission = await q1('SELECT * FROM users WHERE id = ?', U1);
  check('پورسانت ۱۰٪ به معرف اضافه شد', Number(u1AfterCommission.balance) === 30000, u1AfterCommission.balance);
  const commissionTx = await q1("SELECT * FROM transactions WHERE user_id = ? AND type = 'commission'", U1);
  check('تراکنش پورسانت ثبت شد', !!commissionTx && Number(commissionTx.amount) === 30000);
  includes('پیام پورسانت به معرف', textsTo(tg, U1).join('\n'), 'پورسانت');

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
  setupDb._raw.run("DROP TABLE users; DELETE FROM settings WHERE key = 'store_name'; DROP TABLE service_flows; DROP TABLE vpn_plans; DROP TABLE vpn_pricing; DROP TABLE vpn_servers; DROP TABLE service_purchase_drafts; DROP TABLE order_service_selections;");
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
    const setupServiceTables = await setupDb.prepare("SELECT COUNT(*) AS c FROM sqlite_master WHERE type = 'table' AND name IN ('service_flows', 'vpn_plans', 'vpn_pricing', 'vpn_servers', 'service_purchase_drafts', 'order_service_selections')").first();
    check('جداول مسیر خرید خدمات در راه‌اندازی ساخته شدند', setupServiceTables && setupServiceTables.c === 6, JSON.stringify(setupServiceTables));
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
  const numberCategory = await addServiceCategory('خدمات شماره مجازی');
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

  await click(serviceUser, `buy:${numberProduct.id}`);
  includes('شماره مجازی کشور می‌پرسد', lastText(tg, serviceUser), 'کشور');
  await say(serviceUser, 'آلمان');
  includes('شماره مجازی سرویس می‌پرسد', lastText(tg, serviceUser), 'اپلیکیشن');
  await say(serviceUser, 'واتساپ');
  includes('شماره مجازی در پیش‌فاکتور نمایش داده شد', lastText(tg, serviceUser), 'آلمان');
  await click(serviceUser, `pay:c:${numberProduct.id}`);
  const numberOrder = await q1('SELECT * FROM orders WHERE user_id = ? AND product_id = ? ORDER BY id DESC LIMIT 1', serviceUser, numberProduct.id);
  const numberSelection = await q1('SELECT * FROM order_service_selections WHERE order_id = ?', numberOrder.id);
  check('کشور و سرویس شماره مجازی ذخیره شد', !!numberSelection && JSON.parse(numberSelection.selection).country === 'آلمان' && JSON.parse(numberSelection.selection).platform === 'واتساپ', JSON.stringify(numberSelection));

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
