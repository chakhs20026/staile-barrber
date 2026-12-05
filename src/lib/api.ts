import { handleStaticFallback } from './staticFallback.ts';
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
  TransactionCategory,
  TransactionItem,
  TransactionType,
  WorkingHour,
} from '../types.ts';

let staticModeDetected = false;

export async function apiFetch<T>(
  url: string,
  options: RequestInit = {},
  token?: string | null
): Promise<T> {
  if (staticModeDetected || token?.startsWith('static:')) {
    return handleStaticFallback<T>(url, options, token);
  }

  const headers = new Headers(options.headers);
  if (options.body && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }
  if (token) {
    headers.set('Authorization', `Bearer ${token}`);
  }

  try {
    const res = await fetch(url, { ...options, headers });
    const contentType = res.headers.get('content-type') || '';
    if (!res.ok && !contentType.includes('application/json') && (res.status === 404 || res.status === 405)) {
      staticModeDetected = true;
      return handleStaticFallback<T>(url, options, token);
    }

    const data = (await res.json().catch(() => ({}))) as { error?: string } & T;
    if (!res.ok) {
      throw new Error(data.error || 'حدث خطأ أثناء الاتصال بالخادم.');
    }
    return data;
  } catch (err) {
    if (window.location.hostname.endsWith('.github.io')) {
      staticModeDetected = true;
      return handleStaticFallback<T>(url, options, token);
    }
    throw err;
  }
}

export function buildWhatsAppUrl(phone: string, message: string, defaultCountryCode = '212'): string {
  const arabicDigits = '٠١٢٣٤٥٦٧٨٩';
  let clean = phone.trim();
  for (let i = 0; i < 10; i++) {
    clean = clean.replaceAll(arabicDigits[i], String(i));
  }
  if (clean.startsWith('+')) {
    clean = clean.slice(1).replace(/\D/g, '');
  } else if (clean.startsWith('00')) {
    clean = clean.slice(2).replace(/\D/g, '');
  } else {
    clean = clean.replace(/\D/g, '');
    if (clean.startsWith('0') && defaultCountryCode) {
      clean = defaultCountryCode.replace(/\D/g, '') + clean.slice(1);
    }
  }
  return `https://wa.me/${clean}?text=${encodeURIComponent(message)}`;
}

export function getNextDays(count = 10): Array<{ date: string; dayName: string; dayNum: string; isToday: boolean; isTomorrow: boolean }> {
  const daysAr = ['الأحد', 'الإثنين', 'الثلاثاء', 'الأربعاء', 'الخميس', 'الجمعة', 'السبت'];
  const result = [];
  const now = new Date();
  for (let i = 0; i < count; i++) {
    const d = new Date(now);
    d.setDate(now.getDate() + i);
    const yyyy = d.getFullYear();
    const mm = String(d.getMonth() + 1).padStart(2, '0');
    const dd = String(d.getDate()).padStart(2, '0');
    result.push({
      date: `${yyyy}-${mm}-${dd}`,
      dayName: i === 0 ? 'اليوم' : i === 1 ? 'غداً' : daysAr[d.getDay()],
      dayNum: String(d.getDate()),
      isToday: i === 0,
      isTomorrow: i === 1,
    });
  }
  return result;
}

export function getTodayIso(): string {
  const now = new Date();
  const yyyy = now.getFullYear();
  const mm = String(now.getMonth() + 1).padStart(2, '0');
  const dd = String(now.getDate()).padStart(2, '0');
  return `${yyyy}-${mm}-${dd}`;
}

export const publicApi = {
  getOverview: () =>
    apiFetch<{
      settings: ShopSettings;
      services: ServiceItem[];
      workingHours: WorkingHour[];
      holidays: HolidayItem[];
    }>('/api/public/overview'),
  getSlots: (date: string) => apiFetch<SlotsResponse>(`/api/public/slots?date=${encodeURIComponent(date)}`),
};

export const customerApi = {
  auth: (name: string, phone: string) =>
    apiFetch<{ token: string; customer: CustomerProfile }>('/api/customer/auth', {
      method: 'POST',
      body: JSON.stringify({ name, phone }),
    }),
  getMe: (token: string) =>
    apiFetch<{
      customer: CustomerProfile;
      totalDebt: number;
      unpaidDebts: DebtItem[];
      bookings: BookingItem[];
    }>('/api/customer/me', {}, token),
  createBooking: (
    token: string,
    payload: { serviceId: number; bookingDate: string; bookingTime: string; notes?: string }
  ) =>
    apiFetch<{ booking: BookingItem }>(
      '/api/customer/bookings',
      { method: 'POST', body: JSON.stringify(payload) },
      token
    ),
  cancelBooking: (token: string, id: number) =>
    apiFetch<{ ok: boolean }>(`/api/customer/bookings/${id}/cancel`, { method: 'PATCH' }, token),
};

