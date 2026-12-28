export type TransactionType = 'expense' | 'income';

export type ExpenseCategory =
  | 'Makan'
  | 'Minum'
  | 'Transport'
  | 'Operasional'
  | 'Tagihan'
  | 'Belanja'
  | 'Lainnya';

export type IncomeCategory = 'Utama' | 'Side Hustle' | 'Lainnya';

export type Category = ExpenseCategory | IncomeCategory;

export type Wallet = 'Cash' | 'Bank' | 'E-Wallet / QRIS';

export type TransactionSource = 'web' | 'telegram';

export interface Transaction {
  id: string;
  date: string; // YYYY-MM-DD (Asia/Jakarta)
  type: TransactionType;
  amount: number;
  category: Category;
  wallet: Wallet;
  note: string;
  source: TransactionSource;
  created_at: string; // ISO string
}

export interface NewTransactionInput {
  date: string;
  type: TransactionType;
  amount: number;
  category: Category;
  wallet: Wallet;
  note: string;
}

export interface AppSettings {
  gasWebappUrl: string;
  apiSecret: string;
}

export interface BalanceSummary {
  initialBalance: number;
  totalIncomeAllTime: number;
  totalExpenseAllTime: number;
  currentBalance: number;
}

export type SyncStatus = 'idle' | 'synced' | 'syncing' | 'offline' | 'unconfigured';

export type PendingOp =
  | { kind: 'add'; tx: Transaction; queuedAt: string }
  | { kind: 'delete'; id: string; queuedAt: string };

export type DashboardPeriod = 'week' | 'month';

export type ActiveTab = 'home' | 'history';

export const EXPENSE_CATEGORIES: readonly ExpenseCategory[] = [
  'Makan',
  'Minum',
  'Transport',
  'Operasional',
  'Tagihan',
  'Belanja',
  'Lainnya',
] as const;

export const INCOME_CATEGORIES: readonly IncomeCategory[] = [
  'Utama',
  'Side Hustle',
  'Lainnya',
] as const;

export const WALLETS: readonly Wallet[] = [
  'E-Wallet / QRIS',
  'Bank',
  'Cash',
] as const;

export const QUICK_PRESETS: readonly { label: string; value: number }[] = [
  { label: '+10k', value: 10_000 },
  { label: '+25k', value: 25_000 },
  { label: '+50k', value: 50_000 },
  { label: '+100k', value: 100_000 },
] as const;
