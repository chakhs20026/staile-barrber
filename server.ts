import 'dotenv/config';
import express from 'express';
import fs from 'fs';
import path from 'path';
import { createServer as createViteServer } from 'vite';
import { db, formatWhatsAppPhone, initDatabase, normalizePhone } from './server/db.ts';
import {
  hashPassword,
  requireAdmin,
  requireCustomer,
  safeCompareStrings,
  signSessionToken,
  verifyPassword,
} from './server/auth.ts';
import type { AuthenticatedRequest } from './server/auth.ts';
import type {
  BookingItem,
  BookingStatus,
  CustomerProfile,
  DebtItem,
  HolidayItem,
  InventoryCategory,
  InventoryItem,
  ServiceItem,
  ShopSettings,
  TimeSlot,
  TransactionCategory,
  TransactionItem,
  TransactionType,
  WorkingHour,
} from './src/types.ts';

initDatabase();

const app = express();
app.use(express.json({ limit: '1mb' }));

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const TIME_RE = /^\d{2}:\d{2}$/;
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function parseTimeToMins(hhmm: string): number {
  const [h, m] = hhmm.split(':').map(Number);
  return h * 60 + m;
}

function minsToTime(mins: number): string {
  const h = Math.floor(mins / 60);
  const m = mins % 60;
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
}

function computeSlotsForDate(date: string): {
  date: string;
  isHoliday: boolean;
  holidayReason: string | null;
  isOpen: boolean;
  openTime: string | null;
  closeTime: string | null;
  slots: TimeSlot[];
} {
  const holiday = db.prepare('SELECT reason FROM holidays WHERE date = ?').get(date) as
    | { reason: string }
    | undefined;
  if (holiday) {
    return {
      date,
      isHoliday: true,
      holidayReason: holiday.reason,
      isOpen: false,
      openTime: null,
      closeTime: null,
      slots: [],
    };
  }

  const dayOfWeek = new Date(`${date}T12:00:00Z`).getUTCDay();
  const schedule = db.prepare('SELECT * FROM working_hours WHERE day_of_week = ?').get(dayOfWeek) as
    | WorkingHour
    | undefined;

  if (!schedule || schedule.is_open === 0) {
    return {
      date,
      isHoliday: false,
      holidayReason: null,
      isOpen: false,
      openTime: null,
      closeTime: null,
      slots: [],
    };
  }

  const settings = db.prepare('SELECT slot_duration_mins FROM shop_settings WHERE id = 1').get() as
    | { slot_duration_mins: number }
    | undefined;
  const step = settings?.slot_duration_mins && settings.slot_duration_mins >= 10 ? settings.slot_duration_mins : 30;

  const openMins = parseTimeToMins(schedule.open_time);
  const closeMins = parseTimeToMins(schedule.close_time);
  const hasBreak = TIME_RE.test(schedule.break_start) && TIME_RE.test(schedule.break_end);
  const breakStartMins = hasBreak ? parseTimeToMins(schedule.break_start) : -1;
  const breakEndMins = hasBreak ? parseTimeToMins(schedule.break_end) : -1;

  const bookedRows = db
    .prepare("SELECT booking_time FROM bookings WHERE booking_date = ? AND status != 'cancelled'")
    .all(date) as Array<{ booking_time: string }>;
  const bookedSet = new Set(bookedRows.map((r) => r.booking_time));

  const slots: TimeSlot[] = [];
  for (let t = openMins; t + step <= closeMins; t += step) {
    if (hasBreak && t >= breakStartMins && t < breakEndMins) {
      continue;
    }
    const timeStr = minsToTime(t);
    slots.push({
      time: timeStr,
      available: !bookedSet.has(timeStr),
    });
  }

  return {
    date,
    isHoliday: false,
    holidayReason: null,
    isOpen: true,
    openTime: schedule.open_time,
    closeTime: schedule.close_time,
    slots,
  };
}

// ======================= PUBLIC ROUTES (NO PII) =======================

app.get('/api/public/overview', (_req, res) => {
  const settings = db.prepare('SELECT * FROM shop_settings WHERE id = 1').get() as ShopSettings;
  const services = db
    .prepare('SELECT * FROM services WHERE is_active = 1 ORDER BY sort_order ASC, id ASC')
    .all() as ServiceItem[];
  const workingHours = db.prepare('SELECT * FROM working_hours ORDER BY day_of_week ASC').all() as WorkingHour[];
  const today = new Date().toISOString().slice(0, 10);
  const holidays = db
    .prepare('SELECT * FROM holidays WHERE date >= ? ORDER BY date ASC LIMIT 14')
    .all(today) as HolidayItem[];

  res.json({ settings, services, workingHours, holidays });
});

app.get('/api/public/slots', (req, res) => {
  const date = typeof req.query.date === 'string' ? req.query.date.trim() : '';
  if (!DATE_RE.test(date)) {
    res.status(400).json({ error: 'صيغة التاريخ غير صالحة.' });
    return;
  }
  res.json(computeSlotsForDate(date));
});

// ======================= CUSTOMER AUTH & PORTAL =======================

