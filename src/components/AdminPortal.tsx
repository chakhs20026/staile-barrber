import React, { useEffect, useState } from 'react';
import {
  ArrowRight,
  CalendarRange,
  Lock,
  LogOut,
  Scissors,
  ShieldCheck,
  Wallet,
} from 'lucide-react';
import { adminApi } from '../lib/api.ts';
import type {
  BookingItem,
  CustomerProfile,
  HolidayItem,
  ServiceItem,
  ShopSettings,
  WorkingHour,
} from '../types.ts';
import AdminOperations from './AdminOperations.tsx';
import AdminFinance from './AdminFinance.tsx';

interface AdminPortalProps {
  onBackToCustomer: () => void;
}

type AdminInterface = 'operations' | 'finance';

export default function AdminPortal({ onBackToCustomer }: AdminPortalProps) {
  const [checkingStatus, setCheckingStatus] = useState(true);
  const [isConfigured, setIsConfigured] = useState(true);
  const [adminToken, setAdminToken] = useState<string | null>(null);
  const [adminInfo, setAdminInfo] = useState<{ email: string; name: string } | null>(null);

  // Login / Setup form
  const [name, setName] = useState('الحلاق الرئيسي');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [authError, setAuthError] = useState<string | null>(null);
  const [authSubmitting, setAuthSubmitting] = useState(false);

  // Workspace state (Interface 2 vs Interface 3)
  const [activeInterface, setActiveInterface] = useState<AdminInterface>('operations');
  const [loadingData, setLoadingData] = useState(false);

  const [settings, setSettings] = useState<ShopSettings | null>(null);
  const [services, setServices] = useState<ServiceItem[]>([]);
  const [workingHours, setWorkingHours] = useState<WorkingHour[]>([]);
  const [holidays, setHolidays] = useState<HolidayItem[]>([]);
  const [bookings, setBookings] = useState<BookingItem[]>([]);
  const [customers, setCustomers] = useState<CustomerProfile[]>([]);

  useEffect(() => {
    adminApi
      .getStatus()
      .then((res) => {
        setIsConfigured(res.isConfigured);
      })
      .catch(() => {
        setIsConfigured(true);
      })
      .finally(() => setCheckingStatus(false));
  }, []);

  const loadOperations = async (token: string) => {
    setLoadingData(true);
    try {
      const data = await adminApi.getOperations(token);
      setSettings(data.settings);
      setServices(data.services);
      setWorkingHours(data.workingHours);
      setHolidays(data.holidays);
      setBookings(data.bookings);
      setCustomers(data.customers);
    } finally {
      setLoadingData(false);
    }
  };

  const handleAuthSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setAuthError(null);
    setAuthSubmitting(true);
    try {
      const res = isConfigured
        ? await adminApi.login({ email, password })
        : await adminApi.setup({ email, password, name });
      setAdminToken(res.token);
      setAdminInfo(res.admin);
      setIsConfigured(true);
      setPassword('');
      await loadOperations(res.token);
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : 'تعذر تسجيل الدخول.');
    } finally {
      setAuthSubmitting(false);
    }
  };

  const handleLogout = () => {
    setAdminToken(null);
    setAdminInfo(null);
    setSettings(null);
    setEmail('');
    setPassword('');
  };

  if (checkingStatus) {
    return (
      <div className="min-h-screen bg-[#FAF9F6] flex items-center justify-center p-4">
        <div className="w-full max-w-md h-64 rounded-3xl bg-white border border-[#E6E2D8] animate-pulse" />
      </div>
    );
  }

  if (!adminToken) {
    return (
      <div className="min-h-screen bg-[#FAF9F6] flex flex-col items-center justify-center p-4">
        <div className="w-full max-w-md bg-white border border-[#E6E2D8] rounded-3xl p-6 sm:p-8 space-y-6">
          <div className="flex items-center justify-between">
            <div className="w-11 h-11 rounded-2xl bg-[#171614] text-white flex items-center justify-center">
              {isConfigured ? <Lock className="w-5 h-5" /> : <ShieldCheck className="w-5 h-5" />}
            </div>
            <button
              type="button"
              onClick={onBackToCustomer}
              className="min-h-[40px] px-3 text-xs font-semibold text-[#57534E] hover:text-[#171614] flex items-center gap-1.5 cursor-pointer"
            >
              <ArrowRight className="w-4 h-4" />
              <span>واجهة الزبائن</span>
            </button>
          </div>

          <div>
            <h1 className="font-display text-2xl font-extrabold text-[#171614]">
              {isConfigured ? 'دخول الحلاق والإدارة' : 'إعداد حساب الحلاق لأول مرة'}
            </h1>
            <p className="text-sm text-[#57534E] mt-1.5 leading-relaxed">
              {isConfigured
                ? 'أدخل البريد الإلكتروني وكلمة المرور الخاصة بالحلاق للوصول إلى إدارة الحجوزات والمالية.'
                : 'أنشئ بريدك الإلكتروني وكلمة المرور الخاصة بلوحة الحلاق. ستُحفظ بشكل مشفر وآمن ولن تظهر للزبائن.'}
            </p>
          </div>

          <form onSubmit={handleAuthSubmit} className="space-y-4">
            {!isConfigured && (
              <div>
                <label className="block text-xs font-semibold text-[#57534E] mb-1.5">اسم الحلاق</label>
                <input
                  type="text"
                  required
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  className="w-full min-h-[46px] px-3.5 rounded-xl border border-[#D6D1C7] bg-[#FAF9F6] text-sm"
                />
              </div>
            )}

            <div>
              <label className="block text-xs font-semibold text-[#57534E] mb-1.5">البريد الإلكتروني</label>
              <input
                type="email"
                required
                dir="ltr"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="barber@example.com"
                className="w-full min-h-[46px] px-3.5 rounded-xl border border-[#D6D1C7] bg-[#FAF9F6] text-sm text-right font-mono-nums"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-[#57534E] mb-1.5">كلمة المرور</label>
              <input
                type="password"
                required
                minLength={6}
                dir="ltr"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="••••••"
                className="w-full min-h-[46px] px-3.5 rounded-xl border border-[#D6D1C7] bg-[#FAF9F6] text-sm text-right"
              />
            </div>

            {authError && (
              <p className="text-xs font-semibold text-red-700 bg-red-50 border border-red-200 rounded-xl p-3">
                {authError}
              </p>
            )}

            <button
              type="submit"
              disabled={authSubmitting}
              className="w-full min-h-[48px] bg-[#171614] hover:bg-[#2C2A26] text-white font-bold text-sm rounded-xl transition-colors disabled:opacity-60 cursor-pointer"
            >
              {authSubmitting
                ? 'جاري التحقق...'
                : isConfigured
                  ? 'دخول للوحة الحلاق'
                  : 'حفظ الحساب والدخول'}
            </button>
          </form>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-[#FAF9F6] text-[#171614] pb-20 lg:pb-0 lg:flex">
      {/* Desktop Sidebar */}
      <aside className="hidden lg:flex lg:w-64 lg:flex-col lg:fixed lg:inset-y-0 lg:right-0 bg-white border-l border-[#E6E2D8] p-5 justify-between z-30">
        <div className="space-y-8">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-[#171614] text-white flex items-center justify-center shrink-0">
              <Scissors className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <p className="font-display font-bold text-sm text-[#171614] truncate">
                {settings?.shop_name || 'إدارة الصالون'}
              </p>
              <p className="text-xs text-[#78716C] truncate">{adminInfo?.name}</p>
            </div>
          </div>

          <nav className="space-y-1.5">
            <button
              type="button"
              onClick={() => setActiveInterface('operations')}
              className={`w-full min-h-[46px] px-3.5 rounded-xl text-sm font-semibold flex items-center gap-2.5 transition-colors cursor-pointer ${
                activeInterface === 'operations'
                  ? 'bg-[#171614] text-white'
                  : 'text-[#57534E] hover:bg-[#FAF9F6]'
              }`}
            >
              <CalendarRange className="w-4 h-4" />
              <span>الحجوزات والأوقات</span>
            </button>
            <button
              type="button"
              onClick={() => setActiveInterface('finance')}
              className={`w-full min-h-[46px] px-3.5 rounded-xl text-sm font-semibold flex items-center gap-2.5 transition-colors cursor-pointer ${
                activeInterface === 'finance'
                  ? 'bg-[#171614] text-white'
                  : 'text-[#57534E] hover:bg-[#FAF9F6]'
              }`}
            >
              <Wallet className="w-4 h-4" />
              <span>المالية والديون والسلع</span>
            </button>
          </nav>
        </div>

        <div className="space-y-2 pt-4 border-t border-[#F0EDE6]">
          <button
            type="button"
            onClick={onBackToCustomer}
            className="w-full min-h-[42px] px-3.5 rounded-xl text-xs font-semibold text-[#57534E] hover:bg-[#FAF9F6] flex items-center gap-2 cursor-pointer"
          >
            <ArrowRight className="w-4 h-4" />
            <span>معاينة واجهة الزبائن</span>
          </button>
          <button
            type="button"
            onClick={handleLogout}
            className="w-full min-h-[42px] px-3.5 rounded-xl text-xs font-semibold text-red-700 hover:bg-red-50 flex items-center gap-2 cursor-pointer"
          >
            <LogOut className="w-4 h-4" />
            <span>تسجيل الخروج</span>
          </button>
        </div>
      </aside>

      {/* Main Content Area */}
      <div className="flex-1 lg:mr-64 min-w-0">
        {/* Top Bar */}
        <header className="sticky top-0 z-20 bg-[#FAF9F6]/90 backdrop-blur-md border-b border-[#E6E2D8]">
          <div className="max-w-6xl mx-auto px-4 sm:px-6 h-14 flex items-center justify-between gap-4">
            <h1 className="font-display font-bold text-base sm:text-lg text-[#171614] truncate">
              {activeInterface === 'operations'
                ? 'لوحة الحلاق · الحجوزات والأوقات والخدمات'
                : 'لوحة الحلاق · المالية والديون والسلع'}
            </h1>

            <div className="flex items-center gap-2 lg:hidden shrink-0">
              <button
                type="button"
                onClick={onBackToCustomer}
                className="min-h-[38px] px-2.5 text-xs font-semibold text-[#57534E] bg-[#EFECE4] rounded-lg cursor-pointer"
              >
                الزبائن
              </button>
              <button
                type="button"
                onClick={handleLogout}
                className="min-h-[38px] min-w-[38px] flex items-center justify-center text-red-700 bg-red-50 rounded-lg cursor-pointer"
                aria-label="خروج"
              >
                <LogOut className="w-4 h-4" />
              </button>
            </div>
          </div>
        </header>

        <main className="max-w-6xl mx-auto px-4 sm:px-6 py-5 sm:py-8">
          {loadingData || !settings ? (
            <div className="space-y-4">
              <div className="h-24 rounded-3xl bg-white border border-[#E6E2D8] animate-pulse" />
              <div className="h-64 rounded-3xl bg-white border border-[#E6E2D8] animate-pulse" />
            </div>
          ) : activeInterface === 'operations' ? (
            <AdminOperations
              token={adminToken}
              settings={settings}
              services={services}
              workingHours={workingHours}
              holidays={holidays}
              bookings={bookings}
              customers={customers}
              onRefresh={() => loadOperations(adminToken)}
            />
          ) : (
            <AdminFinance
              token={adminToken}
              settings={settings}
              customers={customers}
              onRefreshOperations={() => loadOperations(adminToken)}
            />
          )}
        </main>
      </div>

      {/* Mobile Bottom Switcher between Interface 2 and Interface 3 */}
      <nav
        aria-label="أقسام الإدارة"
        className="lg:hidden fixed bottom-0 left-0 right-0 z-40 bg-white/95 backdrop-blur-md border-t border-[#E6E2D8] pb-safe"
      >
        <div className="grid grid-cols-2 h-16">
          <button
            type="button"
            onClick={() => setActiveInterface('operations')}
            className={`flex flex-col items-center justify-center gap-1 text-xs font-semibold cursor-pointer ${
              activeInterface === 'operations' ? 'text-[#B45309] font-bold' : 'text-[#57534E]'
            }`}
          >
            <CalendarRange className="w-5 h-5" />
            <span>الحجوزات والخدمات</span>
          </button>
          <button
            type="button"
            onClick={() => setActiveInterface('finance')}
            className={`flex flex-col items-center justify-center gap-1 text-xs font-semibold cursor-pointer ${
              activeInterface === 'finance' ? 'text-[#B45309] font-bold' : 'text-[#57534E]'
            }`}
          >
            <Wallet className="w-5 h-5" />
            <span>المالية والديون والسلع</span>
          </button>
        </div>
      </nav>
    </div>
  );
}
