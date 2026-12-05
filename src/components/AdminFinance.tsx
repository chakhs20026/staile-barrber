import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowDownLeft,
  ArrowUpRight,
  CreditCard,
  MessageCircle,
  Package,
  Plus,
  ShoppingBag,
  Trash2,
  Wallet,
  X,
} from 'lucide-react';
import { adminApi, buildWhatsAppUrl, getTodayIso } from '../lib/api.ts';
import groomingProductsImg from '../assets/images/barber_grooming_products_1796085316555.jpg';
import type {
  CustomerProfile,
  DebtItem,
  InventoryCategory,
  InventoryItem,
  ShopSettings,
  TransactionCategory,
  TransactionItem,
  TransactionType,
} from '../types.ts';

interface AdminFinanceProps {
  token: string;
  settings: ShopSettings;
  customers: CustomerProfile[];
  onRefreshOperations: () => Promise<void>;
}

type FinanceTab = 'ledger' | 'debts' | 'inventory';

const CATEGORY_LABELS: Record<TransactionCategory, string> = {
  haircut: 'حلاقة',
  product_sale: 'بيع سلعة',
  debt_payment: 'سداد دين',
  supplies: 'مستلزمات الصالون',
  rent: 'كراء المحل',
  utilities: 'ماء وكهرباء',
  other: 'أخرى',
};