app.post('/api/customer/auth', (req, res) => {
  const rawName = typeof req.body?.name === 'string' ? req.body.name.trim() : '';
  const rawPhone = typeof req.body?.phone === 'string' ? req.body.phone.trim() : '';

  if (rawName.length < 2 || rawName.length > 80) {
    res.status(400).json({ error: 'يرجى إدخال الاسم الكامل (حرفان على الأقل).' });
    return;
  }
  const phone = normalizePhone(rawPhone);
  if (phone.length < 6 || phone.length > 20) {
    res.status(400).json({ error: 'يرجى إدخال رقم هاتف صحيح.' });
    return;
  }

  let customer = db.prepare('SELECT * FROM customers WHERE phone = ?').get(phone) as CustomerProfile | undefined;
  if (!customer) {
    const now = new Date().toISOString();
    const info = db
      .prepare('INSERT INTO customers (name, phone, haircuts_count, notes, created_at) VALUES (?, ?, 0, ?, ?)')
      .run(rawName, phone, '', now);
    customer = db.prepare('SELECT * FROM customers WHERE id = ?').get(info.lastInsertRowid) as CustomerProfile;
  } else if (customer.name !== rawName && rawName.length >= 2) {
    db.prepare('UPDATE customers SET name = ? WHERE id = ?').run(rawName, customer.id);
    customer = { ...customer, name: rawName };
  }

  const token = signSessionToken({ role: 'customer', customerId: customer.id });
  res.json({ token, customer });
});

app.get('/api/customer/me', requireCustomer, (req: AuthenticatedRequest, res) => {
  const customerId = req.auth!.customerId!;
  const customer = db.prepare('SELECT * FROM customers WHERE id = ?').get(customerId) as CustomerProfile | undefined;
  if (!customer) {
    res.status(404).json({ error: 'حساب الزبون غير موجود.' });
    return;
  }

  const debts = db
    .prepare(
      "SELECT * FROM debts WHERE customer_id = ? AND status != 'paid' ORDER BY created_at DESC"
    )
    .all(customerId) as DebtItem[];
  const totalDebt = debts.reduce((sum, d) => sum + Math.max(0, d.amount - d.paid_amount), 0);

  const bookings = db
    .prepare(
      `SELECT b.*, s.name as service_name, s.duration_mins as service_duration
       FROM bookings b
       JOIN services s ON s.id = b.service_id
       WHERE b.customer_id = ?
       ORDER BY b.booking_date DESC, b.booking_time DESC
       LIMIT 30`
    )
    .all(customerId) as BookingItem[];

  res.json({ customer, totalDebt, unpaidDebts: debts, bookings });
});

app.post('/api/customer/bookings', requireCustomer, (req: AuthenticatedRequest, res) => {
  const customerId = req.auth!.customerId!;
  const serviceId = Number(req.body?.serviceId);
  const bookingDate = typeof req.body?.bookingDate === 'string' ? req.body.bookingDate.trim() : '';
  const bookingTime = typeof req.body?.bookingTime === 'string' ? req.body.bookingTime.trim() : '';
  const notes = typeof req.body?.notes === 'string' ? req.body.notes.trim().slice(0, 200) : '';

  if (!Number.isInteger(serviceId) || serviceId <= 0) {
    res.status(400).json({ error: 'يرجى اختيار خدمة صالحة.' });
    return;
  }
  if (!DATE_RE.test(bookingDate) || !TIME_RE.test(bookingTime)) {
    res.status(400).json({ error: 'يرجى اختيار تاريخ ووقت صالحين.' });
    return;
  }

  const service = db.prepare('SELECT * FROM services WHERE id = ? AND is_active = 1').get(serviceId) as
    | ServiceItem
    | undefined;
  if (!service) {
    res.status(404).json({ error: 'الخدمة المختارة غير متاحة حالياً.' });
    return;
  }

  const dayInfo = computeSlotsForDate(bookingDate);
  if (dayInfo.isHoliday) {
    res.status(400).json({ error: `هذا اليوم عطلة (${dayInfo.holidayReason ?? 'إجازة'}).` });
    return;
  }
  if (!dayInfo.isOpen) {
    res.status(400).json({ error: 'الصالون مغلق في هذا اليوم.' });
    return;
  }
  const matchingSlot = dayInfo.slots.find((s) => s.time === bookingTime);
  if (!matchingSlot) {
    res.status(400).json({ error: 'هذا التوقيت خارج أوقات العمل.' });
    return;
  }
  if (!matchingSlot.available) {
    res.status(409).json({ error: 'هذا الموعد محجوز بالفعل، يرجى اختيار توقيت آخر.' });
    return;
  }

  const now = new Date().toISOString();
  const createBookingTx = db.transaction(() => {
    const existing = db
      .prepare("SELECT id FROM bookings WHERE booking_date = ? AND booking_time = ? AND status != 'cancelled'")
      .get(bookingDate, bookingTime);
    if (existing) {
      throw new Error('SLOT_TAKEN');
    }
    const info = db
      .prepare(
        `INSERT INTO bookings (customer_id, service_id, booking_date, booking_time, status, price_snapshot, notes, created_at, updated_at)
         VALUES (?, ?, ?, ?, 'pending', ?, ?, ?, ?)`
      )
      .run(customerId, service.id, bookingDate, bookingTime, service.price, notes, now, now);
    return info.lastInsertRowid;
  });

  try {
    const bookingId = createBookingTx();
    const created = db
      .prepare(
        `SELECT b.*, s.name as service_name, s.duration_mins as service_duration
         FROM bookings b JOIN services s ON s.id = b.service_id WHERE b.id = ?`
      )
      .get(bookingId) as BookingItem;
    res.status(201).json({ booking: created });
  } catch (err) {
    if (err instanceof Error && err.message === 'SLOT_TAKEN') {
      res.status(409).json({ error: 'هذا الموعد تم حجزه للتو، يرجى اختيار توقيت آخر.' });
      return;
    }
    res.status(500).json({ error: 'تعذر حفظ الحجز.' });
  }
});

