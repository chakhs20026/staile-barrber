import React, { useMemo, useState } from 'react';
import {
  Calendar,
  Check,
  Clock,
  Edit3,
  MessageCircle,
  Plus,
  Save,
  Scissors,
  Search,
  Trash2,
  Users,
  X,
} from 'lucide-react';
import { adminApi, buildWhatsAppUrl, getTodayIso } from '../lib/api.ts';
import type {
  BookingItem,
  BookingStatus,
  CustomerProfile,
  HolidayItem,
  ServiceItem,
  ShopSettings,
  WorkingHour,
} from '../types.ts';

interface AdminOperationsProps {
  token: string;
  settings: ShopSettings;
  services: ServiceItem[];
  workingHours: WorkingHour[];
  holidays: HolidayItem[];
  bookings: BookingItem[];
  customers: CustomerProfile[];
  onRefresh: () => Promise<void>;
}

type OpSection = 'bookings' | 'services' | 'schedule' | 'customers';

const STATUS_AR: Record<BookingStatus, string> = {
  pending: 'في الانتظار',
  confirmed: 'مؤكد',
  turn_now: 'حان دوره',
  completed: 'مكتمل',
  cancelled: 'ملغي',
};

export default function AdminOperations({
  token,
  settings,
  services,
  workingHours,
  holidays,
  bookings,
  customers,
  onRefresh,
}: AdminOperationsProps) {
  const [section, setSection] = useState<OpSection>('bookings');
  const [feedback, setFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  // Bookings filter & manual creation
  const todayIso = getTodayIso();
  const [dateFilter, setDateFilter] = useState<'today' | 'all' | string>('today');
  const [statusFilter, setStatusFilter] = useState<'active' | 'all' | BookingStatus>('active');
  const [completingId, setCompletingId] = useState<number | null>(null);
  const [showAddBooking, setShowAddBooking] = useState(false);
  const [newBooking, setNewBooking] = useState({
    customerName: '',
    customerPhone: '',
    serviceId: services[0]?.id ?? 1,
    bookingDate: todayIso,
    bookingTime: '10:00',
    notes: '',
  });

  // WhatsApp composer modal
  const [waTarget, setWaTarget] = useState<{ name: string; phone: string; customText: string } | null>(null);

  // Services form
  const [newService, setNewService] = useState({ name: '', description: '', price: '', duration_mins: '30' });
  const [editingService, setEditingService] = useState<ServiceItem | null>(null);

  // Settings & working hours state
  const [draftSettings, setDraftSettings] = useState<ShopSettings>(settings);
  const [draftHours, setDraftHours] = useState<WorkingHour[]>(workingHours);
  const [holidayDate, setHolidayDate] = useState(todayIso);
  const [holidayReason, setHolidayReason] = useState('');
  const [savingSchedule, setSavingSchedule] = useState(false);

  // Customer search
  const [customerSearch, setCustomerSearch] = useState('');

  const filteredBookings = useMemo(() => {
    return bookings.filter((b) => {
      if (dateFilter === 'today' && b.booking_date !== todayIso) return false;
      if (dateFilter !== 'today' && dateFilter !== 'all' && b.booking_date !== dateFilter) return false;
      if (statusFilter === 'active' && (b.status === 'completed' || b.status === 'cancelled')) return false;
      if (statusFilter !== 'active' && statusFilter !== 'all' && b.status !== statusFilter) return false;
      return true;
    });
  }, [bookings, dateFilter, statusFilter, todayIso]);

  const filteredCustomers = useMemo(() => {
    const q = customerSearch.trim().toLowerCase();
    if (!q) return customers;
    return customers.filter(
      (c) => c.name.toLowerCase().includes(q) || c.phone.includes(q)
    );
  }, [customers, customerSearch]);

  const notify = (type: 'ok' | 'err', text: string) => {
    setFeedback({ type, text });
  };

  const handleStatusChange = async (
    id: number,
    status: BookingStatus,
    paymentMode: 'cash' | 'debt' | 'none' = 'none'
  ) => {
    try {
      await adminApi.updateBookingStatus(token, id, status, paymentMode);
      setCompletingId(null);
      await onRefresh();
      notify('ok', 'تم تحديث حالة الحجز بنجاح.');
    } catch (err) {
      notify('err', err instanceof Error ? err.message : 'تعذر تحديث الحجز.');
    }
  };

  const handleAddBooking = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await adminApi.createBooking(token, {
        ...newBooking,
        serviceId: Number(newBooking.serviceId),
      });
      setShowAddBooking(false);
      setNewBooking({
        customerName: '',
        customerPhone: '',
        serviceId: services[0]?.id ?? 1,
        bookingDate: todayIso,
        bookingTime: '10:00',
        notes: '',
      });
      await onRefresh();
      notify('ok', 'تمت إضافة الموعد بنجاح.');
    } catch (err) {
      notify('err', err instanceof Error ? err.message : 'تعذر إضافة الموعد.');
    }
  };

  const handleAddService = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await adminApi.addService(token, {
        name: newService.name,
        description: newService.description,
        price: Number(newService.price),
        duration_mins: Number(newService.duration_mins),
      });
      setNewService({ name: '', description: '', price: '', duration_mins: '30' });
      await onRefresh();
      notify('ok', 'تمت إضافة الخدمة الجديدة.');
    } catch (err) {
      notify('err', err instanceof Error ? err.message : 'تعذر إضافة الخدمة.');
    }
  };

  const handleSaveEditService = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingService) return;
    try {
      await adminApi.updateService(token, editingService.id, editingService);
      setEditingService(null);
      await onRefresh();
      notify('ok', 'تم تحديث الخدمة والأسعار.');
    } catch (err) {
      notify('err', err instanceof Error ? err.message : 'تعذر تعديل الخدمة.');
    }
  };

  const handleToggleServiceActive = async (svc: ServiceItem) => {
    try {
      await adminApi.updateService(token, svc.id, { ...svc, is_active: svc.is_active ? 0 : 1 });
      await onRefresh();
    } catch (err) {
      notify('err', err instanceof Error ? err.message : 'تعذر تحديث حالة الخدمة.');
    }
  };

  const handleDeleteService = async (id: number) => {
    try {
      await adminApi.deleteService(token, id);
      await onRefresh();
      notify('ok', 'تم حذف أو إخفاء الخدمة.');
    } catch (err) {
      notify('err', err instanceof Error ? err.message : 'تعذر حذف الخدمة.');
    }
  };

  const handleSaveSchedule = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingSchedule(true);
    try {
      await Promise.all([
        adminApi.updateSettings(token, draftSettings),
        adminApi.updateWorkingHours(token, draftHours),
      ]);
      await onRefresh();
      notify('ok', 'تم حفظ إعدادات الصالون وأوقات العمل.');
    } catch (err) {
      notify('err', err instanceof Error ? err.message : 'تعذر حفظ الإعدادات.');
    } finally {
      setSavingSchedule(false);
    }
  };

  const handleAddHoliday = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await adminApi.addHoliday(token, holidayDate, holidayReason || 'عطلة');
      setHolidayReason('');
      await onRefresh();
      notify('ok', 'تمت إضافة يوم العطلة.');
    } catch (err) {
      notify('err', err instanceof Error ? err.message : 'تعذر إضافة العطلة.');
    }
  };

  const handleDeleteHoliday = async (id: number) => {
    try {
      await adminApi.deleteHoliday(token, id);
      await onRefresh();
    } catch (err) {
      notify('err', err instanceof Error ? err.message : 'تعذر حذف العطلة.');
    }
  };

  return (
    <div className="space-y-6">
      {/* Sub-navigation segmented bar */}
      <div className="flex items-center gap-1.5 p-1.5 bg-[#EFECE4] rounded-2xl overflow-x-auto no-scrollbar">
        {[
          { id: 'bookings', label: 'الحجوزات والواتساب', icon: Calendar },
          { id: 'services', label: 'الخدمات والتسعير', icon: Scissors },
          { id: 'schedule', label: 'أوقات العمل والعطل', icon: Clock },
          { id: 'customers', label: 'الزبائن', icon: Users },
        ].map((tab) => {
          const Icon = tab.icon;
          const active = section === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => setSection(tab.id as OpSection)}
              className={`min-h-[44px] px-4 py-2 rounded-xl text-xs sm:text-sm font-semibold flex items-center gap-2 whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
                active ? 'bg-white text-[#171614] shadow-sm' : 'text-[#57534E] hover:text-[#171614]'
              }`}
            >
              <Icon className="w-4 h-4" />
              <span>{tab.label}</span>
            </button>
          );
        })}
      </div>

      {feedback && (
        <div
          className={`p-3.5 rounded-2xl text-sm flex items-center justify-between border ${
            feedback.type === 'ok'
              ? 'bg-emerald-50 text-emerald-900 border-emerald-200'
              : 'bg-red-50 text-red-800 border-red-200'
          }`}
        >
          <span>{feedback.text}</span>
          <button type="button" onClick={() => setFeedback(null)} className="p-1 cursor-pointer">
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* SECTION 1: BOOKINGS & WHATSAPP */}
      {section === 'bookings' && (
        <div className="space-y-5">
          <div className="bg-white border border-[#E6E2D8] rounded-3xl p-4 sm:p-6 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="font-display text-lg sm:text-xl font-bold text-[#171614]">
                  إدارة الحجوزات وطابور الانتظار
                </h2>
                <p className="text-xs text-[#78716C]">
                  أكّد المواعيد، ونبّه الزبائن عبر واتساب عند حلول دورهم، وسجّل الإتمام نقداً أو كدين
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowAddBooking((v) => !v)}
                className="min-h-[44px] px-4 py-2 bg-[#B45309] hover:bg-[#92400E] text-white text-xs sm:text-sm font-semibold rounded-xl flex items-center gap-1.5 cursor-pointer"
              >
                <Plus className="w-4 h-4" />
                <span>إضافة حجز يدوي</span>
              </button>
            </div>

            {showAddBooking && (
              <form
                onSubmit={handleAddBooking}
                className="p-4 rounded-2xl bg-[#FAF9F6] border border-[#E6E2D8] grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-3 items-end"
              >
                <div>
                  <label className="block text-xs font-semibold text-[#57534E] mb-1">اسم الزبون</label>
                  <input
                    type="text"
                    required
                    value={newBooking.customerName}
                    onChange={(e) => setNewBooking({ ...newBooking, customerName: e.target.value })}
                    className="w-full min-h-[42px] px-3 rounded-xl border border-[#D6D1C7] bg-white text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-[#57534E] mb-1">رقم الهاتف</label>
                  <input
                    type="tel"
                    required
                    dir="ltr"
                    value={newBooking.customerPhone}
                    onChange={(e) => setNewBooking({ ...newBooking, customerPhone: e.target.value })}
                    className="w-full min-h-[42px] px-3 rounded-xl border border-[#D6D1C7] bg-white text-sm text-right font-mono-nums"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-[#57534E] mb-1">الخدمة</label>
                  <select
                    value={newBooking.serviceId}
                    onChange={(e) => setNewBooking({ ...newBooking, serviceId: Number(e.target.value) })}
                    className="w-full min-h-[42px] px-3 rounded-xl border border-[#D6D1C7] bg-white text-sm"
                  >
                    {services.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.name} ({s.price} {settings.currency})
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-semibold text-[#57534E] mb-1">التاريخ</label>
                  <input
                    type="date"
                    required
                    value={newBooking.bookingDate}
                    onChange={(e) => setNewBooking({ ...newBooking, bookingDate: e.target.value })}
                    className="w-full min-h-[42px] px-3 rounded-xl border border-[#D6D1C7] bg-white text-sm font-mono-nums"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-[#57534E] mb-1">الوقت</label>
                  <input
                    type="time"
                    required
                    value={newBooking.bookingTime}
                    onChange={(e) => setNewBooking({ ...newBooking, bookingTime: e.target.value })}
                    className="w-full min-h-[42px] px-3 rounded-xl border border-[#D6D1C7] bg-white text-sm font-mono-nums"
                  />
                </div>
                <button
                  type="submit"
                  className="min-h-[42px] px-4 bg-[#171614] text-white text-sm font-semibold rounded-xl cursor-pointer"
                >
                  حفظ الموعد
                </button>
              </form>
            )}

            {/* Filters */}
            <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-[#F0EDE6]">
              <button
                type="button"
                onClick={() => setDateFilter('today')}
                className={`min-h-[38px] px-3.5 rounded-xl text-xs font-semibold border cursor-pointer ${
                  dateFilter === 'today'
                    ? 'bg-[#171614] text-white border-[#171614]'
                    : 'bg-[#FAF9F6] text-[#57534E] border-[#E6E2D8]'
                }`}
              >
                اليوم ({todayIso})
              </button>
              <button
                type="button"
                onClick={() => setDateFilter('all')}
                className={`min-h-[38px] px-3.5 rounded-xl text-xs font-semibold border cursor-pointer ${
                  dateFilter === 'all'
                    ? 'bg-[#171614] text-white border-[#171614]'
                    : 'bg-[#FAF9F6] text-[#57534E] border-[#E6E2D8]'
                }`}
              >
                كل التواريخ
              </button>
              <input
                type="date"
                value={dateFilter !== 'today' && dateFilter !== 'all' ? dateFilter : ''}
                onChange={(e) => setDateFilter(e.target.value || 'all')}
                className="min-h-[38px] px-3 rounded-xl text-xs font-mono-nums border border-[#E6E2D8] bg-[#FAF9F6]"
              />

              <div className="flex items-center gap-1.5 mr-auto">
                {[
                  { k: 'active', l: 'النشطة' },
                  { k: 'all', l: 'الكل' },
                  { k: 'completed', l: 'المكتملة' },
                ].map((st) => (
                  <button
                    key={st.k}
                    type="button"
                    onClick={() => setStatusFilter(st.k as typeof statusFilter)}
                    className={`min-h-[38px] px-3 rounded-xl text-xs font-semibold cursor-pointer ${
                      statusFilter === st.k ? 'bg-[#B45309] text-white' : 'bg-[#F3F1EC] text-[#57534E]'
                    }`}
                  >
                    {st.l}
                  </button>
                ))}
              </div>
            </div>
          </div>

          {/* Bookings List */}
          {filteredBookings.length === 0 ? (
            <div className="bg-white border border-[#E6E2D8] rounded-3xl p-8 text-center text-sm text-[#78716C]">
              لا توجد حجوزات مطابقة للتصفية الحالية.
            </div>
          ) : (
            <div className="space-y-3">
              {filteredBookings.map((b) => {
                const turnMessage = `مرحباً ${b.customer_name}، حان دورك الآن في ${settings.shop_name}! نرجو تشريفنا للحلاقة (${b.service_name}).`;
                const waTurnHref = buildWhatsAppUrl(
                  b.customer_phone || '',
                  turnMessage,
                  settings.country_code
                );
                const isClosed = b.status === 'completed' || b.status === 'cancelled';

                return (
                  <div
                    key={b.id}
                    className="bg-white border border-[#E6E2D8] rounded-2xl p-4 sm:p-5 space-y-3"
                  >
                    <div className="flex flex-wrap items-start justify-between gap-3">
                      <div className="space-y-1">
                        <div className="flex items-center gap-2.5 flex-wrap">
                          <span className="font-display font-bold text-base text-[#171614]">
                            {b.customer_name}
                          </span>
                          <span className="font-mono-nums text-xs text-[#78716C]" dir="ltr">
                            {b.customer_phone}
                          </span>
                        </div>
                        <div className="text-xs sm:text-sm text-[#57534E] flex flex-wrap items-center gap-2">
                          <span className="font-semibold text-[#171614]">{b.service_name}</span>
                          <span>·</span>
                          <span className="font-mono-nums">
                            {b.booking_date} · {b.booking_time}
                          </span>
                          <span>·</span>
                          <span className="font-mono-nums font-bold text-[#B45309]">
                            {b.price_snapshot} {settings.currency}
                          </span>
                        </div>
                        {b.notes && <p className="text-xs text-[#78716C]">ملاحظة: {b.notes}</p>}
                      </div>

                      <span
                        className={`text-xs font-bold px-3 py-1.5 rounded-lg border ${
                          b.status === 'turn_now'
                            ? 'bg-[#B45309] text-white border-[#B45309]'
                            : b.status === 'confirmed'
                              ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
                              : b.status === 'completed'
                                ? 'bg-stone-100 text-stone-700 border-stone-200'
                                : b.status === 'cancelled'
                                  ? 'bg-red-50 text-red-700 border-red-200'
                                  : 'bg-amber-50 text-amber-800 border-amber-200'
                        }`}
                      >
                        {STATUS_AR[b.status]}
                      </span>
                    </div>

                    {/* Action Bar */}
                    <div className="pt-3 border-t border-[#F0EDE6] flex flex-wrap items-center gap-2">
                      {!isClosed && (
                        <>
                          {b.status === 'pending' && (
                            <button
                              type="button"
                              onClick={() => handleStatusChange(b.id, 'confirmed')}
                              className="min-h-[42px] px-3.5 py-2 bg-[#171614] text-white text-xs font-semibold rounded-xl flex items-center gap-1.5 cursor-pointer"
                            >
                              <Check className="w-3.5 h-3.5" />
                              <span>تأكيد</span>
                            </button>
                          )}

                          <a
                            href={waTurnHref}
                            target="_blank"
                            rel="noopener noreferrer"
                            onClick={() => handleStatusChange(b.id, 'turn_now')}
                            className="min-h-[42px] px-3.5 py-2 bg-[#15803D] hover:bg-[#166534] text-white text-xs font-semibold rounded-xl flex items-center gap-1.5"
                          >
                            <MessageCircle className="w-3.5 h-3.5" />
                            <span>حان دورك (واتساب)</span>
                          </a>

                          <button
                            type="button"
                            onClick={() => setCompletingId(completingId === b.id ? null : b.id)}
                            className="min-h-[42px] px-3.5 py-2 bg-[#B45309] hover:bg-[#92400E] text-white text-xs font-semibold rounded-xl cursor-pointer"
                          >
                            إتمام الحلاقة
                          </button>

                          <button
                            type="button"
                            onClick={() => handleStatusChange(b.id, 'cancelled')}
                            className="min-h-[42px] px-3 py-2 text-xs font-medium text-red-700 hover:bg-red-50 border border-red-200 rounded-xl cursor-pointer"
                          >
                            إلغاء
                          </button>
                        </>
                      )}

                      <button
                        type="button"
                        onClick={() =>
                          setWaTarget({
                            name: b.customer_name || '',
                            phone: b.customer_phone || '',
                            customText: `مرحباً ${b.customer_name}، تذكير بموعدك في ${settings.shop_name} يوم ${b.booking_date} الساعة ${b.booking_time}.`,
                          })
                        }
                        className="min-h-[42px] px-3 py-2 text-xs font-semibold text-[#171614] bg-[#F3F1EC] hover:bg-[#E6E2D8] rounded-xl flex items-center gap-1.5 mr-auto cursor-pointer"
                      >
                        <MessageCircle className="w-3.5 h-3.5 text-[#15803D]" />
                        <span>رسالة واتساب</span>
                      </button>
                    </div>

                    {/* Completion Payment Choice */}
                    {completingId === b.id && (
                      <div className="p-3 rounded-xl bg-[#FAF9F6] border border-[#E6E2D8] flex flex-wrap items-center justify-between gap-2">
                        <span className="text-xs font-bold text-[#171614]">
                          كيف تم دفع مبلغ {b.price_snapshot} {settings.currency}؟
                        </span>
                        <div className="flex flex-wrap gap-2">
                          <button
                            type="button"
                            onClick={() => handleStatusChange(b.id, 'completed', 'cash')}
                            className="min-h-[40px] px-3.5 py-1.5 bg-emerald-700 text-white text-xs font-semibold rounded-lg cursor-pointer"
                          >
                            دفع نقداً (يُسجل في الدخل)
                          </button>
                          <button
                            type="button"
                            onClick={() => handleStatusChange(b.id, 'completed', 'debt')}
                            className="min-h-[40px] px-3.5 py-1.5 bg-red-700 text-white text-xs font-semibold rounded-lg cursor-pointer"
                          >
                            تسجيل كدين على الزبون
                          </button>
                        </div>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* SECTION 2: SERVICES & PRICING */}
      {section === 'services' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          <form
            onSubmit={handleAddService}
            className="lg:col-span-5 bg-white border border-[#E6E2D8] rounded-3xl p-5 sm:p-6 space-y-4"
          >
            <h2 className="font-display text-lg font-bold text-[#171614]">إضافة خدمة جديدة</h2>
            <div>
              <label className="block text-xs font-semibold text-[#57534E] mb-1">اسم الخدمة</label>
              <input
                type="text"
                required
                value={newService.name}
                onChange={(e) => setNewService({ ...newService, name: e.target.value })}
                placeholder="مثال: حلاقة شعر + لحية"
                className="w-full min-h-[44px] px-3.5 rounded-xl border border-[#D6D1C7] bg-[#FAF9F6] text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-[#57534E] mb-1">وصف مختصر</label>
              <input
                type="text"
                value={newService.description}
                onChange={(e) => setNewService({ ...newService, description: e.target.value })}
                placeholder="تفاصيل الخدمة للزبون"
                className="w-full min-h-[44px] px-3.5 rounded-xl border border-[#D6D1C7] bg-[#FAF9F6] text-sm"
              />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-semibold text-[#57534E] mb-1">
                  السعر ({settings.currency})
                </label>
                <input
                  type="number"
                  required
                  min="0"
                  step="any"
                  value={newService.price}
                  onChange={(e) => setNewService({ ...newService, price: e.target.value })}
                  className="w-full min-h-[44px] px-3.5 rounded-xl border border-[#D6D1C7] bg-[#FAF9F6] text-sm font-mono-nums"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-[#57534E] mb-1">المدة (دقيقة)</label>
                <input
                  type="number"
                  required
                  min="5"
                  max="240"
                  value={newService.duration_mins}
                  onChange={(e) => setNewService({ ...newService, duration_mins: e.target.value })}
                  className="w-full min-h-[44px] px-3.5 rounded-xl border border-[#D6D1C7] bg-[#FAF9F6] text-sm font-mono-nums"
                />
              </div>
            </div>
            <button
              type="submit"
              className="w-full min-h-[46px] bg-[#171614] hover:bg-[#2C2A26] text-white text-sm font-semibold rounded-xl cursor-pointer"
            >
              إضافة للقائمة
            </button>
          </form>

          <div className="lg:col-span-7 bg-white border border-[#E6E2D8] rounded-3xl p-5 sm:p-6 space-y-4">
            <h2 className="font-display text-lg font-bold text-[#171614]">قائمة الخدمات والتسعير</h2>

            {editingService && (
              <form
                onSubmit={handleSaveEditService}
                className="p-4 rounded-2xl bg-[#FAF9F6] border border-[#B45309] space-y-3"
              >
                <div className="flex items-center justify-between">
                  <span className="text-xs font-bold text-[#B45309]">تعديل الخدمة</span>
                  <button type="button" onClick={() => setEditingService(null)} className="cursor-pointer">
                    <X className="w-4 h-4" />
                  </button>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                  <input
                    type="text"
                    required
                    value={editingService.name}
                    onChange={(e) => setEditingService({ ...editingService, name: e.target.value })}
                    className="min-h-[42px] px-3 rounded-xl border border-[#D6D1C7] bg-white text-sm"
                  />
                  <input
                    type="number"
                    required
                    min="0"
                    step="any"
                    value={editingService.price}
                    onChange={(e) => setEditingService({ ...editingService, price: Number(e.target.value) })}
                    className="min-h-[42px] px-3 rounded-xl border border-[#D6D1C7] bg-white text-sm font-mono-nums"
                  />
                  <input
                    type="number"
                    required
                    min="5"
                    value={editingService.duration_mins}
                    onChange={(e) =>
                      setEditingService({ ...editingService, duration_mins: Number(e.target.value) })
                    }
                    className="min-h-[42px] px-3 rounded-xl border border-[#D6D1C7] bg-white text-sm font-mono-nums"
                  />
                </div>
                <input
                  type="text"
                  value={editingService.description}
                  onChange={(e) => setEditingService({ ...editingService, description: e.target.value })}
                  className="w-full min-h-[42px] px-3 rounded-xl border border-[#D6D1C7] bg-white text-sm"
                />
                <button
                  type="submit"
                  className="min-h-[42px] px-5 bg-[#B45309] text-white text-xs font-semibold rounded-xl cursor-pointer"
                >
                  حفظ التعديلات
                </button>
              </form>
            )}

            <div className="divide-y divide-[#F0EDE6]">
              {services.map((svc) => (
                <div key={svc.id} className="py-3.5 flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <div className="flex items-center gap-2">
                      <span className="font-semibold text-sm text-[#171614]">{svc.name}</span>
                      {!svc.is_active && (
                        <span className="text-[11px] text-red-700 font-medium">(مخفية عن الزبائن)</span>
                      )}
                    </div>
                    <p className="text-xs text-[#78716C] font-mono-nums mt-0.5">
                      {svc.price} {settings.currency} · {svc.duration_mins} دقيقة
                    </p>
                  </div>
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => handleToggleServiceActive(svc)}
                      className="min-h-[38px] px-3 text-xs font-semibold rounded-lg border border-[#E6E2D8] bg-[#FAF9F6] cursor-pointer"
                    >
                      {svc.is_active ? 'إخفاء' : 'تفعيل'}
                    </button>
                    <button
                      type="button"
                      onClick={() => setEditingService(svc)}
                      className="min-h-[38px] min-w-[38px] flex items-center justify-center rounded-lg border border-[#E6E2D8] bg-[#FAF9F6] cursor-pointer"
                      aria-label="تعديل"
                    >
                      <Edit3 className="w-4 h-4 text-[#57534E]" />
                    </button>
                    <button
                      type="button"
                      onClick={() => handleDeleteService(svc.id)}
                      className="min-h-[38px] min-w-[38px] flex items-center justify-center rounded-lg border border-red-200 bg-red-50 text-red-700 cursor-pointer"
                      aria-label="حذف"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* SECTION 3: SCHEDULE, WORKING HOURS, SETTINGS & HOLIDAYS */}
      {section === 'schedule' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          <form
            onSubmit={handleSaveSchedule}
            className="lg:col-span-7 bg-white border border-[#E6E2D8] rounded-3xl p-5 sm:p-6 space-y-5"
          >
            <div className="flex items-center justify-between">
              <h2 className="font-display text-lg font-bold text-[#171614]">أوقات العمل وإعدادات الصالون</h2>
              <button
                type="submit"
                disabled={savingSchedule}
                className="min-h-[42px] px-4 bg-[#171614] text-white text-xs font-semibold rounded-xl flex items-center gap-1.5 cursor-pointer"
              >
                <Save className="w-4 h-4" />
                <span>{savingSchedule ? 'جاري الحفظ...' : 'حفظ الكل'}</span>
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pb-4 border-b border-[#F0EDE6]">
              <div>
                <label className="block text-xs font-semibold text-[#57534E] mb-1">اسم الصالون</label>
                <input
                  type="text"
                  value={draftSettings.shop_name}
                  onChange={(e) => setDraftSettings({ ...draftSettings, shop_name: e.target.value })}
                  className="w-full min-h-[42px] px-3 rounded-xl border border-[#D6D1C7] bg-[#FAF9F6] text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-[#57534E] mb-1">اسم الحلاق</label>
                <input
                  type="text"
                  value={draftSettings.barber_name}
                  onChange={(e) => setDraftSettings({ ...draftSettings, barber_name: e.target.value })}
                  className="w-full min-h-[42px] px-3 rounded-xl border border-[#D6D1C7] bg-[#FAF9F6] text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-[#57534E] mb-1">العملة</label>
                <select
                  value={draftSettings.currency}
                  onChange={(e) => setDraftSettings({ ...draftSettings, currency: e.target.value })}
                  className="w-full min-h-[42px] px-3 rounded-xl border border-[#D6D1C7] bg-[#FAF9F6] text-sm"
                >
                  <option value="د.م">درهم مغربي (د.م)</option>
                  <option value="ر.س">ريال سعودي (ر.س)</option>
                  <option value="د.ج">دينار جزائري (د.ج)</option>
                  <option value="ج.م">جنيه مصري (ج.م)</option>
                  <option value="د.ت">دينار تونسي (د.ت)</option>
                  <option value="د.إ">درهم إماراتي (د.إ)</option>
                  <option value="$">دولار ($)</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-semibold text-[#57534E] mb-1">
                  رمز الدولة للواتساب (مثال: 212، 966)
                </label>
                <input
                  type="text"
                  dir="ltr"
                  value={draftSettings.country_code}
                  onChange={(e) => setDraftSettings({ ...draftSettings, country_code: e.target.value })}
                  className="w-full min-h-[42px] px-3 rounded-xl border border-[#D6D1C7] bg-[#FAF9F6] text-sm text-right font-mono-nums"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-[#57534E] mb-1">مدة الموعد (دقيقة)</label>
                <select
                  value={draftSettings.slot_duration_mins}
                  onChange={(e) =>
                    setDraftSettings({ ...draftSettings, slot_duration_mins: Number(e.target.value) })
                  }
                  className="w-full min-h-[42px] px-3 rounded-xl border border-[#D6D1C7] bg-[#FAF9F6] text-sm font-mono-nums"
                >
                  <option value={15}>15 دقيقة</option>
                  <option value={20}>20 دقيقة</option>
                  <option value={30}>30 دقيقة</option>
                  <option value={45}>45 دقيقة</option>
                  <option value={60}>60 دقيقة</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-semibold text-[#57534E] mb-1">العنوان</label>
                <input
                  type="text"
                  value={draftSettings.address}
                  onChange={(e) => setDraftSettings({ ...draftSettings, address: e.target.value })}
                  className="w-full min-h-[42px] px-3 rounded-xl border border-[#D6D1C7] bg-[#FAF9F6] text-sm"
                />
              </div>
            </div>

            <div className="space-y-3">
              {draftHours.map((day, idx) => (
                <div
                  key={day.day_of_week}
                  className="p-3 rounded-2xl bg-[#FAF9F6] border border-[#E6E2D8] flex flex-wrap items-center justify-between gap-3"
                >
                  <div className="flex items-center gap-3 min-w-[120px]">
                    <input
                      type="checkbox"
                      checked={Boolean(day.is_open)}
                      onChange={(e) => {
                        const copy = [...draftHours];
                        copy[idx] = { ...day, is_open: e.target.checked ? 1 : 0 };
                        setDraftHours(copy);
                      }}
                      className="w-5 h-5 accent-[#B45309] cursor-pointer"
                    />
                    <span className="font-semibold text-sm text-[#171614]">{day.day_name_ar}</span>
                  </div>

                  {day.is_open ? (
                    <div className="flex flex-wrap items-center gap-2 text-xs">
                      <span>من</span>
                      <input
                        type="time"
                        value={day.open_time}
                        onChange={(e) => {
                          const copy = [...draftHours];
                          copy[idx] = { ...day, open_time: e.target.value };
                          setDraftHours(copy);
                        }}
                        className="min-h-[38px] px-2 rounded-lg border border-[#D6D1C7] bg-white font-mono-nums"
                      />
                      <span>إلى</span>
                      <input
                        type="time"
                        value={day.close_time}
                        onChange={(e) => {
                          const copy = [...draftHours];
                          copy[idx] = { ...day, close_time: e.target.value };
                          setDraftHours(copy);
                        }}
                        className="min-h-[38px] px-2 rounded-lg border border-[#D6D1C7] bg-white font-mono-nums"
                      />
                    </div>
                  ) : (
                    <span className="text-xs text-red-700 font-semibold">يوم راحة (مغلق)</span>
                  )}
                </div>
              ))}
            </div>
          </form>

          {/* Holidays Manager */}
          <div className="lg:col-span-5 bg-white border border-[#E6E2D8] rounded-3xl p-5 sm:p-6 space-y-5">
            <h2 className="font-display text-lg font-bold text-[#171614]">إدارة العطل والإجازات</h2>
            <form onSubmit={handleAddHoliday} className="space-y-3">
              <div>
                <label className="block text-xs font-semibold text-[#57534E] mb-1">تاريخ العطلة</label>
                <input
                  type="date"
                  required
                  value={holidayDate}
                  onChange={(e) => setHolidayDate(e.target.value)}
                  className="w-full min-h-[44px] px-3 rounded-xl border border-[#D6D1C7] bg-[#FAF9F6] text-sm font-mono-nums"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-[#57534E] mb-1">السبب / المناسبة</label>
                <input
                  type="text"
                  required
                  value={holidayReason}
                  onChange={(e) => setHolidayReason(e.target.value)}
                  placeholder="مثال: عيد الأضحى / إجازة خاصة"
                  className="w-full min-h-[44px] px-3 rounded-xl border border-[#D6D1C7] bg-[#FAF9F6] text-sm"
                />
              </div>
              <button
                type="submit"
                className="w-full min-h-[44px] bg-[#B45309] hover:bg-[#92400E] text-white text-sm font-semibold rounded-xl cursor-pointer"
              >
                إضافة يوم عطلة
              </button>
            </form>

            <div className="divide-y divide-[#F0EDE6]">
              {holidays.length === 0 ? (
                <p className="text-xs text-[#78716C] py-3">لا توجد عطل مسجلة.</p>
              ) : (
                holidays.map((h) => (
                  <div key={h.id} className="py-3 flex items-center justify-between gap-2">
                    <div>
                      <p className="text-sm font-semibold text-[#171614]">{h.reason}</p>
                      <p className="text-xs font-mono-nums text-[#78716C]">{h.date}</p>
                    </div>
                    <button
                      type="button"
                      onClick={() => handleDeleteHoliday(h.id)}
                      className="min-h-[38px] min-w-[38px] flex items-center justify-center rounded-lg border border-red-200 bg-red-50 text-red-700 cursor-pointer"
                      aria-label="حذف العطلة"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      )}

      {/* SECTION 4: CUSTOMERS & DIRECT WHATSAPP */}
      {section === 'customers' && (
        <div className="bg-white border border-[#E6E2D8] rounded-3xl p-5 sm:p-6 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h2 className="font-display text-lg font-bold text-[#171614]">
              سجل الزبائن ({customers.length})
            </h2>
            <div className="relative w-full sm:w-64">
              <Search className="w-4 h-4 text-[#78716C] absolute right-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={customerSearch}
                onChange={(e) => setCustomerSearch(e.target.value)}
                placeholder="بحث بالاسم أو الهاتف..."
                className="w-full min-h-[42px] pr-9 pl-3 rounded-xl border border-[#D6D1C7] bg-[#FAF9F6] text-sm"
              />
            </div>
          </div>

          {filteredCustomers.length === 0 ? (
            <p className="text-sm text-[#78716C] py-6 text-center">لا يوجد زبائن مسجلون بعد.</p>
          ) : (
            <div className="divide-y divide-[#F0EDE6]">
              {filteredCustomers.map((c) => (
                <div key={c.id} className="py-3.5 flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <div className="font-semibold text-sm text-[#171614]">{c.name}</div>
                    <div className="text-xs text-[#78716C] flex flex-wrap items-center gap-2 mt-0.5">
                      <span className="font-mono-nums" dir="ltr">
                        {c.phone}
                      </span>
                      <span>·</span>
                      <span className="tabular-nums">{c.haircuts_count} حلاقة</span>
                      <span>·</span>
                      <span
                        className={`font-mono-nums font-semibold ${
                          (c.total_debt ?? 0) > 0 ? 'text-red-700' : 'text-emerald-700'
                        }`}
                      >
                        {(c.total_debt ?? 0) > 0
                          ? `دين: ${c.total_debt} ${settings.currency}`
                          : 'بدون دين'}
                      </span>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() =>
                      setWaTarget({
                        name: c.name,
                        phone: c.phone,
                        customText: `مرحباً ${c.name}، تحية طيبة من ${settings.shop_name}! دورك متاح الآن إن كنت ترغب في الحضور.`,
                      })
                    }
                    className="min-h-[40px] px-3.5 bg-[#15803D] text-white text-xs font-semibold rounded-xl flex items-center gap-1.5 cursor-pointer"
                  >
                    <MessageCircle className="w-4 h-4" />
                    <span>مراسلة واتساب</span>
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* WhatsApp Message Modal */}
      {waTarget && (
        <div className="fixed inset-0 z-50 bg-black/50 backdrop-blur-sm flex items-end sm:items-center justify-center p-0 sm:p-4">
          <div className="bg-white w-full sm:max-w-lg rounded-t-3xl sm:rounded-3xl p-5 sm:p-6 space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="font-display text-lg font-bold text-[#171614]">
                إرسال رسالة واتساب إلى {waTarget.name}
              </h3>
              <button
                type="button"
                onClick={() => setWaTarget(null)}
                className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-xl bg-[#F3F1EC] cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="flex flex-wrap gap-2">
              {[
                {
                  label: 'حان دورك الآن',
                  text: `مرحباً ${waTarget.name}، حان دورك الآن في ${settings.shop_name}! نرجو التفضل.`,
                },
                {
                  label: 'تأكيد الموعد',
                  text: `مرحباً ${waTarget.name}، تم تأكيد موعد حلاقتك في ${settings.shop_name}. بانتظارك!`,
                },
                {
                  label: 'تأخر بسيط (10 د)',
                  text: `مرحباً ${waTarget.name}، نعتذر عن تأخير بسيط حوالي 10 دقائق، سنستقبلك فور فراغ الكرسي.`,
                },
              ].map((tpl) => (
                <button
                  key={tpl.label}
                  type="button"
                  onClick={() => setWaTarget({ ...waTarget, customText: tpl.text })}
                  className="min-h-[36px] px-3 py-1.5 rounded-lg border border-[#E6E2D8] bg-[#FAF9F6] text-xs font-semibold hover:border-[#15803D] cursor-pointer"
                >
                  {tpl.label}
                </button>
              ))}
            </div>

            <textarea
              rows={4}
              value={waTarget.customText}
              onChange={(e) => setWaTarget({ ...waTarget, customText: e.target.value })}
              className="w-full p-3.5 rounded-2xl border border-[#D6D1C7] bg-[#FAF9F6] text-sm"
            />

            <a
              href={buildWhatsAppUrl(waTarget.phone, waTarget.customText, settings.country_code)}
              target="_blank"
              rel="noopener noreferrer"
              onClick={() => setWaTarget(null)}
              className="w-full min-h-[48px] bg-[#15803D] hover:bg-[#166534] text-white font-bold text-sm rounded-xl flex items-center justify-center gap-2"
            >
              <MessageCircle className="w-4 h-4" />
              <span>فتح واتساب وإرسال الرسالة</span>
            </a>
          </div>
        </div>
      )}
    </div>
  );
}
