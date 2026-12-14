export interface Expense {
  id: string;
  category: CategoryId;
  amount: number;
  currency?: string;
  day: number;
  month: number;
  year: number;
  remark?: string;
  isRecurring?: boolean;
  recurringId?: string;
  createdAt: number;
  updatedAt: number;
  deletedAt: number | null;
  deviceId: string;
}

export type ExpenseInput = Omit<Expense, "id" | "createdAt" | "updatedAt" | "deletedAt" | "deviceId">;

export interface NotificationPrefs {
  enabled: boolean;
  eveningReminder: boolean;
  eveningReminderTime: string; // "HH:MM" in user's local time
  timezone?: string; // IANA timezone, e.g. "Asia/Kolkata"
  weeklyDigest: boolean;
  budgetAlerts: boolean;
  smartNudges?: boolean; // the 9 am "what a day can hold" figure
  billReminders?: boolean; // "due tomorrow" for recurring payments; on unless false
  wishAlerts?: boolean; // "<a wish> fits today", once a month per wish; on unless false
  hideAmounts?: boolean; // keep figures out of notifications (Lock Screen privacy)
}

export interface UserSettings {
  salary: number;
  currency: string;
  categories: CategoryId[];
  customCategories: CategoryMeta[];
  hiddenDefaults: CategoryId[];
  categoryBudgets: Record<CategoryId, number>;
  recurringExpenses: RecurringExpense[];
  rolloverEnabled?: boolean;
  rolloverHistory?: Record<string, number>; // key: "YYYY-MM", value: unspent amount
  monthlyBudgets?: Record<string, number>; // key: "YYYY-MM", value: budget override for that month
  businessMode?: boolean;
  multiCurrencyEnabled?: boolean;
  dismissedRecurringSuggestions?: string[];
  notificationPrefs?: NotificationPrefs;
  /** Things the person would like to buy, each answered against the month. */
  wishlist?: WishItem[];
  /**
   * Categories the person counts as "had to" (rent, groceries, bills).
   * Undefined means the defaults in lib/essentials; an empty list means
   * the person has moved every one of them to "chose to".
   */
  essentialCategories?: CategoryId[] | null;
  createdAt: number;
  updatedAt: number;
}

export type CategoryId = string;

/** One thing on the wishlist. Synced inside the workspace settings. */
export interface WishItem {
  id: string;
  name: string;
  amount: number;
  /** Epoch ms. */
  addedAt: number;
  /** Where it is logged when bought; Shopping when absent. */
  category?: CategoryId;
  /** Saving up for it: a monthly amount put by until it is paid for. */
  plan?: WishPlan;
}

/**
 * Putting money by for a wish. Each month's share is a repeating payment
 * (the recurring entry named here), so it is logged on its day, counted in
 * the daily figure and shown on the calendar like any other — what has
 * been put by is simply the sum of those entries.
 */
export interface WishPlan {
  recurringId: string;
  /** What goes by each month. */
  perMonth: number;
  /** How many months it was planned over. */
  months: number;
  /** Epoch ms. */
  startedAt: number;
}

export interface CategoryMeta {
  id: CategoryId;
  label: string;
  color: string;
  bgColor: string;
  icon: string;
}

export type RecurringFrequency = "monthly" | "weekly" | "bi-weekly" | "quarterly" | "annual";

export interface RecurringExpense {
  id: string;
  category: CategoryId;
  amount: number;
  day: number;
  remark: string;
  frequency: RecurringFrequency;
  active: boolean;
  createdAt: number;
}

export interface DailyTotal {
  day: number;
  total: number;
}

export interface StackedDailyTotal {
  day: number;
  total: number;
  [category: string]: number;
}

export interface CategoryTotal {
  category: CategoryId;
  total: number;
}

export interface Forecast {
  projectedTotal: number;    // EOM projected spend
  projectedRemaining: number; // salary - projectedTotal
  confidence: "low" | "medium" | "high"; // based on elapsed days
  method: "linear" | "weighted";
  historicalMonths: number;  // how many past months used (0 = linear only)
}

export interface AnomalyResult {
  expense: Expense;
  zScore: number;            // how many MADs from median
  categoryMedian: number;
  categoryMad: number;
}

export type SyncStatus = "synced" | "syncing" | "offline" | "error";

// ── Business Owner Mode ──

export type LedgerStatus = "active" | "completed" | "cancelled";
export type PaymentMethod = "bank_transfer" | "cash" | "upi" | "cheque" | "other";

export interface Ledger {
  id: string;
  name: string;
  expectedAmount: number;
  currency: string;
  status: LedgerStatus;
  dueDate?: string; // ISO date
  tags: string[];
  notes: string;
  createdAt: number;
  updatedAt: number;
  deletedAt: number | null;
  deviceId: string;
}

export type LedgerInput = Omit<Ledger, "id" | "createdAt" | "updatedAt" | "deletedAt" | "deviceId">;

export interface Payment {
  id: string;
  ledgerId: string;
  amount: number;
  date: string; // ISO date
  method?: PaymentMethod;
  reference?: string;
  notes?: string;
  createdAt: number;
  updatedAt: number;
  deletedAt: number | null;
  deviceId: string;
}

export type PaymentInput = Omit<Payment, "id" | "createdAt" | "updatedAt" | "deletedAt" | "deviceId">;