app.patch('/api/customer/bookings/:id/cancel', requireCustomer, (req: AuthenticatedRequest, res) => {
  const customerId = req.auth!.customerId!;
  const bookingId = Number(req.params.id);
  if (!Number.isInteger(bookingId) || bookingId <= 0) {
    res.status(400).json({ error: 'معرف الحجز غير صالح.' });
    return;
  }
  const booking = db.prepare('SELECT * FROM bookings WHERE id = ?').get(bookingId) as BookingItem | undefined;
  if (!booking || booking.customer_id !== customerId) {
    res.status(404).json({ error: 'الحجز غير موجود.' });
    return;
  }
  if (booking.status === 'completed' || booking.status === 'cancelled') {
    res.status(400).json({ error: 'لا يمكن إلغاء هذا الحجز في حالته الحالية.' });
    return;
  }
  db.prepare("UPDATE bookings SET status = 'cancelled', updated_at = ? WHERE id = ?").run(
    new Date().toISOString(),
    bookingId
  );
  res.json({ ok: true });
});

// ======================= ADMIN / BARBER AUTH =======================

function hasEnvAdmin(): boolean {
  return Boolean(process.env.ADMIN_EMAIL?.trim() && process.env.ADMIN_PASSWORD?.trim());
}

app.get('/api/admin/status', (_req, res) => {
  const envConfigured = hasEnvAdmin();
  const dbAdmin = db.prepare('SELECT id FROM admin_account WHERE id = 1').get() as { id: number } | undefined;
  res.json({
    isConfigured: envConfigured || Boolean(dbAdmin),
    usesEnvCredentials: envConfigured,
  });
});

app.post('/api/admin/setup', (req, res) => {
  if (hasEnvAdmin()) {
    res.status(403).json({ error: 'تم إعداد حساب الإدارة مسبقاً عبر متغيرات البيئة.' });
    return;
  }
  const email = typeof req.body?.email === 'string' ? req.body.email.trim().toLowerCase() : '';
  const password = typeof req.body?.password === 'string' ? req.body.password : '';
  const name = typeof req.body?.name === 'string' && req.body.name.trim() ? req.body.name.trim().slice(0, 60) : 'الحلاق الرئيسي';

  if (!EMAIL_RE.test(email) || email.length > 120) {
    res.status(400).json({ error: 'يرجى إدخال بريد إلكتروني صحيح.' });
    return;
  }
  if (password.length < 6 || password.length > 120) {
    res.status(400).json({ error: 'كلمة المرور يجب أن تكون 6 أحرف على الأقل.' });
    return;
  }

  const setupTx = db.transaction(() => {
    const existing = db.prepare('SELECT id FROM admin_account WHERE id = 1').get();
    if (existing) {
      throw new Error('ALREADY_CONFIGURED');
    }
    const passwordHash = hashPassword(password);
    db.prepare('INSERT INTO admin_account (id, email, password_hash, name, created_at) VALUES (1, ?, ?, ?, ?)').run(
      email,
      passwordHash,
      name,
      new Date().toISOString()
    );
  });

  try {
    setupTx();
    const token = signSessionToken({ role: 'admin', email });
    res.status(201).json({ token, admin: { email, name } });
  } catch (err) {
    if (err instanceof Error && err.message === 'ALREADY_CONFIGURED') {
      res.status(409).json({ error: 'تم إعداد حساب الحلاق مسبقاً. يرجى تسجيل الدخول.' });
      return;
    }
    res.status(500).json({ error: 'تعذر إنشاء حساب الحلاق.' });
  }
});

app.post('/api/admin/login', (req, res) => {
  const email = typeof req.body?.email === 'string' ? req.body.email.trim().toLowerCase() : '';
  const password = typeof req.body?.password === 'string' ? req.body.password : '';

  if (!email || !password) {
    res.status(400).json({ error: 'يرجى إدخال البريد الإلكتروني وكلمة المرور.' });
    return;
  }

  if (hasEnvAdmin()) {
    const envEmail = process.env.ADMIN_EMAIL!.trim().toLowerCase();
    const envPass = process.env.ADMIN_PASSWORD!.trim();
    if (safeCompareStrings(email, envEmail) && safeCompareStrings(password, envPass)) {
      const token = signSessionToken({ role: 'admin', email });
      res.json({ token, admin: { email, name: 'الحلاق الرئيسي' } });
      return;
    }
    res.status(401).json({ error: 'بيانات الدخول غير صحيحة.' });
    return;
  }

  const admin = db.prepare('SELECT * FROM admin_account WHERE id = 1').get() as
    | { email: string; password_hash: string; name: string }
    | undefined;
  if (!admin) {
    res.status(400).json({ error: 'لم يتم إعداد حساب الحلاق بعد.' });
    return;
  }

  if (!safeCompareStrings(email, admin.email.toLowerCase()) || !verifyPassword(password, admin.password_hash)) {
    res.status(401).json({ error: 'البريد الإلكتروني أو كلمة المرور غير صحيحة.' });
    return;
  }

  const token = signSessionToken({ role: 'admin', email: admin.email });
  res.json({ token, admin: { email: admin.email, name: admin.name } });
});

