import Database from 'better-sqlite3';
import path from 'path';

const dbPath = path.resolve(process.cwd(), 'barbershop.db');
export const db = new Database(dbPath);

db.pragma('journal_mode = WAL');
db.pragma('foreign_keys = ON');

export function initDatabase(): void {
  db.exec(`
    CREATE TABLE IF NOT EXISTS shop_settings (
      id INTEGER PRIMARY KEY CHECK (id = 1),
      shop_name TEXT NOT NULL DEFAULT 'صالون الأناقة للحلاقة',
      barber_name TEXT NOT NULL DEFAULT 'الحلاق الرئيسي',
      shop_phone TEXT NOT NULL DEFAULT '',
      country_code TEXT NOT NULL DEFAULT '212',
      currency TEXT NOT NULL DEFAULT 'د.م',
      slot_duration_mins INTEGER NOT NULL DEFAULT 30,
      address TEXT NOT NULL DEFAULT 'وسط المدينة'
    );

    CREATE TABLE IF NOT EXISTS admin_account (
      id INTEGER PRIMARY KEY CHECK (id = 1),
      email TEXT NOT NULL UNIQUE,
      password_hash TEXT NOT NULL,
      name TEXT NOT NULL DEFAULT 'الحلاق',
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS customers (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL,
      phone TEXT NOT NULL UNIQUE,
      haircuts_count INTEGER NOT NULL DEFAULT 0,
      notes TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS services (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL,
      description TEXT NOT NULL DEFAULT '',
      price REAL NOT NULL,
      duration_mins INTEGER NOT NULL DEFAULT 30,
      is_active INTEGER NOT NULL DEFAULT 1,
      sort_order INTEGER NOT NULL DEFAULT 0
    );

    CREATE TABLE IF NOT EXISTS working_hours (
      day_of_week INTEGER PRIMARY KEY CHECK (day_of_week >= 0 AND day_of_week <= 6),
      day_name_ar TEXT NOT NULL,
      is_open INTEGER NOT NULL DEFAULT 1,
      open_time TEXT NOT NULL DEFAULT '09:00',
      close_time TEXT NOT NULL DEFAULT '21:00',
      break_start TEXT NOT NULL DEFAULT '',
      break_end TEXT NOT NULL DEFAULT ''
    );

    CREATE TABLE IF NOT EXISTS holidays (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      date TEXT NOT NULL UNIQUE,
      reason TEXT NOT NULL,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS bookings (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      customer_id INTEGER NOT NULL REFERENCES customers(id) ON DELETE CASCADE,
      service_id INTEGER NOT NULL REFERENCES services(id) ON DELETE RESTRICT,
      booking_date TEXT NOT NULL,
      booking_time TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'pending',
      price_snapshot REAL NOT NULL,
      notes TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS debts (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      customer_id INTEGER NOT NULL REFERENCES customers(id) ON DELETE CASCADE,
      booking_id INTEGER REFERENCES bookings(id) ON DELETE SET NULL,
      amount REAL NOT NULL,
      paid_amount REAL NOT NULL DEFAULT 0,
      description TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'unpaid',
      created_at TEXT NOT NULL,
      settled_at TEXT
    );

    CREATE TABLE IF NOT EXISTS transactions (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      type TEXT NOT NULL CHECK (type IN ('income', 'expense')),
      category TEXT NOT NULL,
      amount REAL NOT NULL,
      description TEXT NOT NULL,
      customer_id INTEGER REFERENCES customers(id) ON DELETE SET NULL,
      booking_id INTEGER REFERENCES bookings(id) ON DELETE SET NULL,
      tx_date TEXT NOT NULL,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS inventory (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL,
      category TEXT NOT NULL CHECK (category IN ('retail', 'supply')),
      quantity INTEGER NOT NULL DEFAULT 0,
      min_stock INTEGER NOT NULL DEFAULT 3,
      cost_price REAL NOT NULL DEFAULT 0,
      sell_price REAL NOT NULL DEFAULT 0,
      updated_at TEXT NOT NULL
    );

    CREATE INDEX IF NOT EXISTS idx_bookings_date ON bookings(booking_date);
    CREATE INDEX IF NOT EXISTS idx_bookings_customer ON bookings(customer_id);
    CREATE INDEX IF NOT EXISTS idx_debts_customer ON debts(customer_id);
    CREATE INDEX IF NOT EXISTS idx_transactions_date ON transactions(tx_date);
  `);

  // Seed default shop settings if empty
  const settingsCount = db.prepare('SELECT COUNT(*) as cnt FROM shop_settings').get() as { cnt: number };
  if (settingsCount.cnt === 0) {
    db.prepare(`
      INSERT INTO shop_settings (id, shop_name, barber_name, shop_phone, country_code, currency, slot_duration_mins, address)
      VALUES (1, 'staile barber shop', 'الأستاذ كريم', '', '212', 'د.م', 30, 'الشارع الرئيسي - وسط المدينة')
    `).run();
  }

  // Seed 7-day working hours if empty (0 = Sunday ... 6 = Saturday)
  const hoursCount = db.prepare('SELECT COUNT(*) as cnt FROM working_hours').get() as { cnt: number };
  if (hoursCount.cnt === 0) {
    const insertHour = db.prepare(`
      INSERT INTO working_hours (day_of_week, day_name_ar, is_open, open_time, close_time, break_start, break_end)
      VALUES (?, ?, ?, ?, ?, ?, ?)
    `);
    const days: Array<[number, string, number, string, string, string, string]> = [
      [0, 'الأحد', 1, '10:00', '21:00', '13:30', '14:30'],
      [1, 'الإثنين', 1, '09:30', '21:30', '13:30', '14:30'],
      [2, 'الثلاثاء', 1, '09:30', '21:30', '13:30', '14:30'],
      [3, 'الأربعاء', 1, '09:30', '21:30', '13:30', '14:30'],
      [4, 'الخميس', 1, '09:30', '22:00', '13:30', '14:30'],
      [5, 'الجمعة', 1, '15:00', '22:30', '', ''],
      [6, 'السبت', 1, '09:00', '22:30', '13:30', '14:30'],
    ];
    for (const day of days) {
      insertHour.run(...day);
    }
  }

  // Seed default barbershop services if empty
  const servicesCount = db.prepare('SELECT COUNT(*) as cnt FROM services').get() as { cnt: number };
  if (servicesCount.cnt === 0) {
    const insertService = db.prepare(`
      INSERT INTO services (name, description, price, duration_mins, is_active, sort_order)
      VALUES (?, ?, ?, ?, 1, ?)
    `);
    const initialServices: Array<[string, string, number, number, number]> = [
      ['حلاقة شعر عصرية', 'قص وتدريج الشعر بالمكينة والمقص مع التصفيف', 40, 30, 1],
      ['تشذيب وتحديد اللحية', 'تحديد دقيق للحية مع الفوطة الساخنة والزيت', 25, 20, 2],
      ['باقة الحلاقة الكاملة', 'حلاقة شعر + تحديد اللحية + غسل الشعر والتصفيف', 60, 45, 3],
      ['حلاقة الأطفال', 'قص شعر لطيف ومرتب للأطفال', 30, 25, 4],
      ['تنظيف البشرة بالبخار', 'تقشير وقناع منقي للبشرة مع تدليك مريح', 50, 30, 5],
    ];
    for (const svc of initialServices) {
      insertService.run(...svc);
    }
  }

  // Seed starter inventory items if empty
  const inventoryCount = db.prepare('SELECT COUNT(*) as cnt FROM inventory').get() as { cnt: number };
  if (inventoryCount.cnt === 0) {
    const now = new Date().toISOString();
    const insertInv = db.prepare(`
      INSERT INTO inventory (name, category, quantity, min_stock, cost_price, sell_price, updated_at)
      VALUES (?, ?, ?, ?, ?, ?, ?)
    `);
    const items: Array<[string, string, number, number, number, number, string]> = [
      ['زيت ترطيب اللحية الطبيعي', 'retail', 12, 3, 45, 80, now],
      ['شمع تصفيف الشعر غير لامع', 'retail', 8, 3, 35, 65, now],
      ['شفرات حلاقة أصلية (علبة 100)', 'supply', 5, 2, 40, 0, now],
      ['كولونيا ما بعد الحلاقة', 'supply', 2, 3, 50, 0, now],
    ];
    for (const item of items) {
      insertInv.run(...item);
    }
  }
}

export function normalizePhone(raw: string): string {
  const arabicDigits = '٠١٢٣٤٥٦٧٨٩';
  let converted = raw.trim();
  for (let i = 0; i < 10; i++) {
    converted = converted.replaceAll(arabicDigits[i], String(i));
  }
  const hasPlus = converted.startsWith('+');
  const digitsOnly = converted.replace(/\D/g, '');
  return hasPlus ? `+${digitsOnly}` : digitsOnly;
}

export function formatWhatsAppPhone(phone: string, defaultCountryCode: string): string {
  let clean = normalizePhone(phone);
  if (clean.startsWith('+')) {
    clean = clean.slice(1);
  } else if (clean.startsWith('00')) {
    clean = clean.slice(2);
  } else if (clean.startsWith('0') && defaultCountryCode) {
    clean = defaultCountryCode.replace(/\D/g, '') + clean.slice(1);
  }
  return clean;
}
