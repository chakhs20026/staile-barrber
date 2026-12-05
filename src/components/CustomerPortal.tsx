import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  Calendar,
  CheckCircle2,
  ChevronLeft,
  Clock,
  CreditCard,
  LogOut,
  MapPin,
  Phone,
  Scissors,
  User,
  X,
} from 'lucide-react';
import { customerApi, getNextDays, getTodayIso, publicApi } from '../lib/api.ts';
import heroBannerImg from '../assets/images/barber_hero_banner_1796085315236.jpg';
import toolsCraftImg from '../assets/images/barber_tools_craft_1796085314920.jpg';
import type {
  BookingItem,
  BookingStatus,
  CustomerProfile,
  DebtItem,
  HolidayItem,
  ServiceItem,
  ShopSettings,
  SlotsResponse,
  WorkingHour,
} from '../types.ts';

interface CustomerPortalProps {
  onOpenAdmin: () => void;
}

type MobileTab = 'book' | 'services' | 'account';

const STATUS_LABELS: Record<BookingStatus, { label: string; colorClass: string }> = {
  pending: { label: 'في انتظار التأكيد', colorClass: 'text-amber-800 bg-amber-50 border-amber-200' },
  confirmed: { label: 'موعد مؤكد', colorClass: 'text-emerald-800 bg-emerald-50 border-emerald-200' },
  turn_now: { label: 'حان دورك الآن!', colorClass: 'text-white bg-[#B45309] border-[#B45309]' },
  completed: { label: 'حلاقة مكتملة', colorClass: 'text-stone-700 bg-stone-100 border-stone-200' },
  cancelled: { label: 'ملغي', colorClass: 'text-red-800 bg-red-50 border-red-200' },
};