// ======================= ADMIN INTERFACE 2: OPERATIONS & BOOKINGS =======================

app.get('/api/admin/operations', requireAdmin, (_req, res) => {
  const settings = db.prepare('SELECT * FROM shop_settings WHERE id = 1').get() as ShopSettings;
  const services = db.prepare('SELECT * FROM services ORDER BY sort_order ASC, id ASC').all() as ServiceItem[];
  const workingHours = db.prepare('SELECT * FROM working_hours ORDER BY day_of_week ASC').all() as WorkingHour[];
  const holidays = db.prepare('SELECT * FROM holidays ORDER BY date ASC').all() as HolidayItem[];
  const bookings = db
    .prepare(
      `SELECT b.*, c.name as customer_name, c.phone as customer_phone,
              s.name as service_name, s.duration_mins as service_duration
       FROM bookings b
       JOIN customers c ON c.id = b.customer_id
       JOIN services s ON s.id = b.service_id
       ORDER BY b.booking_date DESC, b.booking_time ASC
       LIMIT 200`
    )
    .all() as BookingItem[];

  const customers = db
    .prepare(
      `SELECT c.*,
              COALESCE((SELECT SUM(MAX(0, d.amount - d.paid_amount)) FROM debts d WHERE d.customer_id = c.id AND d.status != 'paid'), 0) as total_debt,
              (SELECT COUNT(*) FROM bookings b WHERE b.customer_id = c.id AND b.status != 'cancelled') as bookings_count
       FROM customers c
       ORDER BY c.created_at DESC`
    )
    .all() as CustomerProfile[];

  res.json({ settings, services, workingHours, holidays, bookings, customers });
});

app.post('/api/admin/bookings', requireAdmin, (req, res) => {
  const rawName = typeof req.body?.customerName === 'string' ? req.body.customerName.trim() : '';
  const rawPhone = typeof req.body?.customerPhone === 'string' ? req.body.customerPhone.trim() : '';
  const serviceId = Number(req.body?.serviceId);
  const bookingDate = typeof req.body?.bookingDate === 'string' ? req.body.bookingDate.trim() : '';
  const bookingTime = typeof req.body?.bookingTime === 'string' ? req.body.bookingTime.trim() : '';
  const notes = typeof req.body?.notes === 'string' ? req.body.notes.trim().slice(0, 200) : '';

  const phone = normalizePhone(rawPhone);
  if (rawName.length < 2 || phone.length < 6) {
    res.status(400).json({ error: 'يرجى إدخال اسم الزبون ورقم هاتفه.' });
    return;
  }
  if (!Number.isInteger(serviceId) || !DATE_RE.test(bookingDate) || !TIME_RE.test(bookingTime)) {
    res.status(400).json({ error: 'بيانات الموعد أو الخدمة غير صالحة.' });
    return;
  }

  const service = db.prepare('SELECT * FROM services WHERE id = ?').get(serviceId) as ServiceItem | undefined;
  if (!service) {
    res.status(404).json({ error: 'الخدمة غير موجودة.' });
    return;
  }

  const now = new Date().toISOString();
  const tx = db.transaction(() => {
    let customer = db.prepare('SELECT * FROM customers WHERE phone = ?').get(phone) as CustomerProfile | undefined;
    if (!customer) {
      const info = db
        .prepare('INSERT INTO customers (name, phone, haircuts_count, notes, created_at) VALUES (?, ?, 0, ?, ?)')
        .run(rawName, phone, '', now);
      customer = db.prepare('SELECT * FROM customers WHERE id = ?').get(info.lastInsertRowid) as CustomerProfile;
    }

    const clash = db
      .prepare("SELECT id FROM bookings WHERE booking_date = ? AND booking_time = ? AND status != 'cancelled'")
      .get(bookingDate, bookingTime);
    if (clash) {
      throw new Error('SLOT_TAKEN');
    }

    const bookingInfo = db
      .prepare(
        `INSERT INTO bookings (customer_id, service_id, booking_date, booking_time, status, price_snapshot, notes, created_at, updated_at)
         VALUES (?, ?, ?, ?, 'confirmed', ?, ?, ?, ?)`
      )
      .run(customer.id, service.id, bookingDate, bookingTime, service.price, notes, now, now);

    return bookingInfo.lastInsertRowid;
  });

  try {
    const id = tx();
    res.status(201).json({ id });
  } catch (err) {
    if (err instanceof Error && err.message === 'SLOT_TAKEN') {
      res.status(409).json({ error: 'يوجد حجز آخر في نفس التوقيت.' });
      return;
    }
    res.status(500).json({ error: 'تعذر إضافة الحجز.' });
  }
});

