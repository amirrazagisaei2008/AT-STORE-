// ─────────────────────────────────────────────────────────────
// AT STORE — ابزارهای عمومی
// ─────────────────────────────────────────────────────────────

export const BRAND = 'AT STORE';

/** قالب‌بندی مبلغ به تومان */
export function money(n) {
  return `${num(n)} تومان`;
}

/** قالب‌بندی عدد با جداکننده هزارگان */
export function num(n) {
  const v = Number(n || 0);
  return (Number.isFinite(v) ? v : 0).toLocaleString('en-US');
}

/** فرار دادن کاراکترهای HTML برای parse_mode=HTML */
export function esc(s) {
  return String(s ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

export function nowIso() {
  return new Date().toISOString();
}

export function cut(s, n) {
  s = String(s ?? '');
  return s.length > n ? s.slice(0, n - 1) + '…' : s;
}

const FA = '۰۱۲۳۴۵۶۷۸۹';
const AR = '٠١٢٣٤٥٦٧٨٩';

/** تبدیل متن به عدد صحیح (پشتیبانی از ارقام فارسی/عربی و جداکننده) */
export function toInt(input) {
  if (input === null || input === undefined) return null;
  const s = String(input)
    .replace(/[۰-۹]/g, (d) => String(FA.indexOf(d)))
    .replace(/[٠-٩]/g, (d) => String(AR.indexOf(d)))
    .replace(/[,\u066C\s\u200c]/g, '');
  const m = s.match(/-?\d+/);
  if (!m) return null;
  const v = parseInt(m[0], 10);
  return Number.isFinite(v) ? v : null;
}

/** شروع امروز به وقت تهران، به صورت ISO/UTC (برای گزارش فروش روزانه) */
export function tehranStartOfDayIso(offsetDays = 0) {
  const now = new Date();
  const TehranOffset = 3.5 * 60; // +03:30
  const shifted = new Date(now.getTime() + TehranOffset * 60 * 1000);
  const y = shifted.getUTCFullYear();
  const m = shifted.getUTCMonth();
  const d = shifted.getUTCDate() + offsetDays;
  const localMidnightUtc = Date.UTC(y, m, d, 0, 0, 0) - TehranOffset * 60 * 1000;
  return new Date(localMidnightUtc).toISOString();
}

export function tehranStartOfMonthIso() {
  const now = new Date();
  const TehranOffset = 3.5 * 60;
  const shifted = new Date(now.getTime() + TehranOffset * 60 * 1000);
  const y = shifted.getUTCFullYear();
  const m = shifted.getUTCMonth();
  const localMidnightUtc = Date.UTC(y, m, 1, 0, 0, 0) - TehranOffset * 60 * 1000;
  return new Date(localMidnightUtc).toISOString();
}

/** تاریخ شمسی خوانا (با ساعت) */
export function faDate(iso) {
  if (!iso) return '—';
  try {
    const date = new Date(iso);
    if (Number.isNaN(date.getTime())) return String(iso);
    const fmt = new Intl.DateTimeFormat('fa-IR', {
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      timeZone: 'Asia/Tehran',
      numberingSystem: 'latn',
    });
    return fmt.format(date).replace(/\u200f/g, '');
  } catch {
    return String(iso).slice(0, 16).replace('T', ' ');
  }
}

export function faDateOnly(iso) {
  if (!iso) return '—';
  try {
    const date = new Date(iso);
    const fmt = new Intl.DateTimeFormat('fa-IR', {
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      timeZone: 'Asia/Tehran',
      numberingSystem: 'latn',
    });
    return fmt.format(date).replace(/\u200f/g, '');
  } catch {
    return String(iso).slice(0, 10);
  }
}

/** حجم فایل خوانا */
export function humanSize(bytes) {
  const b = Number(bytes || 0);
  if (!b) return '—';
  if (b < 1024) return `${b} B`;
  if (b < 1024 * 1024) return `${(b / 1024).toFixed(1)} KB`;
  return `${(b / (1024 * 1024)).toFixed(2)} MB`;
}

// ── وضعیت‌ها ───────────────────────────────────────────────
export const ORDER_STATUS = {
  awaiting_payment: { label: 'در انتظار پرداخت', icon: '⏳' },
  awaiting_review: { label: 'در انتظار تایید پرداخت', icon: '🕓' },
  paid: { label: 'پرداخت شده؛ در انتظار تحویل', icon: '💳' },
  delivered: { label: 'تحویل داده شده', icon: '✅' },
  rejected: { label: 'رد شده', icon: '❌' },
  canceled: { label: 'لغو شده', icon: '🚫' },
};

export function orderStatusText(status) {
  const s = ORDER_STATUS[status];
  return s ? `${s.icon} ${s.label}` : esc(status);
}

export const TX_TYPE = {
  charge: 'شارژ کیف پول',
  purchase: 'خرید محصول',
  refund: 'بازگشت وجه',
  commission: 'پورسانت زیرمجموعه',
  admin_credit: 'افزایش توسط مدیر',
  admin_debit: 'کاهش توسط مدیر',
  manual: 'تراکنش دستی',
};

export const TX_STATUS = {
  pending: { label: 'در انتظار تایید', icon: '🕓' },
  done: { label: 'تایید شده', icon: '✅' },
  rejected: { label: 'رد شده', icon: '❌' },
};

export function txStatusText(status) {
  const s = TX_STATUS[status];
  return s ? `${s.icon} ${s.label}` : esc(status);
}

/** یکتا‌سازی کد سفارش برای نمایش */
export function orderCode(id) {
  return `AT-${String(id).padStart(5, '0')}`;
}
