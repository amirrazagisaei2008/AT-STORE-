// این فایل به صورت خودکار از src/schema.sql ساخته می‌شود — دستی ویرایش نکنید
// npm run build:schema
const SCHEMA = `-- ─────────────────────────────────────────────────────────────
-- AT STORE — ساختار دیتابیس (Cloudflare D1 / SQLite)
-- اجرا: npx wrangler d1 execute at-store-db --remote --file=src/schema.sql
-- یا: باز کردن آدرس /setup?action=init&key=ADMIN_ID
-- ─────────────────────────────────────────────────────────────

CREATE TABLE IF NOT EXISTS users (
  id INTEGER PRIMARY KEY,
  username TEXT,
  first_name TEXT,
  last_name TEXT,
  joined_at TEXT NOT NULL,
  last_seen TEXT,
  referrer_id INTEGER,
  balance INTEGER NOT NULL DEFAULT 0,
  is_blocked INTEGER NOT NULL DEFAULT 0
);
CREATE INDEX IF NOT EXISTS idx_users_referrer ON users(referrer_id);
CREATE INDEX IF NOT EXISTS idx_users_username ON users(username);

CREATE TABLE IF NOT EXISTS categories (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  title TEXT NOT NULL,
  emoji TEXT DEFAULT '📦',
  sort_order INTEGER NOT NULL DEFAULT 0,
  is_active INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS products (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  category_id INTEGER,
  title TEXT NOT NULL,
  description TEXT DEFAULT '',
  price INTEGER NOT NULL DEFAULT 0,
  photo_file_id TEXT,
  file_file_id TEXT,
  file_type TEXT,
  delivery_text TEXT,
  is_active INTEGER NOT NULL DEFAULT 1,
  sort_order INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_products_category ON products(category_id);

CREATE TABLE IF NOT EXISTS orders (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER NOT NULL,
  product_id INTEGER,
  product_title TEXT,
  price INTEGER NOT NULL DEFAULT 0,
  discount INTEGER NOT NULL DEFAULT 0,
  total INTEGER NOT NULL DEFAULT 0,
  coupon_code TEXT,
  payment_method TEXT,
  status TEXT NOT NULL DEFAULT 'awaiting_payment',
  receipt_file_id TEXT,
  receipt_msg_id INTEGER,
  admin_note TEXT,
  commission_paid INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL,
  paid_at TEXT,
  delivered_at TEXT
);
CREATE INDEX IF NOT EXISTS idx_orders_user ON orders(user_id);
CREATE INDEX IF NOT EXISTS idx_orders_status ON orders(status);

CREATE TABLE IF NOT EXISTS transactions (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER NOT NULL,
  amount INTEGER NOT NULL,
  type TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'done',
  ref TEXT,
  receipt_file_id TEXT,
  note TEXT,
  balance_after INTEGER,
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_tx_user ON transactions(user_id);
CREATE INDEX IF NOT EXISTS idx_tx_status ON transactions(status);

CREATE TABLE IF NOT EXISTS edu_categories (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  title TEXT NOT NULL,
  emoji TEXT DEFAULT '📘',
  sort_order INTEGER NOT NULL DEFAULT 0,
  is_active INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS lessons (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  category_id INTEGER,
  title TEXT NOT NULL,
  description TEXT DEFAULT '',
  content_type TEXT NOT NULL DEFAULT 'text',
  content_text TEXT,
  file_id TEXT,
  is_active INTEGER NOT NULL DEFAULT 1,
  sort_order INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS apps (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL,
  description TEXT DEFAULT '',
  version TEXT DEFAULT '1.0.0',
  size_label TEXT,
  cover_file_id TEXT,
  apk_file_id TEXT,
  file_name TEXT,
  downloads INTEGER NOT NULL DEFAULT 0,
  is_active INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL,
  updated_at TEXT
);

CREATE TABLE IF NOT EXISTS coupons (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  code TEXT NOT NULL UNIQUE,
  percent INTEGER NOT NULL DEFAULT 0,
  max_uses INTEGER NOT NULL DEFAULT 0,
  used_count INTEGER NOT NULL DEFAULT 0,
  expires_at TEXT,
  is_active INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS channels (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  chat_id TEXT NOT NULL UNIQUE,
  title TEXT,
  invite_link TEXT,
  is_active INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS service_flows (
  scope TEXT NOT NULL CHECK (scope IN ('product', 'category')),
  entity_id INTEGER NOT NULL,
  service_type TEXT NOT NULL CHECK (service_type IN ('standard', 'vpn', 'virtual_number', 'telegram')),
  PRIMARY KEY (scope, entity_id)
);

CREATE TABLE IF NOT EXISTS vpn_plans (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  product_id INTEGER NOT NULL,
  volume_gb INTEGER NOT NULL CHECK (volume_gb >= 0),
  duration_days INTEGER NOT NULL CHECK (duration_days > 0),
  price INTEGER NOT NULL CHECK (price >= 0),
  is_active INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL,
  UNIQUE (product_id, volume_gb, duration_days)
);
CREATE INDEX IF NOT EXISTS idx_vpn_plans_product ON vpn_plans(product_id, is_active);

CREATE TABLE IF NOT EXISTS vpn_pricing (
  product_id INTEGER PRIMARY KEY,
  min_volume_gb INTEGER NOT NULL CHECK (min_volume_gb > 0),
  max_volume_gb INTEGER NOT NULL CHECK (max_volume_gb >= min_volume_gb),
  min_duration_days INTEGER NOT NULL CHECK (min_duration_days > 0),
  max_duration_days INTEGER NOT NULL CHECK (max_duration_days >= min_duration_days),
  price_per_gb INTEGER NOT NULL CHECK (price_per_gb > 0),
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS vpn_servers (
  product_id INTEGER PRIMARY KEY,
  dedicated INTEGER NOT NULL DEFAULT 0,
  english_name TEXT NOT NULL DEFAULT '',
  english_description TEXT NOT NULL DEFAULT '',
  icon TEXT NOT NULL DEFAULT '🌐',
  daily_fee INTEGER NOT NULL DEFAULT 0 CHECK (daily_fee >= 0),
  base_fee INTEGER NOT NULL DEFAULT 0 CHECK (base_fee >= 0),
  min_volume_gb INTEGER NOT NULL DEFAULT 10 CHECK (min_volume_gb > 0),
  max_volume_gb INTEGER NOT NULL DEFAULT 1000 CHECK (max_volume_gb >= min_volume_gb),
  min_duration_days INTEGER NOT NULL DEFAULT 1 CHECK (min_duration_days > 0),
  max_duration_days INTEGER NOT NULL DEFAULT 30 CHECK (max_duration_days >= min_duration_days),
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS virtual_number_products (
  product_id INTEGER PRIMARY KEY,
  country_code TEXT NOT NULL UNIQUE
);

CREATE TABLE IF NOT EXISTS telegram_products (
  product_id INTEGER PRIMARY KEY,
  kind TEXT NOT NULL UNIQUE CHECK (kind IN ('stars','premium','gift','reaction','boost'))
);

CREATE TABLE IF NOT EXISTS telegram_prices (
  product_id INTEGER NOT NULL,
  option_key TEXT NOT NULL,
  price INTEGER NOT NULL CHECK (price > 0),
  PRIMARY KEY (product_id, option_key)
);

CREATE TABLE IF NOT EXISTS telegram_gifts (
  id TEXT PRIMARY KEY,
  title TEXT NOT NULL,
  icon TEXT NOT NULL DEFAULT '🎁',
  stars INTEGER NOT NULL CHECK (stars > 0),
  price INTEGER NOT NULL CHECK (price > 0),
  category TEXT NOT NULL DEFAULT 'regular' CHECK (category IN ('regular','seasonal')),
  is_active INTEGER NOT NULL DEFAULT 1,
  sort_order INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE IF NOT EXISTS service_purchase_drafts (
  chat_id INTEGER NOT NULL,
  product_id INTEGER NOT NULL,
  service_type TEXT NOT NULL,
  selection TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  PRIMARY KEY (chat_id, product_id)
);

CREATE TABLE IF NOT EXISTS order_service_selections (
  order_id INTEGER PRIMARY KEY,
  service_type TEXT NOT NULL,
  selection TEXT NOT NULL,
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS order_delivery_items (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  order_id INTEGER NOT NULL,
  message_id INTEGER,
  kind TEXT NOT NULL,
  content TEXT NOT NULL,
  created_at TEXT NOT NULL,
  sent_at TEXT,
  UNIQUE (order_id, message_id)
);
CREATE INDEX IF NOT EXISTS idx_order_delivery_order ON order_delivery_items(order_id, id);

CREATE TABLE IF NOT EXISTS settings (
  key TEXT PRIMARY KEY,
  value TEXT
);

CREATE TABLE IF NOT EXISTS sessions (
  chat_id INTEGER PRIMARY KEY,
  state TEXT,
  data TEXT,
  updated_at TEXT
);

CREATE TABLE IF NOT EXISTS admin_logs (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  admin_id INTEGER,
  action TEXT,
  details TEXT,
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_logs_time ON admin_logs(created_at);

-- تنظیمات پیش‌فرض (فقط اگر وجود نداشته باشند)
INSERT OR IGNORE INTO settings (key, value) VALUES ('store_name', 'AT STORE');
INSERT OR IGNORE INTO settings (key, value) VALUES ('store_desc', 'فروشگاه دیجیتال AT STORE — محصولات، آموزش و اپلیکیشن');
INSERT OR IGNORE INTO settings (key, value) VALUES ('welcome_text', 'به فروشگاه <b>AT STORE</b> خوش آمدید 🖤');
INSERT OR IGNORE INTO settings (key, value) VALUES ('card_number', '0000-0000-0000-0000');
INSERT OR IGNORE INTO settings (key, value) VALUES ('card_owner', 'نام صاحب کارت');
INSERT OR IGNORE INTO settings (key, value) VALUES ('payment_note', 'پس از واریز مبلغ، تصویر رسید پرداخت را در همین چت ارسال کنید.');
INSERT OR IGNORE INTO settings (key, value) VALUES ('support_id', '@support');
INSERT OR IGNORE INTO settings (key, value) VALUES ('ref_percent', '10');
INSERT OR IGNORE INTO settings (key, value) VALUES ('min_charge', '10000');
INSERT OR IGNORE INTO settings (key, value) VALUES ('bot_enabled', '1');
INSERT OR IGNORE INTO settings (key, value) VALUES ('shop_enabled', '1');
INSERT OR IGNORE INTO settings (key, value) VALUES ('edu_enabled', '1');
INSERT OR IGNORE INTO settings (key, value) VALUES ('apps_enabled', '1');
INSERT OR IGNORE INTO settings (key, value) VALUES ('ref_enabled', '1');
INSERT OR IGNORE INTO settings (key, value) VALUES ('force_join', '0');
INSERT OR IGNORE INTO settings (key, value) VALUES ('gateway_note', 'درگاه پرداخت آنلاین فعال نیست؛ پرداخت به صورت کارت‌به‌کارت انجام می‌شود.');
INSERT OR IGNORE INTO settings (key, value) VALUES ('bot_username', '');
`;
export default SCHEMA;