app.patch('/api/admin/bookings/:id/status', requireAdmin, (req, res) => {
  const id = Number(req.params.id);
  const status = req.body?.status as BookingStatus;
  const paymentMode = (req.body?.paymentMode as 'cash' | 'debt' | 'none' | undefined) ?? 'none';

  const validStatuses: BookingStatus[] = ['pending', 'confirmed', 'turn_now', 'completed', 'cancelled'];
  if (!Number.isInteger(id) || !validStatuses.includes(status)) {
    res.status(400).json({ error: 'بيانات تحديث الحجز غير صالحة.' });
    return;
  }

  const booking = db
    .prepare(
      `SELECT b.*, s.name as service_name, c.name as customer_name
       FROM bookings b
       JOIN services s ON s.id = b.service_id
       JOIN customers c ON c.id = b.customer_id
       WHERE b.id = ?`
    )
    .get(id) as (BookingItem & { service_name: string; customer_name: string }) | undefined;

  if (!booking) {
    res.status(404).json({ error: 'الحجز غير موجود.' });
    return;
  }

  const now = new Date().toISOString();
  const tx = db.transaction(() => {
    db.prepare('UPDATE bookings SET status = ?, updated_at = ? WHERE id = ?').run(status, now, id);

    if (status === 'completed' && booking.status !== 'completed') {
      db.prepare('UPDATE customers SET haircuts_count = haircuts_count + 1 WHERE id = ?').run(booking.customer_id);
      if (paymentMode === 'cash') {
        db.prepare(
          `INSERT INTO transactions (type, category, amount, description, customer_id, booking_id, tx_date, created_at)
           VALUES ('income', 'haircut', ?, ?, ?, ?, ?, ?)`
        ).run(
          booking.price_snapshot,
          `${booking.service_name} - ${booking.customer_name}`,
          booking.customer_id,
          booking.id,
          booking.booking_date,
          now
        );
      } else if (paymentMode === 'debt') {
        db.prepare(
          `INSERT INTO debts (customer_id, booking_id, amount, paid_amount, description, status, created_at)
           VALUES (?, ?, ?, 0, ?, 'unpaid', ?)`
        ).run(
          booking.customer_id,
          booking.id,
          booking.price_snapshot,
          `${booking.service_name} (${booking.booking_date})`,
          now
        );
      }
    }
  });

  tx();
  res.json({ ok: true });
});

app.put('/api/admin/settings', requireAdmin, (req, res) => {
  const shopName = typeof req.body?.shop_name === 'string' ? req.body.shop_name.trim().slice(0, 80) : '';
  const barberName = typeof req.body?.barber_name === 'string' ? req.body.barber_name.trim().slice(0, 80) : '';
  const shopPhone = typeof req.body?.shop_phone === 'string' ? normalizePhone(req.body.shop_phone).slice(0, 20) : '';
  const countryCode = typeof req.body?.country_code === 'string' ? req.body.country_code.replace(/\D/g, '').slice(0, 5) : '212';
  const currency = typeof req.body?.currency === 'string' ? req.body.currency.trim().slice(0, 12) : 'د.م';
  const slotDuration = Number(req.body?.slot_duration_mins);
  const address = typeof req.body?.address === 'string' ? req.body.address.trim().slice(0, 120) : '';

  if (!shopName || !barberName || !Number.isInteger(slotDuration) || slotDuration < 10 || slotDuration > 120) {
    res.status(400).json({ error: 'بيانات إعدادات الصالون غير صالحة.' });
    return;
  }

  db.prepare(
    `UPDATE shop_settings
     SET shop_name = ?, barber_name = ?, shop_phone = ?, country_code = ?, currency = ?, slot_duration_mins = ?, address = ?
     WHERE id = 1`
  ).run(shopName, barberName, shopPhone, countryCode || '212', currency || 'د.م', slotDuration, address);

  res.json({ ok: true });
});

app.put('/api/admin/working-hours', requireAdmin, (req, res) => {
  const days = req.body?.days as WorkingHour[] | undefined;
  if (!Array.isArray(days) || days.length !== 7) {
    res.status(400).json({ error: 'يجب إرسال جدول 7 أيام كامل.' });
    return;
  }

  const updateStmt = db.prepare(
    `UPDATE working_hours
     SET is_open = ?, open_time = ?, close_time = ?, break_start = ?, break_end = ?
     WHERE day_of_week = ?`
  );

  const tx = db.transaction(() => {
    for (const d of days) {
      if (!TIME_RE.test(d.open_time) || !TIME_RE.test(d.close_time)) {
        throw new Error('INVALID_TIME');
      }
      const bStart = d.break_start && TIME_RE.test(d.break_start) ? d.break_start : '';
      const bEnd = d.break_end && TIME_RE.test(d.break_end) ? d.break_end : '';
      updateStmt.run(d.is_open ? 1 : 0, d.open_time, d.close_time, bStart, bEnd, d.day_of_week);
    }
  });

  try {
    tx();
    res.json({ ok: true });
  } catch {
    res.status(400).json({ error: 'صيغة أوقات العمل غير صحيحة.' });
  }
});

app.post('/api/admin/holidays', requireAdmin, (req, res) => {
  const date = typeof req.body?.date === 'string' ? req.body.date.trim() : '';
  const reason = typeof req.body?.reason === 'string' ? req.body.reason.trim().slice(0, 100) : 'عطلة';
  if (!DATE_RE.test(date) || !reason) {
    res.status(400).json({ error: 'يرجى تحديد تاريخ وسبب العطلة.' });
    return;
  }
  try {
    const info = db
      .prepare('INSERT INTO holidays (date, reason, created_at) VALUES (?, ?, ?)')
      .run(date, reason, new Date().toISOString());
    res.status(201).json({ id: info.lastInsertRowid });
  } catch {
    res.status(409).json({ error: 'هذا التاريخ مسجل كعطلة مسبقاً.' });
  }
});

