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
  SlotsResponse,
  TimeSlot,
  TransactionCategory,
  TransactionItem,
  TransactionType,
  WorkingHour,
} from '../types.ts';

interface StaticStore {
  settings: ShopSettings;
  admin: { email: string; password: string; name: string } | null;
  services: ServiceItem[];
  workingHours: WorkingHour[];
  holidays: HolidayItem[];
  customers: CustomerProfile[];
  bookings: BookingItem[];
  debts: DebtItem[];
  transactions: TransactionItem[];
  inventory: InventoryItem[];
  nextId: number;
}

const STORAGE_KEY = 'barbershop_static_store_v1';

function createInitialStore(): StaticStore {
  const now = new Date().toISOString();
  return {
    settings: {
      id: 1,
      shop_name: 'staile barber shop',
      barber_name: 'الأستاذ كريم',
      shop_phone: '',
      country_code: '212',
      currency: 'د.م',
      slot_duration_mins: 30,
      address: 'الشارع الرئيسي - وسط المدينة',
    },
    admin: null,
    services: [
      { id: 1, name: 'حلاقة شعر عصرية', description: 'قص وتدريج الشعر بالمكينة والمقص مع التصفيف', price: 40, duration_mins: 30, is_active: 1, sort_order: 1 },
      { id: 2, name: 'تشذيب وتحديد اللحية', description: 'تحديد دقيق للحية مع الفوطة الساخنة والزيت', price: 25, duration_mins: 20, is_active: 1, sort_order: 2 },
      { id: 3, name: 'باقة الحلاقة الكاملة', description: 'حلاقة شعر + تحديد اللحية + غسل الشعر والتصفيف', price: 60, duration_mins: 45, is_active: 1, sort_order: 3 },
      { id: 4, name: 'حلاقة الأطفال', description: 'قص شعر لطيف ومرتب للأطفال', price: 30, duration_mins: 25, is_active: 1, sort_order: 4 },
      { id: 5, name: 'تنظيف البشرة بالبخار', description: 'تقشير وقناع منقي للبشرة مع تدليك مريح', price: 50, duration_mins: 30, is_active: 1, sort_order: 5 },
    ],
    workingHours: [
      { day_of_week: 0, day_name_ar: 'الأحد', is_open: 1, open_time: '10:00', close_time: '21:00', break_start: '13:30', break_end: '14:30' },
      { day_of_week: 1, day_name_ar: 'الإثنين', is_open: 1, open_time: '09:30', close_time: '21:30', break_start: '13:30', break_end: '14:30' },
      { day_of_week: 2, day_name_ar: 'الثلاثاء', is_open: 1, open_time: '09:30', close_time: '21:30', break_start: '13:30', break_end: '14:30' },
      { day_of_week: 3, day_name_ar: 'الأربعاء', is_open: 1, open_time: '09:30', close_time: '21:30', break_start: '13:30', break_end: '14:30' },
      { day_of_week: 4, day_name_ar: 'الخميس', is_open: 1, open_time: '09:30', close_time: '22:00', break_start: '13:30', break_end: '14:30' },
      { day_of_week: 5, day_name_ar: 'الجمعة', is_open: 1, open_time: '15:00', close_time: '22:30', break_start: '', break_end: '' },
      { day_of_week: 6, day_name_ar: 'السبت', is_open: 1, open_time: '09:00', close_time: '22:30', break_start: '13:30', break_end: '14:30' },
    ],
    holidays: [],
    customers: [],
    bookings: [],
    debts: [],
    transactions: [],
    inventory: [
      { id: 1, name: 'زيت ترطيب اللحية الطبيعي', category: 'retail', quantity: 12, min_stock: 3, cost_price: 45, sell_price: 80, updated_at: now },
      { id: 2, name: 'شمع تصفيف الشعر غير لامع', category: 'retail', quantity: 8, min_stock: 3, cost_price: 35, sell_price: 65, updated_at: now },
      { id: 3, name: 'شفرات حلاقة أصلية (علبة 100)', category: 'supply', quantity: 5, min_stock: 2, cost_price: 40, sell_price: 0, updated_at: now },
      { id: 4, name: 'كولونيا ما بعد الحلاقة', category: 'supply', quantity: 2, min_stock: 3, cost_price: 50, sell_price: 0, updated_at: now },
    ],
    nextId: 100,
  };
}

