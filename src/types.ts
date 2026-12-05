export type BookingStatus = 'pending' | 'confirmed' | 'turn_now' | 'completed' | 'cancelled';

export type TransactionType = 'income' | 'expense';

export type TransactionCategory =
  | 'haircut'
  | 'product_sale'
  | 'debt_payment'
  | 'supplies'
  | 'rent'
  | 'utilities'
  | 'other';

export type DebtStatus = 'unpaid' | 'partial' | 'paid';

export type InventoryCategory = 'retail' | 'supply';

export interface ShopSettings {
  id: number;
  shop_name: string;
  barber_name: string;
  shop_phone: string;
  country_code: string;
  currency: string;
  slot_duration_mins: number;
  address: string;
}

export interface ServiceItem {
  id: number;
  name: string;
  description: string;
  price: number;
  duration_mins: number;
  is_active: number;
  sort_order: number;
}

export interface WorkingHour {
  day_of_week: number;
  day_name_ar: string;
  is_open: number;
  open_time: string;
  close_time: string;
  break_start: string;
  break_end: string;
}

export interface HolidayItem {
  id: number;
  date: string;
  reason: string;
  created_at: string;
}

export interface CustomerProfile {
  id: number;
  name: string;
  phone: string;
  haircuts_count: number;
  notes: string;
  created_at: string;
  total_debt?: number;
  bookings_count?: number;
}

export interface BookingItem {
  id: number;
  customer_id: number;
  service_id: number;
  booking_date: string;
  booking_time: string;
  status: BookingStatus;
  price_snapshot: number;
  notes: string;
  created_at: string;
  updated_at: string;
  customer_name?: string;
  customer_phone?: string;
  service_name?: string;
  service_duration?: number;
}

export interface DebtItem {
  id: number;
  customer_id: number;
  booking_id: number | null;
  amount: number;
  paid_amount: number;
  description: string;
  status: DebtStatus;
  created_at: string;
  settled_at: string | null;
  customer_name?: string;
  customer_phone?: string;
}

export interface TransactionItem {
  id: number;
  type: TransactionType;
  category: TransactionCategory;
  amount: number;
  description: string;
  customer_id: number | null;
  booking_id: number | null;
  tx_date: string;
  created_at: string;
  customer_name?: string | null;
}

export interface InventoryItem {
  id: number;
  name: string;
  category: InventoryCategory;
  quantity: number;
  min_stock: number;
  cost_price: number;
  sell_price: number;
  updated_at: string;
}

export interface TimeSlot {
  time: string;
  available: boolean;
}

export interface SlotsResponse {
  date: string;
  isHoliday: boolean;
  holidayReason: string | null;
  isOpen: boolean;
  openTime: string | null;
  closeTime: string | null;
  slots: TimeSlot[];
}