app.delete('/api/admin/holidays/:id', requireAdmin, (req, res) => {
  const id = Number(req.params.id);
  if (!Number.isInteger(id)) {
    res.status(400).json({ error: 'معرف غير صالح.' });
    return;
  }
  db.prepare('DELETE FROM holidays WHERE id = ?').run(id);
  res.json({ ok: true });
});

app.post('/api/admin/services', requireAdmin, (req, res) => {
  const name = typeof req.body?.name === 'string' ? req.body.name.trim().slice(0, 80) : '';
  const description = typeof req.body?.description === 'string' ? req.body.description.trim().slice(0, 200) : '';
  const price = Number(req.body?.price);
  const duration = Number(req.body?.duration_mins);

  if (!name || !Number.isFinite(price) || price < 0 || !Number.isInteger(duration) || duration < 5 || duration > 240) {
    res.status(400).json({ error: 'بيانات الخدمة غير صالحة.' });
    return;
  }

  const maxOrder = db.prepare('SELECT COALESCE(MAX(sort_order), 0) as m FROM services').get() as { m: number };
  const info = db
    .prepare('INSERT INTO services (name, description, price, duration_mins, is_active, sort_order) VALUES (?, ?, ?, ?, 1, ?)')
    .run(name, description, price, duration, maxOrder.m + 1);
  res.status(201).json({ id: info.lastInsertRowid });
});

app.put('/api/admin/services/:id', requireAdmin, (req, res) => {
  const id = Number(req.params.id);
  const name = typeof req.body?.name === 'string' ? req.body.name.trim().slice(0, 80) : '';
  const description = typeof req.body?.description === 'string' ? req.body.description.trim().slice(0, 200) : '';
  const price = Number(req.body?.price);
  const duration = Number(req.body?.duration_mins);
  const isActive = req.body?.is_active ? 1 : 0;

  if (!Number.isInteger(id) || !name || !Number.isFinite(price) || price < 0 || !Number.isInteger(duration) || duration < 5) {
    res.status(400).json({ error: 'بيانات الخدمة غير صالحة.' });
    return;
  }

  db.prepare('UPDATE services SET name = ?, description = ?, price = ?, duration_mins = ?, is_active = ? WHERE id = ?').run(
    name,
    description,
    price,
    duration,
    isActive,
    id
  );
  res.json({ ok: true });
});

app.delete('/api/admin/services/:id', requireAdmin, (req, res) => {
  const id = Number(req.params.id);
  if (!Number.isInteger(id)) {
    res.status(400).json({ error: 'معرف غير صالح.' });
    return;
  }
  const refs = db.prepare('SELECT COUNT(*) as cnt FROM bookings WHERE service_id = ?').get(id) as { cnt: number };
  if (refs.cnt > 0) {
    db.prepare('UPDATE services SET is_active = 0 WHERE id = ?').run(id);
    res.json({ ok: true, deactivated: true });
    return;
  }
  db.prepare('DELETE FROM services WHERE id = ?').run(id);
  res.json({ ok: true });
});

// ======================= ADMIN INTERFACE 3: FINANCE, DEBTS & INVENTORY =======================

app.get('/api/admin/finance', requireAdmin, (_req, res) => {
  const transactions = db
    .prepare(
      `SELECT t.*, c.name as customer_name
       FROM transactions t
       LEFT JOIN customers c ON c.id = t.customer_id
       ORDER BY t.tx_date DESC, t.id DESC
       LIMIT 300`
    )
    .all() as TransactionItem[];

  const debts = db
    .prepare(
      `SELECT d.*, c.name as customer_name, c.phone as customer_phone
       FROM debts d
       JOIN customers c ON c.id = d.customer_id
       ORDER BY CASE WHEN d.status = 'paid' THEN 1 ELSE 0 END ASC, d.created_at DESC`
    )
    .all() as DebtItem[];

  const inventory = db.prepare('SELECT * FROM inventory ORDER BY quantity ASC, id DESC').all() as InventoryItem[];

  const today = new Date().toISOString().slice(0, 10);
  const monthPrefix = today.slice(0, 7);

  let todayIncome = 0;
  let monthIncome = 0;
  let monthExpenses = 0;
  let totalIncome = 0;
  let totalExpenses = 0;

  for (const t of transactions) {
    if (t.type === 'income') {
      totalIncome += t.amount;
      if (t.tx_date === today) todayIncome += t.amount;
      if (t.tx_date.startsWith(monthPrefix)) monthIncome += t.amount;
    } else {
      totalExpenses += t.amount;
      if (t.tx_date.startsWith(monthPrefix)) monthExpenses += t.amount;
    }
  }

  const outstandingDebts = debts
    .filter((d) => d.status !== 'paid')
    .reduce((sum, d) => sum + Math.max(0, d.amount - d.paid_amount), 0);

  res.json({
    summary: {
      todayIncome,
      monthIncome,
      monthExpenses,
      netProfit: totalIncome - totalExpenses,
      outstandingDebts,
      lowStockCount: inventory.filter((i) => i.quantity <= i.min_stock).length,
    },
    transactions,
    debts,
    inventory,
  });
});

