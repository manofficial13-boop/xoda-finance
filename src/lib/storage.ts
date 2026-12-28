import type { AppSettings, BalanceSummary, PendingOp, Transaction } from '../types';

const KEYS = {
  GAS_WEBAPP_URL: 'GAS_WEBAPP_URL',
  API_SECRET: 'API_SECRET',
  TX_CACHE: 'abuse_mode_tx_cache_v1',
  BALANCE_CACHE: 'abuse_mode_balance_cache_v1',
  PENDING_OPS: 'abuse_mode_pending_ops_v1',
  LAST_SYNCED_AT: 'abuse_mode_last_synced_at_v1',
} as const;

export function loadSettings(): AppSettings {
  try {
    return {
      gasWebappUrl: (localStorage.getItem(KEYS.GAS_WEBAPP_URL) ?? '').trim(),
      apiSecret: (localStorage.getItem(KEYS.API_SECRET) ?? '').trim(),
    };
  } catch {
    return { gasWebappUrl: '', apiSecret: '' };
  }
}

export function saveSettings(settings: AppSettings): void {
  try {
    localStorage.setItem(KEYS.GAS_WEBAPP_URL, settings.gasWebappUrl.trim());
    localStorage.setItem(KEYS.API_SECRET, settings.apiSecret.trim());
  } catch {
    // Ignore quota/private-mode errors
  }
}

export function hasRemoteConfig(settings: AppSettings): boolean {
  return settings.gasWebappUrl.startsWith('https://') && settings.apiSecret.length > 0;
}

export function loadCachedTransactions(): Transaction[] {
  try {
    const raw = localStorage.getItem(KEYS.TX_CACHE);
    if (!raw) return [];
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(isValidTransaction);
  } catch {
    return [];
  }
}

export function saveCachedTransactions(transactions: Transaction[]): void {
  try {
    localStorage.setItem(KEYS.TX_CACHE, JSON.stringify(transactions));
  } catch {
    // Ignore storage quota errors
  }
}

export function loadCachedBalance(): BalanceSummary | null {
  try {
    const raw = localStorage.getItem(KEYS.BALANCE_CACHE);
    if (!raw) return null;
    const parsed: unknown = JSON.parse(raw);
    return isValidBalanceSummary(parsed) ? parsed : null;
  } catch {
    return null;
  }
}

export function saveCachedBalance(balance: BalanceSummary): void {
  try {
    localStorage.setItem(KEYS.BALANCE_CACHE, JSON.stringify(balance));
  } catch {
    // Ignore storage quota errors
  }
}

export function loadPendingOps(): PendingOp[] {
  try {
    const raw = localStorage.getItem(KEYS.PENDING_OPS);
    if (!raw) return [];
    const parsed: unknown = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as PendingOp[]) : [];
  } catch {
    return [];
  }
}

export function savePendingOps(ops: PendingOp[]): void {
  try {
    localStorage.setItem(KEYS.PENDING_OPS, JSON.stringify(ops));
  } catch {
    // Ignore storage quota errors
  }
}

export function loadLastSyncedAt(): string | null {
  try {
    return localStorage.getItem(KEYS.LAST_SYNCED_AT);
  } catch {
    return null;
  }
}

export function saveLastSyncedAt(iso: string): void {
  try {
    localStorage.setItem(KEYS.LAST_SYNCED_AT, iso);
  } catch {
    // Ignore
  }
}

function isValidTransaction(item: unknown): item is Transaction {
  if (!item || typeof item !== 'object') return false;
  const tx = item as Record<string, unknown>;
  return (
    typeof tx.id === 'string' &&
    typeof tx.date === 'string' &&
    (tx.type === 'expense' || tx.type === 'income') &&
    typeof tx.amount === 'number' &&
    Number.isFinite(tx.amount) &&
    typeof tx.category === 'string' &&
    typeof tx.wallet === 'string'
  );
}

function isValidBalanceSummary(item: unknown): item is BalanceSummary {
  if (!item || typeof item !== 'object') return false;
  const b = item as Record<string, unknown>;
  return (
    typeof b.initialBalance === 'number' &&
    Number.isFinite(b.initialBalance) &&
    typeof b.totalIncomeAllTime === 'number' &&
    Number.isFinite(b.totalIncomeAllTime) &&
    typeof b.totalExpenseAllTime === 'number' &&
    Number.isFinite(b.totalExpenseAllTime) &&
    typeof b.currentBalance === 'number' &&
    Number.isFinite(b.currentBalance)
  );
}