export const adminApi = {
  getStatus: () => apiFetch<{ isConfigured: boolean; usesEnvCredentials: boolean }>('/api/admin/status'),
  setup: (payload: { email: string; password: string; name: string }) =>
    apiFetch<{ token: string; admin: { email: string; name: string } }>('/api/admin/setup', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  login: (payload: { email: string; password: string }) =>
    apiFetch<{ token: string; admin: { email: string; name: string } }>('/api/admin/login', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  getOperations: (token: string) =>
    apiFetch<{
      settings: ShopSettings;
      services: ServiceItem[];
      workingHours: WorkingHour[];
      holidays: HolidayItem[];
      bookings: BookingItem[];
      customers: CustomerProfile[];
    }>('/api/admin/operations', {}, token),
  createBooking: (
    token: string,
    payload: {
      customerName: string;
      customerPhone: string;
      serviceId: number;
      bookingDate: string;
      bookingTime: string;
      notes?: string;
    }
  ) =>
    apiFetch<{ id: number }>(
      '/api/admin/bookings',
      { method: 'POST', body: JSON.stringify(payload) },
      token
    ),
  updateBookingStatus: (
    token: string,
    id: number,
    status: BookingStatus,
    paymentMode: 'cash' | 'debt' | 'none' = 'none'
  ) =>
    apiFetch<{ ok: boolean }>(
      `/api/admin/bookings/${id}/status`,
      { method: 'PATCH', body: JSON.stringify({ status, paymentMode }) },
      token
    ),
  updateSettings: (token: string, settings: ShopSettings) =>
    apiFetch<{ ok: boolean }>(
      '/api/admin/settings',
      { method: 'PUT', body: JSON.stringify(settings) },
      token
    ),
  updateWorkingHours: (token: string, days: WorkingHour[]) =>
    apiFetch<{ ok: boolean }>(
      '/api/admin/working-hours',
      { method: 'PUT', body: JSON.stringify({ days }) },
      token
    ),
  addHoliday: (token: string, date: string, reason: string) =>
    apiFetch<{ id: number }>(
      '/api/admin/holidays',
      { method: 'POST', body: JSON.stringify({ date, reason }) },
      token
    ),
  deleteHoliday: (token: string, id: number) =>
    apiFetch<{ ok: boolean }>(`/api/admin/holidays/${id}`, { method: 'DELETE' }, token),
  addService: (
    token: string,
    payload: { name: string; description: string; price: number; duration_mins: number }
  ) =>
    apiFetch<{ id: number }>(
      '/api/admin/services',
      { method: 'POST', body: JSON.stringify(payload) },
      token
    ),
  updateService: (token: string, id: number, payload: Partial<ServiceItem>) =>
    apiFetch<{ ok: boolean }>(
      `/api/admin/services/${id}`,
      { method: 'PUT', body: JSON.stringify(payload) },
      token
    ),
  deleteService: (token: string, id: number) =>
    apiFetch<{ ok: boolean }>(`/api/admin/services/${id}`, { method: 'DELETE' }, token),
  getFinance: (token: string) =>
    apiFetch<{
      summary: {
        todayIncome: number;
        monthIncome: number;
        monthExpenses: number;
        netProfit: number;
        outstandingDebts: number;
        lowStockCount: number;
      };
      transactions: TransactionItem[];
      debts: DebtItem[];
      inventory: InventoryItem[];
    }>('/api/admin/finance', {}, token),
  addTransaction: (
    token: string,
    payload: { type: TransactionType; category: TransactionCategory; amount: number; description: string; tx_date: string }
  ) =>
    apiFetch<{ id: number }>(
      '/api/admin/transactions',
      { method: 'POST', body: JSON.stringify(payload) },
      token
    ),
  deleteTransaction: (token: string, id: number) =>
    apiFetch<{ ok: boolean }>(`/api/admin/transactions/${id}`, { method: 'DELETE' }, token),
  addDebt: (
    token: string,
    payload: { customerId?: number; customerName?: string; customerPhone?: string; amount: number; description: string }
  ) =>
    apiFetch<{ id: number }>(
      '/api/admin/debts',
      { method: 'POST', body: JSON.stringify(payload) },
      token
    ),
  payDebt: (token: string, id: number, amount: number) =>
    apiFetch<{ ok: boolean }>(
      `/api/admin/debts/${id}/pay`,
      { method: 'POST', body: JSON.stringify({ amount }) },
      token
    ),
  deleteDebt: (token: string, id: number) =>
    apiFetch<{ ok: boolean }>(`/api/admin/debts/${id}`, { method: 'DELETE' }, token),
  addInventory: (
    token: string,
    payload: {
      name: string;
      category: InventoryCategory;
      quantity: number;
      min_stock: number;
      cost_price: number;
      sell_price: number;
    }
  ) =>
    apiFetch<{ id: number }>(
      '/api/admin/inventory',
      { method: 'POST', body: JSON.stringify(payload) },
      token
    ),
  updateInventoryQty: (token: string, id: number, delta: number) =>
    apiFetch<{ ok: boolean; quantity: number }>(
      `/api/admin/inventory/${id}`,
      { method: 'PATCH', body: JSON.stringify({ delta }) },
      token
    ),
  sellInventory: (token: string, id: number, quantity = 1) =>
    apiFetch<{ ok: boolean }>(
      `/api/admin/inventory/${id}/sell`,
      { method: 'POST', body: JSON.stringify({ quantity }) },
      token
    ),
  deleteInventory: (token: string, id: number) =>
    apiFetch<{ ok: boolean }>(`/api/admin/inventory/${id}`, { method: 'DELETE' }, token),
};