app.post('/api/admin/transactions', requireAdmin, (req, res) => {
  const type = req.body?.type as TransactionType;
  const category = (req.body?.category as TransactionCategory) || 'other';
  const amount = Number(req.body?.amount);
  const description = typeof req.body?.description === 'string' ? req.body.description.trim().slice(0, 160) : '';
  const txDate = typeof req.body?.tx_date === 'string' && DATE_RE.test(req.body.tx_date)
    ? req.body.tx_date
    : new Date().toISOString().slice(0, 10);

  if ((type !== 'income' && type !== 'expense') || !Number.isFinite(amount) || amount <= 0 || !description) {
    res.status(400).json({ error: 'يرجى إدخال نوع العملية والمبلغ والوصف بشكل صحيح.' });
    return;
  }

  const info = db
    .prepare(
      `INSERT INTO transactions (type, category, amount, description, customer_id, booking_id, tx_date, created_at)
       VALUES (?, ?, ?, ?, NULL, NULL, ?, ?)`
    )
    .run(type, category, amount, description, txDate, new Date().toISOString());

  res.status(201).json({ id: info.lastInsertRowid });
});

app.delete('/api/admin/transactions/:id', requireAdmin, (req, res) => {
  const id = Number(req.params.id);
  if (!Number.isInteger(id)) {
    res.status(400).json({ error: 'معرف غير صالح.' });
    return;
  }
  db.prepare('DELETE FROM transactions WHERE id = ?').run(id);
  res.json({ ok: true });
});

app.post('/api/admin/debts', requireAdmin, (req, res) => {
  const customerIdInput = Number(req.body?.customerId);
  const rawName = typeof req.body?.customerName === 'string' ? req.body.customerName.trim() : '';
  const rawPhone = typeof req.body?.customerPhone === 'string' ? normalizePhone(req.body.customerPhone) : '';
  const amount = Number(req.body?.amount);
  const description = typeof req.body?.description === 'string' ? req.body.description.trim().slice(0, 160) : '';

  if (!Number.isFinite(amount) || amount <= 0 || !description) {
    res.status(400).json({ error: 'يرجى إدخال مبلغ الدين ووصفه.' });
    return;
  }

  const tx = db.transaction(() => {
    let customerId = customerIdInput;
    if (!Number.isInteger(customerId) || customerId <= 0) {
      if (rawName.length < 2 || rawPhone.length < 6) {
        throw new Error('INVALID_CUSTOMER');
      }
      let existing = db.prepare('SELECT id FROM customers WHERE phone = ?').get(rawPhone) as { id: number } | undefined;
      if (!existing) {
        const info = db
          .prepare('INSERT INTO customers (name, phone, haircuts_count, notes, created_at) VALUES (?, ?, 0, ?, ?)')
          .run(rawName, rawPhone, '', new Date().toISOString());
        customerId = Number(info.lastInsertRowid);
      } else {
        customerId = existing.id;
      }
    }
    const info = db
      .prepare(
        `INSERT INTO debts (customer_id, booking_id, amount, paid_amount, description, status, created_at)
         VALUES (?, NULL, ?, 0, ?, 'unpaid', ?)`
      )
      .run(customerId, amount, description, new Date().toISOString());
    return info.lastInsertRowid;
  });

  try {
    const id = tx();
    res.status(201).json({ id });
  } catch (err) {
    if (err instanceof Error && err.message === 'INVALID_CUSTOMER') {
      res.status(400).json({ error: 'يرجى اختيار زبون أو إدخال اسمه ورقم هاتفه.' });
      return;
    }
    res.status(500).json({ error: 'تعذر تسجيل الدين.' });
  }
});

app.post('/api/admin/debts/:id/pay', requireAdmin, (req, res) => {
  const debtId = Number(req.params.id);
  const paymentAmount = Number(req.body?.amount);

  if (!Number.isInteger(debtId) || !Number.isFinite(paymentAmount) || paymentAmount <= 0) {
    res.status(400).json({ error: 'مبلغ السداد غير صالح.' });
    return;
  }

  const debt = db
    .prepare('SELECT d.*, c.name as customer_name FROM debts d JOIN customers c ON c.id = d.customer_id WHERE d.id = ?')
    .get(debtId) as (DebtItem & { customer_name: string }) | undefined;

  if (!debt || debt.status === 'paid') {
    res.status(404).json({ error: 'الدين غير موجود أو مسدد بالكامل.' });
    return;
  }

  const remaining = Math.max(0, debt.amount - debt.paid_amount);
  const actualPayment = Math.min(remaining, paymentAmount);
  const newPaid = debt.paid_amount + actualPayment;
  const isPaid = newPaid >= debt.amount - 0.001;
  const now = new Date().toISOString();
  const today = now.slice(0, 10);

  const tx = db.transaction(() => {
    db.prepare('UPDATE debts SET paid_amount = ?, status = ?, settled_at = ? WHERE id = ?').run(
      isPaid ? debt.amount : newPaid,
      isPaid ? 'paid' : 'partial',
      isPaid ? now : null,
      debtId
    );
    db.prepare(
      `INSERT INTO transactions (type, category, amount, description, customer_id, booking_id, tx_date, created_at)
       VALUES ('income', 'debt_payment', ?, ?, ?, ?, ?, ?)`
    ).run(actualPayment, `سداد دين: ${debt.customer_name} (${debt.description})`, debt.customer_id, debt.booking_id, today, now);
  });

  tx();
  res.json({ ok: true });
});