function loadStore(): StaticStore {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (raw) {
      return JSON.parse(raw) as StaticStore;
    }
  } catch {
    // Ignore storage read errors
  }
  const initial = createInitialStore();
  saveStore(initial);
  return initial;
}

function saveStore(store: StaticStore): void {
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(store));
  } catch {
    // Ignore storage write errors
  }
}

function normalizePhone(raw: string): string {
  const arabicDigits = '٠١٢٣٤٥٦٧٨٩';
  let converted = raw.trim();
  for (let i = 0; i < 10; i++) {
    converted = converted.replaceAll(arabicDigits[i], String(i));
  }
  const hasPlus = converted.startsWith('+');
  const digitsOnly = converted.replace(/\D/g, '');
  return hasPlus ? `+${digitsOnly}` : digitsOnly;
}

function parseTimeToMins(hhmm: string): number {
  const [h, m] = hhmm.split(':').map(Number);
  return h * 60 + m;
}

function minsToTime(mins: number): string {
  const h = Math.floor(mins / 60);
  const m = mins % 60;
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
}

function computeSlots(store: StaticStore, date: string): SlotsResponse {
  const holiday = store.holidays.find((h) => h.date === date);
  if (holiday) {
    return { date, isHoliday: true, holidayReason: holiday.reason, isOpen: false, openTime: null, closeTime: null, slots: [] };
  }

  const dayOfWeek = new Date(`${date}T12:00:00Z`).getUTCDay();
  const schedule = store.workingHours.find((w) => w.day_of_week === dayOfWeek);
  if (!schedule || schedule.is_open === 0) {
    return { date, isHoliday: false, holidayReason: null, isOpen: false, openTime: null, closeTime: null, slots: [] };
  }

  const step = store.settings.slot_duration_mins >= 10 ? store.settings.slot_duration_mins : 30;
  const openMins = parseTimeToMins(schedule.open_time);
  const closeMins = parseTimeToMins(schedule.close_time);
  const TIME_RE = /^\d{2}:\d{2}$/;
  const hasBreak = TIME_RE.test(schedule.break_start) && TIME_RE.test(schedule.break_end);
  const breakStartMins = hasBreak ? parseTimeToMins(schedule.break_start) : -1;
  const breakEndMins = hasBreak ? parseTimeToMins(schedule.break_end) : -1;

  const bookedSet = new Set(
    store.bookings.filter((b) => b.booking_date === date && b.status !== 'cancelled').map((b) => b.booking_time)
  );

  const slots: TimeSlot[] = [];
  for (let t = openMins; t + step <= closeMins; t += step) {
    if (hasBreak && t >= breakStartMins && t < breakEndMins) continue;
    const time = minsToTime(t);
    slots.push({ time, available: !bookedSet.has(time) });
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

function parseToken(token?: string | null): { role: 'customer' | 'admin'; customerId?: number } | null {
  if (!token || !token.startsWith('static:')) return null;
  const parts = token.split(':');
  if (parts[1] === 'admin') return { role: 'admin' };
  if (parts[1] === 'customer') return { role: 'customer', customerId: Number(parts[2]) };
  return null;
}

export function handleStaticFallback<T>(
  url: string,
  options: RequestInit = {},
  token?: string | null
): T {
  const store = loadStore();
  const method = (options.method || 'GET').toUpperCase();
  const parsedUrl = new URL(url, window.location.origin);
  const path = parsedUrl.pathname;
  const body = options.body ? (JSON.parse(String(options.body)) as Record<string, unknown>) : {};
  const now = new Date().toISOString();
  const today = now.slice(0, 10);

  if (path === '/api/public/overview' && method === 'GET') {
    const activeServices = store.services
      .filter((s) => s.is_active === 1)
      .sort((a, b) => a.sort_order - b.sort_order || a.id - b.id);
    const holidays = store.holidays.filter((h) => h.date >= today).slice(0, 14);
    return {
      settings: store.settings,
      services: activeServices,
      workingHours: [...store.workingHours].sort((a, b) => a.day_of_week - b.day_of_week),
      holidays,
    } as T;
  }

  if (path === '/api/public/slots' && method === 'GET') {
    const date = parsedUrl.searchParams.get('date') || '';
    return computeSlots(store, date) as T;
  }

  if (path === '/api/customer/auth' && method === 'POST') {
    const rawName = String(body.name || '').trim();
    const phone = normalizePhone(String(body.phone || ''));
    if (rawName.length < 2) throw new Error('يرجى إدخال الاسم الكامل (حرفان على الأقل).');
    if (phone.length < 6) throw new Error('يرجى إدخال رقم هاتف صحيح.');

    let customer = store.customers.find((c) => c.phone === phone);
    if (!customer) {
      customer = { id: ++store.nextId, name: rawName, phone, haircuts_count: 0, notes: '', created_at: now };
      store.customers.push(customer);
    } else if (customer.name !== rawName) {
      customer.name = rawName;
    }
    saveStore(store);
    return { token: `static:customer:${customer.id}`, customer } as T;
  }

  if (path === '/api/customer/me' && method === 'GET') {
    const auth = parseToken(token);
    if (!auth || auth.role !== 'customer') throw new Error('يرجى تسجيل الدخول أولاً.');
    const customer = store.customers.find((c) => c.id === auth.customerId);
    if (!customer) throw new Error('حساب الزبون غير موجود.');
    const unpaidDebts = store.debts.filter((d) => d.customer_id === customer.id && d.status !== 'paid');
    const totalDebt = unpaidDebts.reduce((sum, d) => sum + Math.max(0, d.amount - d.paid_amount), 0);
    const bookings = store.bookings
      .filter((b) => b.customer_id === customer.id)
      .map((b) => {
        const svc = store.services.find((s) => s.id === b.service_id);
        return { ...b, service_name: svc?.name || '', service_duration: svc?.duration_mins || 30 };
      })
      .sort((a, b) => `${b.booking_date}${b.booking_time}`.localeCompare(`${a.booking_date}${a.booking_time}`));
    return { customer, totalDebt, unpaidDebts, bookings } as T;
  }

  if (path === '/api/customer/bookings' && method === 'POST') {
    const auth = parseToken(token);
    if (!auth || auth.role !== 'customer' || !auth.customerId) throw new Error('يرجى تسجيل الدخول أولاً.');
    const serviceId = Number(body.serviceId);
    const bookingDate = String(body.bookingDate || '');
    const bookingTime = String(body.bookingTime || '');
    const notes = String(body.notes || '').slice(0, 200);
    const service = store.services.find((s) => s.id === serviceId && s.is_active === 1);
    if (!service) throw new Error('الخدمة المختارة غير متاحة حالياً.');
    const slots = computeSlots(store, bookingDate);
    const slot = slots.slots.find((s) => s.time === bookingTime);
    if (!slot || !slot.available) throw new Error('هذا الموعد غير متاح.');

    const booking: BookingItem = {
      id: ++store.nextId,
      customer_id: auth.customerId,
      service_id: service.id,
      booking_date: bookingDate,
      booking_time: bookingTime,
      status: 'pending',
      price_snapshot: service.price,
      notes,
      created_at: now,
      updated_at: now,
      service_name: service.name,
      service_duration: service.duration_mins,
    };
    store.bookings.push(booking);
    saveStore(store);
    return { booking } as T;
  }

  const cancelMatch = path.match(/^\/api\/customer\/bookings\/(\d+)\/cancel$/);
  if (cancelMatch && method === 'PATCH') {
    const auth = parseToken(token);
    const id = Number(cancelMatch[1]);
    const booking = store.bookings.find((b) => b.id === id && b.customer_id === auth?.customerId);
    if (!booking) throw new Error('الحجز غير موجود.');
    booking.status = 'cancelled';
    booking.updated_at = now;
    saveStore(store);
    return { ok: true } as T;
  }

  if (path === '/api/admin/status' && method === 'GET') {
    return { isConfigured: Boolean(store.admin), usesEnvCredentials: false } as T;
  }

  if (path === '/api/admin/setup' && method === 'POST') {
    const email = String(body.email || '').trim().toLowerCase();
    const password = String(body.password || '');
    const name = String(body.name || 'الحلاق الرئيسي').trim() || 'الحلاق الرئيسي';
    if (store.admin) throw new Error('تم إعداد حساب الحلاق مسبقاً. يرجى تسجيل الدخول.');
    if (!email.includes('@') || password.length < 6) throw new Error('بيانات الإعداد غير صالحة.');
    store.admin = { email, password, name };
    saveStore(store);
    return { token: 'static:admin', admin: { email, name } } as T;
  }

  if (path === '/api/admin/login' && method === 'POST') {
    const email = String(body.email || '').trim().toLowerCase();
    const password = String(body.password || '');
    if (!store.admin) throw new Error('لم يتم إعداد حساب الحلاق بعد.');
    if (store.admin.email !== email || store.admin.password !== password) {
      throw new Error('البريد الإلكتروني أو كلمة المرور غير صحيحة.');
    }
    return { token: 'static:admin', admin: { email: store.admin.email, name: store.admin.name } } as T;
  }

  const auth = parseToken(token);
  if (!auth || auth.role !== 'admin') throw new Error('غير مصرح بالوصول.');

  if (path === '/api/admin/operations' && method === 'GET') {
    const bookings = store.bookings.map((b) => {
      const cust = store.customers.find((c) => c.id === b.customer_id);
      const svc = store.services.find((s) => s.id === b.service_id);
      return {
        ...b,
        customer_name: cust?.name || '',
        customer_phone: cust?.phone || '',
        service_name: svc?.name || '',
        service_duration: svc?.duration_mins || 30,
      };
    });
    const customers = store.customers.map((c) => ({
      ...c,
      total_debt: store.debts
        .filter((d) => d.customer_id === c.id && d.status !== 'paid')
        .reduce((sum, d) => sum + Math.max(0, d.amount - d.paid_amount), 0),
      bookings_count: store.bookings.filter((b) => b.customer_id === c.id && b.status !== 'cancelled').length,
    }));
    return {
      settings: store.settings,
      services: store.services,
      workingHours: store.workingHours,
      holidays: store.holidays,
      bookings,
      customers,
    } as T;
  }

  if (path === '/api/admin/bookings' && method === 'POST') {
    const rawName = String(body.customerName || '').trim();
    const phone = normalizePhone(String(body.customerPhone || ''));
    const serviceId = Number(body.serviceId);
    const bookingDate = String(body.bookingDate || '');
    const bookingTime = String(body.bookingTime || '');
    const notes = String(body.notes || '');
    const service = store.services.find((s) => s.id === serviceId);
    if (!service) throw new Error('الخدمة غير موجودة.');
    let customer = store.customers.find((c) => c.phone === phone);
    if (!customer) {
      customer = { id: ++store.nextId, name: rawName, phone, haircuts_count: 0, notes: '', created_at: now };
      store.customers.push(customer);
    }
    const id = ++store.nextId;
    store.bookings.push({
      id,
      customer_id: customer.id,
      service_id: service.id,
      booking_date: bookingDate,
      booking_time: bookingTime,
      status: 'confirmed',
      price_snapshot: service.price,
      notes,
      created_at: now,
      updated_at: now,
    });
    saveStore(store);
    return { id } as T;
  }

  const bookingStatusMatch = path.match(/^\/api\/admin\/bookings\/(\d+)\/status$/);
  if (bookingStatusMatch && method === 'PATCH') {
    const id = Number(bookingStatusMatch[1]);
    const status = body.status as BookingStatus;
    const paymentMode = (body.paymentMode as 'cash' | 'debt' | 'none') || 'none';
    const booking = store.bookings.find((b) => b.id === id);
    if (!booking) throw new Error('الحجز غير موجود.');
    const prevStatus = booking.status;
    booking.status = status;
    booking.updated_at = now;
    if (status === 'completed' && prevStatus !== 'completed') {
      const cust = store.customers.find((c) => c.id === booking.customer_id);
      const svc = store.services.find((s) => s.id === booking.service_id);
      if (cust) cust.haircuts_count += 1;
      if (paymentMode === 'cash') {
        store.transactions.unshift({
          id: ++store.nextId,
          type: 'income',
          category: 'haircut',
          amount: booking.price_snapshot,
          description: `${svc?.name || 'حلاقة'} - ${cust?.name || ''}`,
          customer_id: booking.customer_id,
          booking_id: booking.id,
          tx_date: booking.booking_date,
          created_at: now,
        });
      } else if (paymentMode === 'debt') {
        store.debts.unshift({
          id: ++store.nextId,
          customer_id: booking.customer_id,
          booking_id: booking.id,
          amount: booking.price_snapshot,
          paid_amount: 0,
          description: `${svc?.name || 'حلاقة'} (${booking.booking_date})`,
          status: 'unpaid',
          created_at: now,
          settled_at: null,
        });
      }
    }
    saveStore(store);
    return { ok: true } as T;
  }

  if (path === '/api/admin/settings' && method === 'PUT') {
    store.settings = { ...store.settings, ...(body as Partial<ShopSettings>), id: 1 };
    saveStore(store);
    return { ok: true } as T;
  }

  if (path === '/api/admin/working-hours' && method === 'PUT') {
    store.workingHours = body.days as WorkingHour[];
    saveStore(store);
    return { ok: true } as T;
  }

  if (path === '/api/admin/holidays' && method === 'POST') {
    const id = ++store.nextId;
    store.holidays.push({ id, date: String(body.date), reason: String(body.reason || 'عطلة'), created_at: now });
    saveStore(store);
    return { id } as T;
  }

  const holidayDelMatch = path.match(/^\/api\/admin\/holidays\/(\d+)$/);
  if (holidayDelMatch && method === 'DELETE') {
    const id = Number(holidayDelMatch[1]);
    store.holidays = store.holidays.filter((h) => h.id !== id);
    saveStore(store);
    return { ok: true } as T;
  }

  if (path === '/api/admin/services' && method === 'POST') {
    const id = ++store.nextId;
    store.services.push({
      id,
      name: String(body.name),
      description: String(body.description || ''),
      price: Number(body.price),
      duration_mins: Number(body.duration_mins),
      is_active: 1,
      sort_order: store.services.length + 1,
    });
    saveStore(store);
    return { id } as T;
  }

  const serviceMatch = path.match(/^\/api\/admin\/services\/(\d+)$/);
  if (serviceMatch && method === 'PUT') {
    const id = Number(serviceMatch[1]);
    const svc = store.services.find((s) => s.id === id);
    if (svc) Object.assign(svc, body);
    saveStore(store);
    return { ok: true } as T;
  }
  if (serviceMatch && method === 'DELETE') {
    const id = Number(serviceMatch[1]);
    store.services = store.services.filter((s) => s.id !== id);
    saveStore(store);
    return { ok: true } as T;
  }

  if (path === '/api/admin/finance' && method === 'GET') {
    const monthPrefix = today.slice(0, 7);
    let todayIncome = 0;
    let monthIncome = 0;
    let monthExpenses = 0;
    let totalIncome = 0;
    let totalExpenses = 0;
    for (const t of store.transactions) {
      if (t.type === 'income') {
        totalIncome += t.amount;
        if (t.tx_date === today) todayIncome += t.amount;
        if (t.tx_date.startsWith(monthPrefix)) monthIncome += t.amount;
      } else {
        totalExpenses += t.amount;
        if (t.tx_date.startsWith(monthPrefix)) monthExpenses += t.amount;
      }
    }
    const debts = store.debts.map((d) => {
      const cust = store.customers.find((c) => c.id === d.customer_id);
      return { ...d, customer_name: cust?.name || '', customer_phone: cust?.phone || '' };
    });
    const outstandingDebts = debts
      .filter((d) => d.status !== 'paid')
      .reduce((sum, d) => sum + Math.max(0, d.amount - d.paid_amount), 0);
    return {
      summary: {
        todayIncome,
        monthIncome,
        monthExpenses,
        netProfit: totalIncome - totalExpenses,
        outstandingDebts,
        lowStockCount: store.inventory.filter((i) => i.quantity <= i.min_stock).length,
      },
      transactions: store.transactions,
      debts,
      inventory: store.inventory,
    } as T;
  }

  if (path === '/api/admin/transactions' && method === 'POST') {
    const id = ++store.nextId;
    store.transactions.unshift({
      id,
      type: body.type as TransactionType,
      category: (body.category as TransactionCategory) || 'other',
      amount: Number(body.amount),
      description: String(body.description || ''),
      customer_id: null,
      booking_id: null,
      tx_date: String(body.tx_date || today),
      created_at: now,
    });
    saveStore(store);
    return { id } as T;
  }

  const txDelMatch = path.match(/^\/api\/admin\/transactions\/(\d+)$/);
  if (txDelMatch && method === 'DELETE') {
    const id = Number(txDelMatch[1]);
    store.transactions = store.transactions.filter((t) => t.id !== id);
    saveStore(store);
    return { ok: true } as T;
  }

  if (path === '/api/admin/debts' && method === 'POST') {
    let customerId = Number(body.customerId);
    if (!customerId) {
      const phone = normalizePhone(String(body.customerPhone || ''));
      const rawName = String(body.customerName || '').trim();
      let cust = store.customers.find((c) => c.phone === phone);
      if (!cust) {
        cust = { id: ++store.nextId, name: rawName, phone, haircuts_count: 0, notes: '', created_at: now };
        store.customers.push(cust);
      }
      customerId = cust.id;
    }
    const id = ++store.nextId;
    store.debts.unshift({
      id,
      customer_id: customerId,
      booking_id: null,
      amount: Number(body.amount),
      paid_amount: 0,
      description: String(body.description || ''),
      status: 'unpaid',
      created_at: now,
      settled_at: null,
    });
    saveStore(store);
    return { id } as T;
  }

  const debtPayMatch = path.match(/^\/api\/admin\/debts\/(\d+)\/pay$/);
  if (debtPayMatch && method === 'POST') {
    const id = Number(debtPayMatch[1]);
    const payAmt = Number(body.amount);
    const debt = store.debts.find((d) => d.id === id);
    if (!debt || debt.status === 'paid') throw new Error('الدين غير موجود أو مسدد بالكامل.');
    const remaining = Math.max(0, debt.amount - debt.paid_amount);
    const actual = Math.min(remaining, payAmt);
    debt.paid_amount += actual;
    if (debt.paid_amount >= debt.amount - 0.001) {
      debt.paid_amount = debt.amount;
      debt.status = 'paid';
      debt.settled_at = now;
    } else {
      debt.status = 'partial';
    }
    const cust = store.customers.find((c) => c.id === debt.customer_id);
    store.transactions.unshift({
      id: ++store.nextId,
      type: 'income',
      category: 'debt_payment',
      amount: actual,
      description: `سداد دين: ${cust?.name || ''} (${debt.description})`,
      customer_id: debt.customer_id,
      booking_id: debt.booking_id,
      tx_date: today,
      created_at: now,
    });
    saveStore(store);
    return { ok: true } as T;
  }

  const debtDelMatch = path.match(/^\/api\/admin\/debts\/(\d+)$/);
  if (debtDelMatch && method === 'DELETE') {
    const id = Number(debtDelMatch[1]);
    store.debts = store.debts.filter((d) => d.id !== id);
    saveStore(store);
    return { ok: true } as T;
  }

  if (path === '/api/admin/inventory' && method === 'POST') {
    const id = ++store.nextId;
    store.inventory.push({
      id,
      name: String(body.name || ''),
      category: (body.category as InventoryCategory) || 'supply',
      quantity: Number(body.quantity) || 0,
      min_stock: Number(body.min_stock) || 0,
      cost_price: Number(body.cost_price) || 0,
      sell_price: Number(body.sell_price) || 0,
      updated_at: now,
    });
    saveStore(store);
    return { id } as T;
  }

  const invSellMatch = path.match(/^\/api\/admin\/inventory\/(\d+)\/sell$/);
  if (invSellMatch && method === 'POST') {
    const id = Number(invSellMatch[1]);
    const qty = Number(body.quantity) || 1;
    const item = store.inventory.find((i) => i.id === id);
    if (!item || item.quantity < qty) throw new Error('الكمية غير كافية.');
    item.quantity -= qty;
    item.updated_at = now;
    if (item.sell_price > 0) {
      store.transactions.unshift({
        id: ++store.nextId,
        type: 'income',
        category: 'product_sale',
        amount: item.sell_price * qty,
        description: `بيع سلعة: ${item.name} (×${qty})`,
        customer_id: null,
        booking_id: null,
        tx_date: today,
        created_at: now,
      });
    }
    saveStore(store);
    return { ok: true } as T;
  }

  const invMatch = path.match(/^\/api\/admin\/inventory\/(\d+)$/);
  if (invMatch && method === 'PATCH') {
    const id = Number(invMatch[1]);
    const item = store.inventory.find((i) => i.id === id);
    if (!item) throw new Error('السلعة غير موجودة.');
    const delta = Number(body.delta || 0);
    item.quantity = Math.max(0, item.quantity + delta);
    item.updated_at = now;
    saveStore(store);
    return { ok: true, quantity: item.quantity } as T;
  }
  if (invMatch && method === 'DELETE') {
    const id = Number(invMatch[1]);
    store.inventory = store.inventory.filter((i) => i.id !== id);
    saveStore(store);
    return { ok: true } as T;
  }

  throw new Error('تعذر تنفيذ العملية في الوضع الثابت.');
}