export default function CustomerPortal({ onOpenAdmin }: CustomerPortalProps) {
  const [settings, setSettings] = useState<ShopSettings>({
    id: 1,
    shop_name: 'staile barber shop',
    barber_name: 'الأستاذ كريم',
    shop_phone: '',
    country_code: '212',
    currency: 'د.م',
    slot_duration_mins: 30,
    address: 'الشارع الرئيسي - وسط المدينة',
  });
  const [services, setServices] = useState<ServiceItem[]>([]);
  const [workingHours, setWorkingHours] = useState<WorkingHour[]>([]);
  const [holidays, setHolidays] = useState<HolidayItem[]>([]);
  const [loadingOverview, setLoadingOverview] = useState(true);

  const days = useMemo(() => getNextDays(10), []);
  const [selectedDate, setSelectedDate] = useState<string>(days[0].date);
  const [selectedServiceId, setSelectedServiceId] = useState<number | null>(null);
  const [selectedTime, setSelectedTime] = useState<string | null>(null);
  const [bookingNotes, setBookingNotes] = useState('');
  const [slotsData, setSlotsData] = useState<SlotsResponse | null>(null);
  const [loadingSlots, setLoadingSlots] = useState(false);

  // Customer session kept safely in React state (no localStorage token leakage)
  const [customerToken, setCustomerToken] = useState<string | null>(null);
  const [customer, setCustomer] = useState<CustomerProfile | null>(null);
  const [totalDebt, setTotalDebt] = useState(0);
  const [unpaidDebts, setUnpaidDebts] = useState<DebtItem[]>([]);
  const [myBookings, setMyBookings] = useState<BookingItem[]>([]);

  // Auth form fields
  const [authName, setAuthName] = useState('');
  const [authPhone, setAuthPhone] = useState('');
  const [authLoading, setAuthLoading] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);

  // Booking feedback
  const [bookingSubmitting, setBookingSubmitting] = useState(false);
  const [bookingMessage, setBookingMessage] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  // Mobile bottom navigation tab
  const [mobileTab, setMobileTab] = useState<MobileTab>('book');

  const [heroImgFailed, setHeroImgFailed] = useState(false);
  const [toolsImgFailed, setToolsImgFailed] = useState(false);

  useEffect(() => {
    let active = true;
    publicApi
      .getOverview()
      .then((data) => {
        if (!active) return;
        setSettings(data.settings);
        setServices(data.services);
        setWorkingHours(data.workingHours);
        setHolidays(data.holidays);
        if (data.services.length > 0 && selectedServiceId === null) {
          setSelectedServiceId(data.services[0].id);
        }
      })
      .catch(() => {
        // Keep clean fallback state
      })
      .finally(() => {
        if (active) setLoadingOverview(false);
      });
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    let active = true;
    setLoadingSlots(true);
    setSelectedTime(null);
    publicApi
      .getSlots(selectedDate)
      .then((data) => {
        if (active) setSlotsData(data);
      })
      .catch(() => {
        if (active) setSlotsData(null);
      })
      .finally(() => {
        if (active) setLoadingSlots(false);
      });
    return () => {
      active = false;
    };
  }, [selectedDate]);

  const refreshCustomerProfile = async (token: string) => {
    const me = await customerApi.getMe(token);
    setCustomer(me.customer);
    setTotalDebt(me.totalDebt);
    setUnpaidDebts(me.unpaidDebts);
    setMyBookings(me.bookings);
  };

  const handleCustomerLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setAuthError(null);
    setAuthLoading(true);
    try {
      const res = await customerApi.auth(authName, authPhone);
      setCustomerToken(res.token);
      await refreshCustomerProfile(res.token);
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : 'تعذر تسجيل الدخول.');
    } finally {
      setAuthLoading(false);
    }
  };

  const handleConfirmBooking = async (e: React.FormEvent) => {
    e.preventDefault();
    setBookingMessage(null);
    if (!selectedServiceId || !selectedTime) {
      setBookingMessage({ type: 'error', text: 'يرجى اختيار الخدمة والتوقيت المناسب أولاً.' });
      return;
    }

    setBookingSubmitting(true);
    try {
      let activeToken = customerToken;
      if (!activeToken) {
        if (authName.trim().length < 2 || authPhone.trim().length < 6) {
          setBookingMessage({
            type: 'error',
            text: 'يرجى إدخال اسمك الكامل ورقم هاتفك لإتمام الحجز.',
          });
          setBookingSubmitting(false);
          return;
        }
        const authRes = await customerApi.auth(authName, authPhone);
        activeToken = authRes.token;
        setCustomerToken(activeToken);
      }

      await customerApi.createBooking(activeToken, {
        serviceId: selectedServiceId,
        bookingDate: selectedDate,
        bookingTime: selectedTime,
        notes: bookingNotes,
      });

      setBookingNotes('');
      setSelectedTime(null);
      const [freshSlots] = await Promise.all([
        publicApi.getSlots(selectedDate),
        refreshCustomerProfile(activeToken),
      ]);
      setSlotsData(freshSlots);
      setBookingMessage({
        type: 'success',
        text: 'تم تسجيل حجزك بنجاح! يمكنك متابعة حالة دورك من قسم حسابي.',
      });
    } catch (err) {
      setBookingMessage({
        type: 'error',
        text: err instanceof Error ? err.message : 'تعذر تأكيد الحجز.',
      });
    } finally {
      setBookingSubmitting(false);
    }
  };

  const handleCancelBooking = async (bookingId: number) => {
    if (!customerToken) return;
    try {
      await customerApi.cancelBooking(customerToken, bookingId);
      const [freshSlots] = await Promise.all([
        publicApi.getSlots(selectedDate),
        refreshCustomerProfile(customerToken),
      ]);
      setSlotsData(freshSlots);
    } catch (err) {
      setBookingMessage({
        type: 'error',
        text: err instanceof Error ? err.message : 'تعذر إلغاء الموعد.',
      });
    }
  };

  const handleLogout = () => {
    setCustomerToken(null);
    setCustomer(null);
    setTotalDebt(0);
    setUnpaidDebts([]);
    setMyBookings([]);
    setAuthName('');
    setAuthPhone('');
    setAuthError(null);
  };

  const selectedService = services.find((s) => s.id === selectedServiceId) ?? null;

  const todayIso = getTodayIso();
  const nowHHMM = useMemo(() => {
    const d = new Date();
    return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
  }, []);

  const visibleSlots = useMemo(() => {
    if (!slotsData) return [];
    return slotsData.slots.map((slot) => {
      const isPastToday = selectedDate === todayIso && slot.time <= nowHHMM;
      return {
        ...slot,
        available: slot.available && !isPastToday,
      };
    });
  }, [slotsData, selectedDate, todayIso, nowHHMM]);

  const scrollToSection = (id: string, tab: MobileTab) => {
    setMobileTab(tab);
    const el = document.getElementById(id);
    if (el) el.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  return (
    <div className="min-h-screen bg-[#FAF9F6] text-[#171614] pb-24 md:pb-0">
      {/* Top Bar Contract: 3 zones separated by gap-8 */}
      <header className="sticky top-0 z-30 bg-[#FAF9F6]/90 backdrop-blur-md border-b border-[#E6E2D8]">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 h-14 flex items-center justify-between gap-8">
          <a
            href="#top"
            dir="ltr"
            className="font-display text-lg font-bold tracking-tight text-[#171614] whitespace-nowrap shrink-0"
          >
            {settings.shop_name}
          </a>

          <nav className="hidden md:flex items-center gap-6 text-sm font-medium text-[#57534E]">
            <button
              type="button"
              onClick={() => scrollToSection('book-section', 'book')}
              className="hover:text-[#171614] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              حجز موعد
            </button>
            <button
              type="button"
              onClick={() => scrollToSection('services-section', 'services')}
              className="hover:text-[#171614] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              الخدمات والأسعار
            </button>
            <button
              type="button"
              onClick={() => scrollToSection('account-section', 'account')}
              className="hover:text-[#171614] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              حسابي والديون
            </button>
            <button
              type="button"
              onClick={() => scrollToSection('hours-section', 'book')}
              className="hover:text-[#171614] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              أوقات العمل
            </button>
          </nav>

          <div className="flex items-center shrink-0">
            <button
              type="button"
              onClick={() =>
                customer
                  ? scrollToSection('account-section', 'account')
                  : scrollToSection('book-section', 'book')
              }
              className="min-h-[40px] px-4 py-2 text-xs sm:text-sm font-semibold text-white bg-[#171614] rounded-xl hover:bg-[#2C2A26] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              {customer ? customer.name : 'احجز موعدك'}
            </button>
          </div>
        </div>
      </header>

      <main id="top" className="max-w-6xl mx-auto px-4 sm:px-6 py-6 sm:py-10 space-y-10">
        {/* Hero Split */}
        <section className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
          <div className="lg:col-span-6 bg-white border border-[#E6E2D8] rounded-3xl p-6 sm:p-8 flex flex-col justify-between">
            <div className="space-y-4">
              <div className="flex items-center gap-2 text-xs text-[#78716C] font-medium">
                <span>بإشراف {settings.barber_name}</span>
                <span aria-hidden="true">·</span>
                <span>{settings.address}</span>
              </div>

              <h1
                className="font-display text-3xl sm:text-4xl font-extrabold text-[#171614] leading-snug"
                style={{ textWrap: 'balance' }}
              >
                حلاقة متقنة وموعدك محجوز بضغطة زر
              </h1>

              <p className="text-[15px] leading-relaxed text-[#57534E] max-w-xl">
                اختر الخدمة والتوقيت المناسب لك، وتابع عدد حلاقاتك وحالتك المالية مباشرة عبر رقم هاتفك فقط دون أي تعقيد.
              </p>
            </div>

            <div className="pt-6 mt-6 border-t border-[#F0EDE6] flex flex-wrap items-center gap-3">
              <button
                type="button"
                onClick={() => scrollToSection('book-section', 'book')}
                className="min-h-[48px] px-6 py-3 bg-[#B45309] hover:bg-[#92400E] text-white font-semibold text-sm rounded-xl transition-colors flex items-center gap-2 cursor-pointer"
              >
                <Calendar className="w-4 h-4" />
                <span>احجز موعداً الآن</span>
              </button>
              <button
                type="button"
                onClick={() => scrollToSection('account-section', 'account')}
                className="min-h-[48px] px-5 py-3 bg-[#F3F1EC] hover:bg-[#E6E2D8] text-[#171614] font-semibold text-sm rounded-xl transition-colors flex items-center gap-2 cursor-pointer"
              >
                <User className="w-4 h-4" />
                <span>{customer ? 'ملفي وسجل الديون' : 'دخول برقم الهاتف'}</span>
              </button>
            </div>
          </div>

          <div className="lg:col-span-6 rounded-3xl overflow-hidden border border-[#E6E2D8] bg-[#171614] min-h-[220px] lg:min-h-[320px] relative">
            {!heroImgFailed ? (
              <img
                src={heroBannerImg}
                alt={settings.shop_name}
                referrerPolicy="no-referrer"
                onError={() => setHeroImgFailed(true)}
                className="w-full h-full object-cover"
              />
            ) : (
              <div className="w-full h-full flex flex-col items-center justify-center p-8 text-stone-300 gap-3">
                <Scissors className="w-10 h-10 text-[#D97706]" />
                <span className="font-display text-xl font-bold">{settings.shop_name}</span>
              </div>
            )}
            <div className="absolute inset-0 bg-gradient-to-t from-black/75 via-black/20 to-transparent pointer-events-none" />
            <div className="absolute bottom-4 right-5 left-5 flex items-center justify-between text-white text-xs sm:text-sm">
              <span className="font-medium">
                {slotsData?.isOpen
                  ? `مفتوح اليوم: ${slotsData.openTime} – ${slotsData.closeTime}`
                  : slotsData?.isHoliday
                    ? `عطلة: ${slotsData.holidayReason}`
                    : 'تحقق من أوقات العمل اليوم'}
              </span>
              <span className="font-mono-nums text-stone-200">{services.length} خدمات متاحة</span>
            </div>
          </div>
        </section>

        {/* Customer Account Section (Phone + Name Login, Haircuts Count & Debt Status) */}
        <section
          id="account-section"
          className={`${mobileTab === 'account' ? 'block' : 'block'} bg-white border border-[#E6E2D8] rounded-3xl p-5 sm:p-8`}
        >
          {!customer ? (
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-center">
              <div className="lg:col-span-5 space-y-2">
                <h2 className="font-display text-xl sm:text-2xl font-bold text-[#171614]">
                  حساب الزبون السريع
                </h2>
                <p className="text-sm text-[#57534E] leading-relaxed">
                  أدخل اسمك ورقم هاتفك فقط للاطلاع على مواعيدك، عدد الحلاقات التي قمت بها، ومعرفة إن كان عليك أي دين عند الحلاق.
                </p>
              </div>

              <form onSubmit={handleCustomerLogin} className="lg:col-span-7 grid grid-cols-1 sm:grid-cols-3 gap-3 items-end">
                <div>
                  <label className="block text-xs font-semibold text-[#57534E] mb-1.5">الاسم الكامل</label>
                  <input
                    type="text"
                    required
                    value={authName}
                    onChange={(e) => setAuthName(e.target.value)}
                    placeholder="مثال: أحمد العلمي"
                    className="w-full min-h-[46px] px-3.5 rounded-xl border border-[#D6D1C7] bg-[#FAF9F6] text-sm focus:outline-none focus:ring-2 focus:ring-[#B45309]/40 focus:border-[#B45309]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-[#57534E] mb-1.5">رقم الهاتف</label>
                  <input
                    type="tel"
                    required
                    dir="ltr"
                    value={authPhone}
                    onChange={(e) => setAuthPhone(e.target.value)}
                    placeholder="0612345678"
                    className="w-full min-h-[46px] px-3.5 rounded-xl border border-[#D6D1C7] bg-[#FAF9F6] text-sm text-right font-mono-nums focus:outline-none focus:ring-2 focus:ring-[#B45309]/40 focus:border-[#B45309]"
                  />
                </div>
                <button
                  type="submit"
                  disabled={authLoading}
                  className="min-h-[46px] px-5 bg-[#171614] hover:bg-[#2C2A26] text-white text-sm font-semibold rounded-xl transition-colors disabled:opacity-60 cursor-pointer"
                >
                  {authLoading ? 'جاري الدخول...' : 'دخول / تسجيل'}
                </button>
                {authError && (
                  <p className="sm:col-span-3 text-xs text-red-700 font-medium flex items-center gap-1.5 mt-1">
                    <AlertCircle className="w-4 h-4 shrink-0" />
                    <span>{authError}</span>
                  </p>
                )}
              </form>
            </div>
          ) : (
            <div className="space-y-6">
              <div className="flex flex-wrap items-center justify-between gap-4 pb-5 border-b border-[#F0EDE6]">
                <div>
                  <h2 className="font-display text-xl sm:text-2xl font-bold text-[#171614]">
                    مرحباً، {customer.name}
                  </h2>
                  <p className="text-sm text-[#78716C] font-mono-nums mt-0.5" dir="ltr">
                    {customer.phone}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={handleLogout}
                  className="min-h-[44px] px-4 py-2 text-xs font-semibold text-[#57534E] hover:text-[#171614] bg-[#F3F1EC] rounded-xl flex items-center gap-2 transition-colors cursor-pointer"
                >
                  <LogOut className="w-4 h-4" />
                  <span>تبديل الحساب</span>
                </button>
              </div>

              {/* 3 Core Customer Metrics */}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                <div className="p-4 sm:p-5 rounded-2xl bg-[#FAF9F6] border border-[#E6E2D8] flex items-center justify-between">
                  <div>
                    <p className="text-xs font-medium text-[#78716C]">عدد الحلاقات المنجزة</p>
                    <p className="font-display text-3xl font-extrabold text-[#171614] tabular-nums mt-1">
                      {customer.haircuts_count}
                    </p>
                  </div>
                  <div className="w-11 h-11 rounded-xl bg-white border border-[#E6E2D8] flex items-center justify-center text-[#B45309]">
                    <Scissors className="w-5 h-5" />
                  </div>
                </div>

                <div
                  className={`p-4 sm:p-5 rounded-2xl border flex items-center justify-between ${
                    totalDebt > 0
                      ? 'bg-red-50/70 border-red-200'
                      : 'bg-emerald-50/60 border-emerald-200'
                  }`}
                >
                  <div>
                    <p className="text-xs font-medium text-[#57534E]">حالة الدين عند الحلاق</p>
                    {totalDebt > 0 ? (
                      <p className="font-display text-2xl font-extrabold text-red-800 tabular-nums mt-1">
                        عليك دين: {totalDebt} {settings.currency}
                      </p>
                    ) : (
                      <p className="font-display text-lg font-bold text-emerald-800 mt-1">
                        لا يوجد أي دين عليك
                      </p>
                    )}
                  </div>
                  <div
                    className={`w-11 h-11 rounded-xl flex items-center justify-center ${
                      totalDebt > 0 ? 'bg-red-100 text-red-700' : 'bg-emerald-100 text-emerald-700'
                    }`}
                  >
                    {totalDebt > 0 ? <CreditCard className="w-5 h-5" /> : <CheckCircle2 className="w-5 h-5" />}
                  </div>
                </div>

                <div className="p-4 sm:p-5 rounded-2xl bg-[#FAF9F6] border border-[#E6E2D8] flex items-center justify-between">
                  <div>
                    <p className="text-xs font-medium text-[#78716C]">مواعيدي المسجلة</p>
                    <p className="font-display text-3xl font-extrabold text-[#171614] tabular-nums mt-1">
                      {myBookings.filter((b) => b.status !== 'cancelled').length}
                    </p>
                  </div>
                  <div className="w-11 h-11 rounded-xl bg-white border border-[#E6E2D8] flex items-center justify-center text-[#171614]">
                    <Calendar className="w-5 h-5" />
                  </div>
                </div>
              </div>

              {/* Unpaid Debts Breakdown (only if customer has debts) */}
              {unpaidDebts.length > 0 && (
                <div className="rounded-2xl border border-red-200 bg-red-50/40 p-4 space-y-2.5">
                  <h3 className="text-sm font-bold text-red-900">تفاصيل الديون المستحقة</h3>
                  <div className="divide-y divide-red-200/60">
                    {unpaidDebts.map((debt) => {
                      const remaining = Math.max(0, debt.amount - debt.paid_amount);
                      return (
                        <div key={debt.id} className="py-2 flex items-center justify-between text-sm">
                          <div>
                            <p className="font-medium text-[#171614]">{debt.description}</p>
                            <p className="text-xs text-[#78716C] tabular-nums">
                              {debt.created_at.slice(0, 10)}
                              {debt.paid_amount > 0 ? ` · مدفوع ${debt.paid_amount} ${settings.currency}` : ''}
                            </p>
                          </div>
                          <span className="font-mono-nums font-bold text-red-800">
                            {remaining} {settings.currency}
                          </span>
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}

              {/* Customer Bookings History */}
              <div className="space-y-3">
                <h3 className="text-sm font-bold text-[#171614]">سجل مواعيدي</h3>
                {myBookings.length === 0 ? (
                  <p className="text-sm text-[#78716C] py-3">
                    لم تقم بأي حجز بعد. اختر خدمة وموعداً من القسم أدناه.
                  </p>
                ) : (
                  <div className="divide-y divide-[#F0EDE6] border border-[#E6E2D8] rounded-2xl overflow-hidden">
                    {myBookings.map((b) => {
                      const statusMeta = STATUS_LABELS[b.status];
                      const canCancel = b.status === 'pending' || b.status === 'confirmed';
                      return (
                        <div
                          key={b.id}
                          className="p-4 bg-white flex flex-wrap items-center justify-between gap-3"
                        >
                          <div className="space-y-1">
                            <div className="flex items-center gap-2">
                              <span className="font-semibold text-sm text-[#171614]">{b.service_name}</span>
                              <span className="text-xs text-[#78716C]">·</span>
                              <span className="text-xs font-mono-nums text-[#57534E]">
                                {b.price_snapshot} {settings.currency}
                              </span>
                            </div>
                            <div className="text-xs text-[#78716C] font-mono-nums flex items-center gap-2">
                              <span>{b.booking_date}</span>
                              <span>·</span>
                              <span>{b.booking_time}</span>
                            </div>
                          </div>

                          <div className="flex items-center gap-2">
                            <span
                              className={`text-xs font-semibold px-3 py-1.5 rounded-lg border ${statusMeta.colorClass}`}
                            >
                              {statusMeta.label}
                            </span>
                            {canCancel && (
                              <button
                                type="button"
                                onClick={() => handleCancelBooking(b.id)}
                                className="min-h-[38px] px-3 py-1.5 text-xs font-medium text-red-700 hover:bg-red-50 rounded-lg border border-red-200 transition-colors cursor-pointer"
                              >
                                إلغاء
                              </button>
                            )}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            </div>
          )}
        </section>

        {/* Main Workspace: Services + Booking Slots */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          {/* Services Menu */}
          <section
            id="services-section"
            className="lg:col-span-5 bg-white border border-[#E6E2D8] rounded-3xl p-5 sm:p-6 space-y-4"
          >
            <div className="flex items-center justify-between">
              <h2 className="font-display text-xl font-bold text-[#171614]">الخدمات والأسعار</h2>
              <span className="text-xs text-[#78716C]">اختر خدمة للحجز</span>
            </div>

            {loadingOverview ? (
              <div className="space-y-3">
                {[1, 2, 3].map((n) => (
                  <div key={n} className="h-20 rounded-2xl bg-[#F3F1EC] animate-pulse" />
                ))}
              </div>
            ) : services.length === 0 ? (
              <p className="text-sm text-[#78716C] py-6 text-center">لا توجد خدمات مضافة حالياً.</p>
            ) : (
              <div className="space-y-2.5">
                {services.map((svc) => {
                  const isSelected = selectedServiceId === svc.id;
                  return (
                    <button
                      key={svc.id}
                      type="button"
                      onClick={() => {
                        setSelectedServiceId(svc.id);
                        setBookingMessage(null);
                      }}
                      className={`w-full text-right p-4 rounded-2xl border transition-colors min-h-[64px] cursor-pointer ${
                        isSelected
                          ? 'bg-[#171614] text-white border-[#171614]'
                          : 'bg-[#FAF9F6] hover:bg-[#F3F1EC] text-[#171614] border-[#E6E2D8]'
                      }`}
                    >
                      <div className="flex items-start justify-between gap-3">
                        <div className="space-y-1">
                          <div className="font-semibold text-sm sm:text-base">{svc.name}</div>
                          {svc.description && (
                            <p
                              className={`text-xs leading-relaxed ${
                                isSelected ? 'text-stone-300' : 'text-[#78716C]'
                              }`}
                            >
                              {svc.description}
                            </p>
                          )}
                        </div>
                        <div className="text-left shrink-0">
                          <div className="font-mono-nums font-bold text-sm sm:text-base">
                            {svc.price} {settings.currency}
                          </div>
                          <div
                            className={`text-xs font-mono-nums ${
                              isSelected ? 'text-stone-300' : 'text-[#78716C]'
                            }`}
                          >
                            {svc.duration_mins} دقيقة
                          </div>
                        </div>
                      </div>
                    </button>
                  );
                })}
              </div>
            )}
          </section>

          {/* Booking Slots & Confirmation */}
          <section
            id="book-section"
            className="lg:col-span-7 bg-white border border-[#E6E2D8] rounded-3xl p-5 sm:p-6 space-y-6"
          >
            <div>
              <h2 className="font-display text-xl font-bold text-[#171614]">مواعيد الحجز المتاحة</h2>
              <p className="text-xs text-[#78716C] mt-1">
                اختر اليوم ثم التوقيت المناسب لك من المواعيد الشاغرة
              </p>
            </div>

            {/* Horizontal 10-day Scroller */}
            <div className="flex items-center gap-2 overflow-x-auto no-scrollbar pb-1">
              {days.map((day) => {
                const active = selectedDate === day.date;
                return (
                  <button
                    key={day.date}
                    type="button"
                    onClick={() => {
                      setSelectedDate(day.date);
                      setBookingMessage(null);
                    }}
                    className={`min-w-[72px] min-h-[60px] px-3 py-2 rounded-2xl border flex flex-col items-center justify-center gap-0.5 transition-colors shrink-0 cursor-pointer ${
                      active
                        ? 'bg-[#B45309] text-white border-[#B45309]'
                        : 'bg-[#FAF9F6] text-[#171614] border-[#E6E2D8] hover:bg-[#F3F1EC]'
                    }`}
                  >
                    <span className={`text-[11px] font-medium ${active ? 'text-amber-100' : 'text-[#78716C]'}`}>
                      {day.dayName}
                    </span>
                    <span className="font-mono-nums font-bold text-base">{day.dayNum}</span>
                  </button>
                );
              })}
            </div>

            {/* Available Time Slots */}
            {loadingSlots ? (
              <div className="grid grid-cols-3 sm:grid-cols-4 gap-2.5">
                {[1, 2, 3, 4, 5, 6, 7, 8].map((n) => (
                  <div key={n} className="h-11 rounded-xl bg-[#F3F1EC] animate-pulse" />
                ))}
              </div>
            ) : slotsData?.isHoliday ? (
              <div className="p-5 rounded-2xl bg-amber-50 border border-amber-200 text-amber-900 text-sm flex items-center gap-3">
                <Calendar className="w-5 h-5 shrink-0" />
                <div>
                  <p className="font-bold">هذا اليوم عطلة رسمية</p>
                  <p className="text-xs mt-0.5">{slotsData.holidayReason}</p>
                </div>
              </div>
            ) : !slotsData?.isOpen ? (
              <div className="p-5 rounded-2xl bg-stone-100 border border-stone-200 text-stone-700 text-sm text-center">
                الصالون مغلق في هذا اليوم. يرجى اختيار يوم آخر من الشريط أعلاه.
              </div>
            ) : visibleSlots.length === 0 ? (
              <div className="p-5 rounded-2xl bg-stone-100 border border-stone-200 text-stone-700 text-sm text-center">
                لا توجد مواعيد متبقية لهذا اليوم.
              </div>
            ) : (
              <div className="grid grid-cols-3 sm:grid-cols-4 gap-2.5">
                {visibleSlots.map((slot) => {
                  const isPicked = selectedTime === slot.time;
                  return (
                    <button
                      key={slot.time}
                      type="button"
                      disabled={!slot.available}
                      onClick={() => {
                        setSelectedTime(slot.time);
                        setBookingMessage(null);
                      }}
                      className={`min-h-[46px] px-3 py-2 rounded-xl border font-mono-nums text-sm font-semibold transition-colors cursor-pointer ${
                        !slot.available
                          ? 'bg-stone-100 text-stone-400 border-stone-200 line-through cursor-not-allowed'
                          : isPicked
                            ? 'bg-[#171614] text-white border-[#171614]'
                            : 'bg-[#FAF9F6] text-[#171614] border-[#E6E2D8] hover:border-[#B45309]'
                      }`}
                    >
                      {slot.time}
                    </button>
                  );
                })}
              </div>
            )}

            {/* Booking Submission Bar */}
            <form onSubmit={handleConfirmBooking} className="pt-4 border-t border-[#F0EDE6] space-y-4">
              {selectedService && selectedTime && (
                <div className="p-3.5 rounded-2xl bg-[#FAF9F6] border border-[#E6E2D8] flex flex-wrap items-center justify-between gap-2 text-sm">
                  <div className="font-semibold text-[#171614]">
                    {selectedService.name} · <span className="font-mono-nums">{selectedDate}</span> ·{' '}
                    <span className="font-mono-nums">{selectedTime}</span>
                  </div>
                  <div className="font-mono-nums font-bold text-[#B45309]">
                    {selectedService.price} {settings.currency}
                  </div>
                </div>
              )}

              {!customer && (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-semibold text-[#57534E] mb-1">اسمك الكامل</label>
                    <input
                      type="text"
                      value={authName}
                      onChange={(e) => setAuthName(e.target.value)}
                      placeholder="أدخل اسمك لإتمام الحجز"
                      className="w-full min-h-[46px] px-3.5 rounded-xl border border-[#D6D1C7] bg-[#FAF9F6] text-sm focus:outline-none focus:ring-2 focus:ring-[#B45309]/40"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-[#57534E] mb-1">رقم هاتفك</label>
                    <input
                      type="tel"
                      dir="ltr"
                      value={authPhone}
                      onChange={(e) => setAuthPhone(e.target.value)}
                      placeholder="0612345678"
                      className="w-full min-h-[46px] px-3.5 rounded-xl border border-[#D6D1C7] bg-[#FAF9F6] text-sm text-right font-mono-nums focus:outline-none focus:ring-2 focus:ring-[#B45309]/40"
                    />
                  </div>
                </div>
              )}

              <div>
                <input
                  type="text"
                  value={bookingNotes}
                  onChange={(e) => setBookingNotes(e.target.value)}
                  placeholder="ملاحظة اختيارية للحلاق (مثال: تخفيف الجوانب فقط)"
                  className="w-full min-h-[44px] px-3.5 rounded-xl border border-[#D6D1C7] bg-[#FAF9F6] text-sm focus:outline-none focus:ring-2 focus:ring-[#B45309]/40"
                />
              </div>

              {bookingMessage && (
                <div
                  className={`p-3.5 rounded-xl text-sm flex items-center justify-between gap-2 ${
                    bookingMessage.type === 'success'
                      ? 'bg-emerald-50 text-emerald-900 border border-emerald-200'
                      : 'bg-red-50 text-red-800 border border-red-200'
                  }`}
                >
                  <span>{bookingMessage.text}</span>
                  <button
                    type="button"
                    onClick={() => setBookingMessage(null)}
                    className="p-1 cursor-pointer"
                    aria-label="إغلاق التنبيه"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>
              )}

              <button
                type="submit"
                disabled={bookingSubmitting || !selectedTime || !selectedService}
                className="w-full min-h-[50px] px-6 py-3 bg-[#B45309] hover:bg-[#92400E] disabled:bg-stone-300 disabled:text-stone-500 text-white font-bold text-sm sm:text-base rounded-2xl transition-colors flex items-center justify-center gap-2 cursor-pointer"
              >
                <CheckCircle2 className="w-5 h-5" />
                <span>{bookingSubmitting ? 'جاري تسجيل الموعد...' : 'تأكيد الحجز الآن'}</span>
              </button>
            </form>
          </section>
        </div>

        {/* Working Hours, Holidays & Craft Section */}
        <section
          id="hours-section"
          className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch"
        >
          <div className="lg:col-span-5 rounded-3xl overflow-hidden border border-[#E6E2D8] bg-stone-200 min-h-[220px]">
            {!toolsImgFailed ? (
              <img
                src={toolsCraftImg}
                alt="أدوات الحلاقة والعناية"
                referrerPolicy="no-referrer"
                onError={() => setToolsImgFailed(true)}
                className="w-full h-full object-cover"
              />
            ) : (
              <div className="w-full h-full flex items-center justify-center text-stone-500 p-8">
                <Scissors className="w-8 h-8" />
              </div>
            )}
          </div>

          <div className="lg:col-span-7 bg-white border border-[#E6E2D8] rounded-3xl p-5 sm:p-7 space-y-5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="font-display text-xl font-bold text-[#171614]">أوقات العمل والعطل</h2>
              <div className="flex items-center gap-2 text-xs text-[#78716C]">
                <MapPin className="w-3.5 h-3.5" />
                <span>{settings.address}</span>
              </div>
            </div>

            <div className="divide-y divide-[#F0EDE6]">
              {workingHours.map((wh) => (
                <div key={wh.day_of_week} className="py-2.5 flex items-center justify-between text-sm">
                  <span className="font-semibold text-[#171614]">{wh.day_name_ar}</span>
                  {wh.is_open ? (
                    <span className="font-mono-nums text-[#57534E]">
                      {wh.open_time} – {wh.close_time}
                      {wh.break_start && wh.break_end ? (
                        <span className="text-xs text-[#78716C] mr-2">
                          (استراحة {wh.break_start}–{wh.break_end})
                        </span>
                      ) : null}
                    </span>
                  ) : (
                    <span className="text-xs font-medium text-red-700">مغلق</span>
                  )}
                </div>
              ))}
            </div>

            {holidays.length > 0 && (
              <div className="pt-3 border-t border-[#F0EDE6] space-y-2">
                <h3 className="text-xs font-bold text-[#78716C]">العطل القادمة</h3>
                <div className="flex flex-wrap gap-3 text-xs text-[#57534E]">
                  {holidays.map((h) => (
                    <span key={h.id} className="font-mono-nums">
                      {h.date} ({h.reason})
                    </span>
                  ))}
                </div>
              </div>
            )}
          </div>
        </section>
      </main>

      {/* Quiet Footer with discreet Barber Portal link */}
      <footer className="border-t border-[#E6E2D8] bg-white/60 mt-12 mb-16 md:mb-0">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 py-6 flex flex-wrap items-center justify-between gap-4 text-xs text-[#78716C]">
          <div className="flex items-center gap-3">
            <span>© {new Date().getFullYear()} {settings.shop_name}</span>
            {settings.shop_phone && (
              <>
                <span aria-hidden="true">·</span>
                <span className="font-mono-nums inline-flex items-center gap-1" dir="ltr">
                  <Phone className="w-3 h-3" />
                  {settings.shop_phone}
                </span>
              </>
            )}
          </div>

          <button
            type="button"
            onClick={onOpenAdmin}
            className="text-[#A8A29E] hover:text-[#57534E] transition-colors inline-flex items-center gap-1 cursor-pointer"
          >
            <span>دخول الحلاق</span>
            <ChevronLeft className="w-3 h-3" />
          </button>
        </div>
      </footer>

      {/* Mobile Bottom Tab Bar (Thumb-reachable, <= 15% sticky height cap) */}
      <nav
        aria-label="التنقل السريع"
        className="md:hidden fixed bottom-0 left-0 right-0 z-40 bg-white/95 backdrop-blur-md border-t border-[#E6E2D8] pb-safe"
      >
        <div className="grid grid-cols-3 h-16">
          <button
            type="button"
            onClick={() => scrollToSection('book-section', 'book')}
            className={`flex flex-col items-center justify-center gap-1 text-[11px] font-medium cursor-pointer ${
              mobileTab === 'book' ? 'text-[#B45309] font-bold' : 'text-[#57534E]'
            }`}
          >
            <Calendar className="w-5 h-5" />
            <span>حجز موعد</span>
          </button>
          <button
            type="button"
            onClick={() => scrollToSection('services-section', 'services')}
            className={`flex flex-col items-center justify-center gap-1 text-[11px] font-medium cursor-pointer ${
              mobileTab === 'services' ? 'text-[#B45309] font-bold' : 'text-[#57534E]'
            }`}
          >
            <Clock className="w-5 h-5" />
            <span>الخدمات</span>
          </button>
          <button
            type="button"
            onClick={() => scrollToSection('account-section', 'account')}
            className={`flex flex-col items-center justify-center gap-1 text-[11px] font-medium cursor-pointer ${
              mobileTab === 'account' ? 'text-[#B45309] font-bold' : 'text-[#57534E]'
            }`}
          >
            <User className="w-5 h-5" />
            <span>حسابي والديون</span>
          </button>
        </div>
      </nav>
    </div>
  );
}