app.delete('/api/admin/debts/:id', requireAdmin, (req, res) => {
  const id = Number(req.params.id);
  if (!Number.isInteger(id)) {
    res.status(400).json({ error: 'معرف غير صالح.' });
    return;
  }
  db.prepare('DELETE FROM debts WHERE id = ?').run(id);
  res.json({ ok: true });
});

app.post('/api/admin/inventory', requireAdmin, (req, res) => {
  const name = typeof req.body?.name === 'string' ? req.body.name.trim().slice(0, 100) : '';
  const category = req.body?.category === 'retail' ? 'retail' : ('supply' as InventoryCategory);
  const quantity = Number(req.body?.quantity);
  const minStock = Number(req.body?.min_stock);
  const costPrice = Number(req.body?.cost_price) || 0;
  const sellPrice = Number(req.body?.sell_price) || 0;

  if (!name || !Number.isInteger(quantity) || quantity < 0 || !Number.isInteger(minStock) || minStock < 0) {
    res.status(400).json({ error: 'بيانات السلعة غير صالحة.' });
    return;
  }

  const info = db
    .prepare(
      `INSERT INTO inventory (name, category, quantity, min_stock, cost_price, sell_price, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?)`
    )
    .run(name, category, quantity, minStock, costPrice, sellPrice, new Date().toISOString());
  res.status(201).json({ id: info.lastInsertRowid });
});

app.patch('/api/admin/inventory/:id', requireAdmin, (req, res) => {
  const id = Number(req.params.id);
  const delta = req.body?.delta !== undefined ? Number(req.body.delta) : null;
  const quantity = req.body?.quantity !== undefined ? Number(req.body.quantity) : null;

  if (!Number.isInteger(id)) {
    res.status(400).json({ error: 'معرف غير صالح.' });
    return;
  }

  const item = db.prepare('SELECT * FROM inventory WHERE id = ?').get(id) as InventoryItem | undefined;
  if (!item) {
    res.status(404).json({ error: 'السلعة غير موجودة.' });
    return;
  }

  const nextQty = delta !== null && Number.isInteger(delta)
    ? Math.max(0, item.quantity + delta)
    : quantity !== null && Number.isInteger(quantity) && quantity >= 0
      ? quantity
      : item.quantity;

  db.prepare('UPDATE inventory SET quantity = ?, updated_at = ? WHERE id = ?').run(
    nextQty,
    new Date().toISOString(),
    id
  );
  res.json({ ok: true, quantity: nextQty });
});

app.post('/api/admin/inventory/:id/sell', requireAdmin, (req, res) => {
  const id = Number(req.params.id);
  const qty = Number(req.body?.quantity) || 1;
  if (!Number.isInteger(id) || !Number.isInteger(qty) || qty <= 0) {
    res.status(400).json({ error: 'الكمية غير صالحة.' });
    return;
  }

  const item = db.prepare('SELECT * FROM inventory WHERE id = ?').get(id) as InventoryItem | undefined;
  if (!item) {
    res.status(404).json({ error: 'السلعة غير موجودة.' });
    return;
  }
  if (item.quantity < qty) {
    res.status(400).json({ error: 'الكمية المتوفرة في المخزون غير كافية.' });
    return;
  }

  const now = new Date().toISOString();
  const today = now.slice(0, 10);
  const saleTotal = item.sell_price * qty;

  const tx = db.transaction(() => {
    db.prepare('UPDATE inventory SET quantity = quantity - ?, updated_at = ? WHERE id = ?').run(qty, now, id);
    if (saleTotal > 0) {
      db.prepare(
        `INSERT INTO transactions (type, category, amount, description, customer_id, booking_id, tx_date, created_at)
         VALUES ('income', 'product_sale', ?, ?, NULL, NULL, ?, ?)`
      ).run(saleTotal, `بيع سلعة: ${item.name} (×${qty})`, today, now);
    }
  });

  tx();
  res.json({ ok: true });
});

app.delete('/api/admin/inventory/:id', requireAdmin, (req, res) => {
  const id = Number(req.params.id);
  if (!Number.isInteger(id)) {
    res.status(400).json({ error: 'معرف غير صالح.' });
    return;
  }
  db.prepare('DELETE FROM inventory WHERE id = ?').run(id);
  res.json({ ok: true });
});

// Helper endpoint for formatting WhatsApp URL safely on client if needed
app.get('/api/health', (_req, res) => {
  res.json({ ok: true, formatSample: formatWhatsAppPhone('0612345678', '212') });
});

// ======================= VITE / STATIC SERVING =======================

async function startServer(): Promise<void> {
  const isProd = process.env.NODE_ENV === 'production';
  const distDir = path.resolve(process.cwd(), 'dist');

  if (!isProd) {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else if (fs.existsSync(distDir)) {
    app.use(express.static(distDir));
    app.get('*', (req, res, next) => {
      if (req.path.startsWith('/api/')) {
        next();
        return;
      }
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  const port = Number(process.env.PORT) || 3000;
  app.listen(port, '0.0.0.0', () => {
    console.log(`Barbershop server listening on http://0.0.0.0:${port}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