export default function AdminFinance({
  token,
  settings,
  customers,
  onRefreshOperations,
}: AdminFinanceProps) {
  const [tab, setTab] = useState<FinanceTab>('ledger');
  const [loading, setLoading] = useState(true);
  const [feedback, setFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  const [summary, setSummary] = useState({
    todayIncome: 0,
    monthIncome: 0,
    monthExpenses: 0,
    netProfit: 0,
    outstandingDebts: 0,
    lowStockCount: 0,
  });
  const [transactions, setTransactions] = useState<TransactionItem[]>([]);
  const [debts, setDebts] = useState<DebtItem[]>([]);
  const [inventory, setInventory] = useState<InventoryItem[]>([]);

  // Ledger state
  const [txFilter, setTxFilter] = useState<'all' | 'income' | 'expense'>('all');
  const [newTx, setNewTx] = useState<{
    type: TransactionType;
    category: TransactionCategory;
    amount: string;
    description: string;
    tx_date: string;
  }>({
    type: 'income',
    category: 'haircut',
    amount: '',
    description: '',
    tx_date: getTodayIso(),
  });

  // Debts state
  const [showPaidDebts, setShowPaidDebts] = useState(false);
  const [partialDebtId, setPartialDebtId] = useState<number | null>(null);
  const [partialAmount, setPartialAmount] = useState('');
  const [debtCustomerMode, setDebtCustomerMode] = useState<'existing' | 'new'>(
    customers.length > 0 ? 'existing' : 'new'
  );
  const [newDebt, setNewDebt] = useState({
    customerId: customers[0]?.id ? String(customers[0].id) : '',
    customerName: '',
    customerPhone: '',
    amount: '',
    description: '',
  });

  // Inventory state
  const [newInv, setNewInv] = useState<{
    name: string;
    category: InventoryCategory;
    quantity: string;
    min_stock: string;
    cost_price: string;
    sell_price: string;
  }>({
    name: '',
    category: 'retail',
    quantity: '10',
    min_stock: '3',
    cost_price: '',
    sell_price: '',
  });
  const [invImgFailed, setInvImgFailed] = useState(false);

  const loadFinance = async () => {
    try {
      const data = await adminApi.getFinance(token);
      setSummary(data.summary);
      setTransactions(data.transactions);
      setDebts(data.debts);
      setInventory(data.inventory);
    } catch (err) {
      setFeedback({ type: 'err', text: err instanceof Error ? err.message : 'تعذر تحميل البيانات المالية.' });
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadFinance();
  }, [token]);

  const filteredTx = useMemo(() => {
    if (txFilter === 'all') return transactions;
    return transactions.filter((t) => t.type === txFilter);
  }, [transactions, txFilter]);

  const visibleDebts = useMemo(() => {
    if (showPaidDebts) return debts;
    return debts.filter((d) => d.status !== 'paid');
  }, [debts, showPaidDebts]);

  const handleAddTx = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await adminApi.addTransaction(token, {
        type: newTx.type,
        category: newTx.category,
        amount: Number(newTx.amount),
        description: newTx.description,
        tx_date: newTx.tx_date,
      });
      setNewTx({ ...newTx, amount: '', description: '' });
      await loadFinance();
      setFeedback({ type: 'ok', text: 'تم تسجيل العملية المالية بنجاح.' });
    } catch (err) {
      setFeedback({ type: 'err', text: err instanceof Error ? err.message : 'تعذر حفظ العملية.' });
    }
  };

  const handleDeleteTx = async (id: number) => {
    try {
      await adminApi.deleteTransaction(token, id);
      await loadFinance();
    } catch (err) {
      setFeedback({ type: 'err', text: err instanceof Error ? err.message : 'تعذر حذف العملية.' });
    }
  };

  const handleAddDebt = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await adminApi.addDebt(token, {
        customerId: debtCustomerMode === 'existing' ? Number(newDebt.customerId) : undefined,
        customerName: debtCustomerMode === 'new' ? newDebt.customerName : undefined,
        customerPhone: debtCustomerMode === 'new' ? newDebt.customerPhone : undefined,
        amount: Number(newDebt.amount),
        description: newDebt.description,
      });
      setNewDebt({ ...newDebt, customerName: '', customerPhone: '', amount: '', description: '' });
      await Promise.all([loadFinance(), onRefreshOperations()]);
      setFeedback({ type: 'ok', text: 'تم تسجيل الدين وسيظهر للزبون في حسابه.' });
    } catch (err) {
      setFeedback({ type: 'err', text: err instanceof Error ? err.message : 'تعذر تسجيل الدين.' });
    }
  };

  const handlePayDebt = async (debtId: number, amount: number) => {
    try {
      await adminApi.payDebt(token, debtId, amount);
      setPartialDebtId(null);
      setPartialAmount('');
      await Promise.all([loadFinance(), onRefreshOperations()]);
      setFeedback({ type: 'ok', text: 'تم تسجيل السداد وإضافته إلى الدخل.' });
    } catch (err) {
      setFeedback({ type: 'err', text: err instanceof Error ? err.message : 'تعذر تسجيل السداد.' });
    }
  };

  const handleDeleteDebt = async (id: number) => {
    try {
      await adminApi.deleteDebt(token, id);
      await Promise.all([loadFinance(), onRefreshOperations()]);
    } catch (err) {
      setFeedback({ type: 'err', text: err instanceof Error ? err.message : 'تعذر حذف الدين.' });
    }
  };

  const handleAddInventory = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await adminApi.addInventory(token, {
        name: newInv.name,
        category: newInv.category,
        quantity: Number(newInv.quantity),
        min_stock: Number(newInv.min_stock),
        cost_price: Number(newInv.cost_price) || 0,
        sell_price: Number(newInv.sell_price) || 0,
      });
      setNewInv({
        name: '',
        category: 'retail',
        quantity: '10',
        min_stock: '3',
        cost_price: '',
        sell_price: '',
      });
      await loadFinance();
      setFeedback({ type: 'ok', text: 'تمت إضافة السلعة للمخزون.' });
    } catch (err) {
      setFeedback({ type: 'err', text: err instanceof Error ? err.message : 'تعذر إضافة السلعة.' });
    }
  };

  const handleAdjustQty = async (id: number, delta: number) => {
    try {
      await adminApi.updateInventoryQty(token, id, delta);
      await loadFinance();
    } catch (err) {
      setFeedback({ type: 'err', text: err instanceof Error ? err.message : 'تعذر تعديل الكمية.' });
    }
  };

  const handleSellUnit = async (id: number) => {
    try {
      await adminApi.sellInventory(token, id, 1);
      await loadFinance();
      setFeedback({ type: 'ok', text: 'تم بيع قطعة وتسجيل المبلغ في الدخل.' });
    } catch (err) {
      setFeedback({ type: 'err', text: err instanceof Error ? err.message : 'تعذر تسجيل البيع.' });
    }
  };

  const handleDeleteInventory = async (id: number) => {
    try {
      await adminApi.deleteInventory(token, id);
      await loadFinance();
    } catch (err) {
      setFeedback({ type: 'err', text: err instanceof Error ? err.message : 'تعذر حذف السلعة.' });
    }
  };

  return (
    <div className="space-y-6">
      {/* 4 Financial KPI Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
        <div className="bg-white border border-[#E6E2D8] rounded-2xl p-4 sm:p-5">
          <p className="text-xs font-medium text-[#78716C]">دخل اليوم</p>
          <p className="font-display text-2xl sm:text-3xl font-extrabold text-emerald-700 font-mono-nums mt-1">
            {summary.todayIncome} <span className="text-sm font-sans">{settings.currency}</span>
          </p>
        </div>
        <div className="bg-white border border-[#E6E2D8] rounded-2xl p-4 sm:p-5">
          <p className="text-xs font-medium text-[#78716C]">دخل الشهر</p>
          <p className="font-display text-2xl sm:text-3xl font-extrabold text-[#171614] font-mono-nums mt-1">
            {summary.monthIncome} <span className="text-sm font-sans">{settings.currency}</span>
          </p>
        </div>
        <div className="bg-white border border-[#E6E2D8] rounded-2xl p-4 sm:p-5">
          <p className="text-xs font-medium text-[#78716C]">صافي الربح الإجمالي</p>
          <p
            className={`font-display text-2xl sm:text-3xl font-extrabold font-mono-nums mt-1 ${
              summary.netProfit >= 0 ? 'text-[#B45309]' : 'text-red-700'
            }`}
          >
            {summary.netProfit} <span className="text-sm font-sans">{settings.currency}</span>
          </p>
        </div>
        <div className="bg-white border border-[#E6E2D8] rounded-2xl p-4 sm:p-5">
          <p className="text-xs font-medium text-[#78716C]">ديون عند الزبائن</p>
          <p className="font-display text-2xl sm:text-3xl font-extrabold text-red-700 font-mono-nums mt-1">
            {summary.outstandingDebts} <span className="text-sm font-sans">{settings.currency}</span>
          </p>
        </div>
      </div>

      {/* Sub-navigation */}
      <div className="flex items-center gap-1.5 p-1.5 bg-[#EFECE4] rounded-2xl overflow-x-auto no-scrollbar">
        {[
          { id: 'ledger', label: 'المال والدخل والمصاريف', icon: Wallet },
          { id: 'debts', label: 'إدارة الديون', icon: CreditCard },
          { id: 'inventory', label: 'السلع والمخزون', icon: Package },
        ].map((item) => {
          const Icon = item.icon;
          const active = tab === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => setTab(item.id as FinanceTab)}
              className={`min-h-[44px] px-4 py-2 rounded-xl text-xs sm:text-sm font-semibold flex items-center gap-2 whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
                active ? 'bg-white text-[#171614] shadow-sm' : 'text-[#57534E] hover:text-[#171614]'
              }`}
            >
              <Icon className="w-4 h-4" />
              <span>{item.label}</span>
              {item.id === 'inventory' && summary.lowStockCount > 0 && (
                <span className="text-[11px] text-amber-800 font-mono-nums">
                  ({summary.lowStockCount} منخفض)
                </span>
              )}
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

      {loading ? (
        <div className="h-48 rounded-3xl bg-white border border-[#E6E2D8] animate-pulse" />
      ) : (
        <>
          {/* TAB 1: INCOME & EXPENSES LEDGER */}
          {tab === 'ledger' && (
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
              <form
                onSubmit={handleAddTx}
                className="lg:col-span-5 bg-white border border-[#E6E2D8] rounded-3xl p-5 sm:p-6 space-y-4"
              >
                <h2 className="font-display text-lg font-bold text-[#171614]">تسجيل دخل أو مصروف</h2>

                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => setNewTx({ ...newTx, type: 'income', category: 'haircut' })}
                    className={`min-h-[44px] rounded-xl text-sm font-bold border flex items-center justify-center gap-1.5 cursor-pointer ${
                      newTx.type === 'income'
                        ? 'bg-emerald-700 text-white border-emerald-700'
                        : 'bg-[#FAF9F6] text-[#57534E] border-[#E6E2D8]'
                    }`}
                  >
                    <ArrowDownLeft className="w-4 h-4" />
                    <span>مدخول (+)</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setNewTx({ ...newTx, type: 'expense', category: 'supplies' })}
                    className={`min-h-[44px] rounded-xl text-sm font-bold border flex items-center justify-center gap-1.5 cursor-pointer ${
                      newTx.type === 'expense'
                        ? 'bg-red-700 text-white border-red-700'
                        : 'bg-[#FAF9F6] text-[#57534E] border-[#E6E2D8]'
                    }`}
                  >
                    <ArrowUpRight className="w-4 h-4" />
                    <span>مصروف (-)</span>
                  </button>
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-semibold text-[#57534E] mb-1">
                      المبلغ ({settings.currency})
                    </label>
                    <input
                      type="number"
                      required
                      min="0.1"
                      step="any"
                      value={newTx.amount}
                      onChange={(e) => setNewTx({ ...newTx, amount: e.target.value })}
                      className="w-full min-h-[44px] px-3 rounded-xl border border-[#D6D1C7] bg-[#FAF9F6] text-sm font-mono-nums"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-[#57534E] mb-1">التصنيف</label>
                    <select
                      value={newTx.category}
                      onChange={(e) =>
                        setNewTx({ ...newTx, category: e.target.value as TransactionCategory })
                      }
                      className="w-full min-h-[44px] px-3 rounded-xl border border-[#D6D1C7] bg-[#FAF9F6] text-sm"
                    >
                      {newTx.type === 'income' ? (
                        <>
                          <option value="haircut">حلاقة</option>
                          <option value="product_sale">بيع سلعة</option>
                          <option value="debt_payment">سداد دين</option>
                          <option value="other">دخل آخر</option>
                        </>
                      ) : (
                        <>
                          <option value="supplies">شراء مستلزمات</option>
                          <option value="rent">كراء المحل</option>
                          <option value="utilities">ماء وكهرباء</option>
                          <option value="other">مصروف آخر</option>
                        </>
                      )}
                    </select>
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-[#57534E] mb-1">الوصف</label>
                  <input
                    type="text"
                    required
                    value={newTx.description}
                    onChange={(e) => setNewTx({ ...newTx, description: e.target.value })}
                    placeholder="مثال: حلاقة زبون / شراء شفرات"
                    className="w-full min-h-[44px] px-3 rounded-xl border border-[#D6D1C7] bg-[#FAF9F6] text-sm"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-[#57534E] mb-1">التاريخ</label>
                  <input
                    type="date"
                    required
                    value={newTx.tx_date}
                    onChange={(e) => setNewTx({ ...newTx, tx_date: e.target.value })}
                    className="w-full min-h-[44px] px-3 rounded-xl border border-[#D6D1C7] bg-[#FAF9F6] text-sm font-mono-nums"
                  />
                </div>

                <button
                  type="submit"
                  className="w-full min-h-[46px] bg-[#171614] hover:bg-[#2C2A26] text-white text-sm font-semibold rounded-xl flex items-center justify-center gap-1.5 cursor-pointer"
                >
                  <Plus className="w-4 h-4" />
                  <span>حفظ العملية</span>
                </button>
              </form>

              <div className="lg:col-span-7 bg-white border border-[#E6E2D8] rounded-3xl p-5 sm:p-6 space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h2 className="font-display text-lg font-bold text-[#171614]">السجل المالي</h2>
                  <div className="flex items-center gap-1.5">
                    {[
                      { k: 'all', l: 'الكل' },
                      { k: 'income', l: 'الدخل' },
                      { k: 'expense', l: 'المصاريف' },
                    ].map((f) => (
                      <button
                        key={f.k}
                        type="button"
                        onClick={() => setTxFilter(f.k as typeof txFilter)}
                        className={`min-h-[36px] px-3 rounded-lg text-xs font-semibold cursor-pointer ${
                          txFilter === f.k ? 'bg-[#171614] text-white' : 'bg-[#F3F1EC] text-[#57534E]'
                        }`}
                      >
                        {f.l}
                      </button>
                    ))}
                  </div>
                </div>

                {filteredTx.length === 0 ? (
                  <p className="text-sm text-[#78716C] py-8 text-center">
                    لا توجد عمليات مالية مسجلة حتى الآن.
                  </p>
                ) : (
                  <div className="divide-y divide-[#F0EDE6]">
                    {filteredTx.map((t) => (
                      <div key={t.id} className="py-3 flex items-center justify-between gap-3">
                        <div className="space-y-0.5">
                          <p className="text-sm font-semibold text-[#171614]">{t.description}</p>
                          <p className="text-xs text-[#78716C] flex items-center gap-2">
                            <span>{CATEGORY_LABELS[t.category] ?? t.category}</span>
                            <span>·</span>
                            <span className="font-mono-nums">{t.tx_date}</span>
                          </p>
                        </div>
                        <div className="flex items-center gap-2.5">
                          <span
                            className={`font-mono-nums font-bold text-sm ${
                              t.type === 'income' ? 'text-emerald-700' : 'text-red-700'
                            }`}
                          >
                            {t.type === 'income' ? '+' : '-'}
                            {t.amount} {settings.currency}
                          </span>
                          <button
                            type="button"
                            onClick={() => handleDeleteTx(t.id)}
                            className="min-h-[36px] min-w-[36px] flex items-center justify-center rounded-lg text-[#78716C] hover:text-red-700 hover:bg-red-50 cursor-pointer"
                            aria-label="حذف"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          )}

          {/* TAB 2: DEBTS MANAGEMENT */}
          {tab === 'debts' && (
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
              <form
                onSubmit={handleAddDebt}
                className="lg:col-span-5 bg-white border border-[#E6E2D8] rounded-3xl p-5 sm:p-6 space-y-4"
              >
                <h2 className="font-display text-lg font-bold text-[#171614]">تسجيل دين جديد على زبون</h2>

                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => setDebtCustomerMode('existing')}
                    disabled={customers.length === 0}
                    className={`min-h-[40px] rounded-xl text-xs font-semibold border cursor-pointer disabled:opacity-50 ${
                      debtCustomerMode === 'existing'
                        ? 'bg-[#171614] text-white border-[#171614]'
                        : 'bg-[#FAF9F6] text-[#57534E] border-[#E6E2D8]'
                    }`}
                  >
                    زبون مسجل
                  </button>
                  <button
                    type="button"
                    onClick={() => setDebtCustomerMode('new')}
                    className={`min-h-[40px] rounded-xl text-xs font-semibold border cursor-pointer ${
                      debtCustomerMode === 'new'
                        ? 'bg-[#171614] text-white border-[#171614]'
                        : 'bg-[#FAF9F6] text-[#57534E] border-[#E6E2D8]'
                    }`}
                  >
                    زبون جديد
                  </button>
                </div>

                {debtCustomerMode === 'existing' ? (
                  <div>
                    <label className="block text-xs font-semibold text-[#57534E] mb-1">اختر الزبون</label>
                    <select
                      required
                      value={newDebt.customerId}
                      onChange={(e) => setNewDebt({ ...newDebt, customerId: e.target.value })}
                      className="w-full min-h-[44px] px-3 rounded-xl border border-[#D6D1C7] bg-[#FAF9F6] text-sm"
                    >
                      {customers.map((c) => (
                        <option key={c.id} value={c.id}>
                          {c.name} ({c.phone})
                        </option>
                      ))}
                    </select>
                  </div>
                ) : (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="block text-xs font-semibold text-[#57534E] mb-1">اسم الزبون</label>
                      <input
                        type="text"
                        required
                        value={newDebt.customerName}
                        onChange={(e) => setNewDebt({ ...newDebt, customerName: e.target.value })}
                        className="w-full min-h-[44px] px-3 rounded-xl border border-[#D6D1C7] bg-[#FAF9F6] text-sm"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-[#57534E] mb-1">رقم الهاتف</label>
                      <input
                        type="tel"
                        required
                        dir="ltr"
                        value={newDebt.customerPhone}
                        onChange={(e) => setNewDebt({ ...newDebt, customerPhone: e.target.value })}
                        className="w-full min-h-[44px] px-3 rounded-xl border border-[#D6D1C7] bg-[#FAF9F6] text-sm text-right font-mono-nums"
                      />
                    </div>
                  </div>
                )}

                <div>
                  <label className="block text-xs font-semibold text-[#57534E] mb-1">
                    قيمة الدين ({settings.currency})
                  </label>
                  <input
                    type="number"
                    required
                    min="1"
                    step="any"
                    value={newDebt.amount}
                    onChange={(e) => setNewDebt({ ...newDebt, amount: e.target.value })}
                    className="w-full min-h-[44px] px-3 rounded-xl border border-[#D6D1C7] bg-[#FAF9F6] text-sm font-mono-nums"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-[#57534E] mb-1">سبب الدين</label>
                  <input
                    type="text"
                    required
                    value={newDebt.description}
                    onChange={(e) => setNewDebt({ ...newDebt, description: e.target.value })}
                    placeholder="مثال: حلاقة كاملة / زيت لحية"
                    className="w-full min-h-[44px] px-3 rounded-xl border border-[#D6D1C7] bg-[#FAF9F6] text-sm"
                  />
                </div>

                <button
                  type="submit"
                  className="w-full min-h-[46px] bg-[#B45309] hover:bg-[#92400E] text-white text-sm font-semibold rounded-xl cursor-pointer"
                >
                  تسجيل الدين
                </button>
              </form>

              <div className="lg:col-span-7 bg-white border border-[#E6E2D8] rounded-3xl p-5 sm:p-6 space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h2 className="font-display text-lg font-bold text-[#171614]">سجل ديون الزبائن</h2>
                  <button
                    type="button"
                    onClick={() => setShowPaidDebts((v) => !v)}
                    className="min-h-[36px] px-3 rounded-lg bg-[#F3F1EC] text-xs font-semibold text-[#57534E] cursor-pointer"
                  >
                    {showPaidDebts ? 'إخفاء المسددة' : 'عرض المسددة أيضاً'}
                  </button>
                </div>

                {visibleDebts.length === 0 ? (
                  <p className="text-sm text-[#78716C] py-8 text-center">
                    لا توجد ديون غير مسددة حالياً.
                  </p>
                ) : (
                  <div className="space-y-3">
                    {visibleDebts.map((d) => {
                      const remaining = Math.max(0, d.amount - d.paid_amount);
                      const isPaid = d.status === 'paid';
                      const waReminder = buildWhatsAppUrl(
                        d.customer_phone || '',
                        `مرحباً ${d.customer_name}، تذكير ودي من ${settings.shop_name} بوجود رصيد مستحق بقيمة ${remaining} ${settings.currency} (${d.description}).`,
                        settings.country_code
                      );

                      return (
                        <div
                          key={d.id}
                          className={`p-4 rounded-2xl border space-y-3 ${
                            isPaid ? 'bg-[#FAF9F6] border-[#E6E2D8]' : 'bg-white border-[#E6E2D8]'
                          }`}
                        >
                          <div className="flex flex-wrap items-start justify-between gap-2">
                            <div>
                              <div className="flex items-center gap-2">
                                <span className="font-bold text-sm text-[#171614]">{d.customer_name}</span>
                                <span className="text-xs font-mono-nums text-[#78716C]" dir="ltr">
                                  {d.customer_phone}
                                </span>
                              </div>
                              <p className="text-xs text-[#57534E] mt-0.5">
                                {d.description} · <span className="font-mono-nums">{d.created_at.slice(0, 10)}</span>
                              </p>
                            </div>

                            <div className="text-left">
                              {isPaid ? (
                                <span className="text-xs font-bold text-emerald-700 bg-emerald-50 border border-emerald-200 px-2.5 py-1 rounded-lg">
                                  تم السداد بالكامل
                                </span>
                              ) : (
                                <div>
                                  <span className="font-mono-nums font-extrabold text-base text-red-700">
                                    المتبقي: {remaining} {settings.currency}
                                  </span>
                                  {d.paid_amount > 0 && (
                                    <p className="text-[11px] font-mono-nums text-[#78716C]">
                                      مدفوع {d.paid_amount} من {d.amount}
                                    </p>
                                  )}
                                </div>
                              )}
                            </div>
                          </div>

                          <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-[#F0EDE6]">
                            {!isPaid && (
                              <>
                                <button
                                  type="button"
                                  onClick={() => handlePayDebt(d.id, remaining)}
                                  className="min-h-[38px] px-3 bg-emerald-700 text-white text-xs font-semibold rounded-xl cursor-pointer"
                                >
                                  سداد كامل
                                </button>
                                <button
                                  type="button"
                                  onClick={() => {
                                    setPartialDebtId(partialDebtId === d.id ? null : d.id);
                                    setPartialAmount('');
                                  }}
                                  className="min-h-[38px] px-3 bg-[#F3F1EC] text-[#171614] text-xs font-semibold rounded-xl cursor-pointer"
                                >
                                  دفعة جزئية
                                </button>
                                <a
                                  href={waReminder}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  className="min-h-[38px] px-3 bg-white border border-[#E6E2D8] text-[#15803D] text-xs font-semibold rounded-xl flex items-center gap-1"
                                >
                                  <MessageCircle className="w-3.5 h-3.5" />
                                  <span>تذكير</span>
                                </a>
                              </>
                            )}
                            <button
                              type="button"
                              onClick={() => handleDeleteDebt(d.id)}
                              className="min-h-[38px] px-2.5 text-xs text-red-700 hover:bg-red-50 rounded-xl mr-auto cursor-pointer"
                              aria-label="حذف سجل الدين"
                            >
                              <Trash2 className="w-4 h-4" />
                            </button>
                          </div>

                          {partialDebtId === d.id && (
                            <div className="flex items-center gap-2 pt-2">
                              <input
                                type="number"
                                min="1"
                                max={remaining}
                                step="any"
                                value={partialAmount}
                                onChange={(e) => setPartialAmount(e.target.value)}
                                placeholder="المبلغ المدفوع"
                                className="flex-1 min-h-[40px] px-3 rounded-xl border border-[#D6D1C7] bg-[#FAF9F6] text-sm font-mono-nums"
                              />
                              <button
                                type="button"
                                onClick={() => handlePayDebt(d.id, Number(partialAmount))}
                                className="min-h-[40px] px-4 bg-[#171614] text-white text-xs font-semibold rounded-xl cursor-pointer"
                              >
                                تأكيد الدفعة
                              </button>
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            </div>
          )}

          {/* TAB 3: INVENTORY & SUPPLIES */}
          {tab === 'inventory' && (
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
              <div className="lg:col-span-5 space-y-5">
                <div className="rounded-3xl overflow-hidden border border-[#E6E2D8] bg-stone-200 h-44">
                  {!invImgFailed ? (
                    <img
                      src={groomingProductsImg}
                      alt="السلع ومستحضرات العناية"
                      referrerPolicy="no-referrer"
                      onError={() => setInvImgFailed(true)}
                      className="w-full h-full object-cover"
                    />
                  ) : (
                    <div className="w-full h-full flex items-center justify-center text-stone-600">
                      <ShoppingBag className="w-8 h-8" />
                    </div>
                  )}
                </div>

                <form
                  onSubmit={handleAddInventory}
                  className="bg-white border border-[#E6E2D8] rounded-3xl p-5 sm:p-6 space-y-4"
                >
                  <h2 className="font-display text-lg font-bold text-[#171614]">إضافة سلعة / منتج جديد</h2>

                  <div>
                    <label className="block text-xs font-semibold text-[#57534E] mb-1">اسم السلعة</label>
                    <input
                      type="text"
                      required
                      value={newInv.name}
                      onChange={(e) => setNewInv({ ...newInv, name: e.target.value })}
                      placeholder="مثال: كريم تصفيف / شفرات"
                      className="w-full min-h-[44px] px-3 rounded-xl border border-[#D6D1C7] bg-[#FAF9F6] text-sm"
                    />
                  </div>

                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <label className="block text-xs font-semibold text-[#57534E] mb-1">النوع</label>
                      <select
                        value={newInv.category}
                        onChange={(e) =>
                          setNewInv({ ...newInv, category: e.target.value as InventoryCategory })
                        }
                        className="w-full min-h-[44px] px-3 rounded-xl border border-[#D6D1C7] bg-[#FAF9F6] text-sm"
                      >
                        <option value="retail">سلعة للبيع للزبائن</option>
                        <option value="supply">مستلزمات عمل الصالون</option>
                      </select>
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-[#57534E] mb-1">الكمية الحالية</label>
                      <input
                        type="number"
                        required
                        min="0"
                        value={newInv.quantity}
                        onChange={(e) => setNewInv({ ...newInv, quantity: e.target.value })}
                        className="w-full min-h-[44px] px-3 rounded-xl border border-[#D6D1C7] bg-[#FAF9F6] text-sm font-mono-nums"
                      />
                    </div>
                  </div>

                  <div className="grid grid-cols-3 gap-2.5">
                    <div>
                      <label className="block text-xs font-semibold text-[#57534E] mb-1">حد التنبيه</label>
                      <input
                        type="number"
                        required
                        min="0"
                        value={newInv.min_stock}
                        onChange={(e) => setNewInv({ ...newInv, min_stock: e.target.value })}
                        className="w-full min-h-[42px] px-2.5 rounded-xl border border-[#D6D1C7] bg-[#FAF9F6] text-sm font-mono-nums"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-[#57534E] mb-1">ثمن الشراء</label>
                      <input
                        type="number"
                        min="0"
                        step="any"
                        value={newInv.cost_price}
                        onChange={(e) => setNewInv({ ...newInv, cost_price: e.target.value })}
                        className="w-full min-h-[42px] px-2.5 rounded-xl border border-[#D6D1C7] bg-[#FAF9F6] text-sm font-mono-nums"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-[#57534E] mb-1">ثمن البيع</label>
                      <input
                        type="number"
                        min="0"
                        step="any"
                        value={newInv.sell_price}
                        onChange={(e) => setNewInv({ ...newInv, sell_price: e.target.value })}
                        className="w-full min-h-[42px] px-2.5 rounded-xl border border-[#D6D1C7] bg-[#FAF9F6] text-sm font-mono-nums"
                      />
                    </div>
                  </div>

                  <button
                    type="submit"
                    className="w-full min-h-[46px] bg-[#171614] hover:bg-[#2C2A26] text-white text-sm font-semibold rounded-xl cursor-pointer"
                  >
                    إضافة للمخزون
                  </button>
                </form>
              </div>

              <div className="lg:col-span-7 bg-white border border-[#E6E2D8] rounded-3xl p-5 sm:p-6 space-y-4">
                <h2 className="font-display text-lg font-bold text-[#171614]">جرد السلع والمخزون</h2>

                {inventory.length === 0 ? (
                  <p className="text-sm text-[#78716C] py-8 text-center">المخزون فارغ حالياً.</p>
                ) : (
                  <div className="divide-y divide-[#F0EDE6]">
                    {inventory.map((item) => {
                      const isLow = item.quantity <= item.min_stock;
                      return (
                        <div key={item.id} className="py-4 flex flex-wrap items-center justify-between gap-3">
                          <div className="space-y-1">
                            <div className="flex items-center gap-2 flex-wrap">
                              <span className="font-bold text-sm text-[#171614]">{item.name}</span>
                              {isLow && (
                                <span className="inline-flex items-center gap-1 text-xs font-bold text-amber-800 bg-amber-50 border border-amber-200 px-2 py-0.5 rounded-md">
                                  <AlertTriangle className="w-3.5 h-3.5" />
                                  <span>مخزون منخفض</span>
                                </span>
                              )}
                            </div>
                            <p className="text-xs text-[#78716C] flex flex-wrap items-center gap-2">
                              <span>{item.category === 'retail' ? 'سلعة للبيع' : 'مستلزمات عمل'}</span>
                              <span>·</span>
                              <span className="font-mono-nums">
                                الشراء: {item.cost_price} {settings.currency}
                              </span>
                              {item.sell_price > 0 && (
                                <>
                                  <span>·</span>
                                  <span className="font-mono-nums text-[#B45309] font-semibold">
                                    البيع: {item.sell_price} {settings.currency}
                                  </span>
                                </>
                              )}
                            </p>
                          </div>

                          <div className="flex items-center gap-2">
                            <div className="flex items-center border border-[#E6E2D8] rounded-xl overflow-hidden bg-[#FAF9F6]">
                              <button
                                type="button"
                                onClick={() => handleAdjustQty(item.id, -1)}
                                className="min-h-[38px] min-w-[38px] font-bold text-base hover:bg-[#EFECE4] cursor-pointer"
                                aria-label="إنقاص الكمية"
                              >
                                -
                              </button>
                              <span className="px-3 font-mono-nums font-bold text-sm min-w-[40px] text-center">
                                {item.quantity}
                              </span>
                              <button
                                type="button"
                                onClick={() => handleAdjustQty(item.id, 1)}
                                className="min-h-[38px] min-w-[38px] font-bold text-base hover:bg-[#EFECE4] cursor-pointer"
                                aria-label="زيادة الكمية"
                              >
                                +
                              </button>
                            </div>

                            {item.category === 'retail' && item.sell_price > 0 && (
                              <button
                                type="button"
                                disabled={item.quantity < 1}
                                onClick={() => handleSellUnit(item.id)}
                                className="min-h-[38px] px-3 bg-emerald-700 hover:bg-emerald-800 disabled:bg-stone-300 text-white text-xs font-semibold rounded-xl cursor-pointer"
                              >
                                بيع (1)
                              </button>
                            )}

                            <button
                              type="button"
                              onClick={() => handleDeleteInventory(item.id)}
                              className="min-h-[38px] min-w-[38px] flex items-center justify-center rounded-xl text-red-700 hover:bg-red-50 cursor-pointer"
                              aria-label="حذف"
                            >
                              <Trash2 className="w-4 h-4" />
                            </button>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            </div>
          )}
        </>
      )}
    </div>
  );
}
