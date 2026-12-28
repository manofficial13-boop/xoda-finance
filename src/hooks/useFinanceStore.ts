import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  compareTransactionsDesc,
  fetchTransactions,
  remoteAddTransaction,
  remoteDeleteTransaction,
  remoteSetBalance,
  sendTestWeeklyReport,
} from '../lib/api';
import { createTransactionId, formatIDR } from '../lib/format';
import {
  hasRemoteConfig,
  loadCachedBalance,
  loadCachedTransactions,
  loadLastSyncedAt,
  loadPendingOps,
  loadSettings,
  saveCachedBalance,
  saveCachedTransactions,
  saveLastSyncedAt,
  savePendingOps,
  saveSettings,
} from '../lib/storage';
import type {
  AppSettings,
  BalanceSummary,
  NewTransactionInput,
  PendingOp,
  SyncStatus,
  Transaction,
} from '../types';

export interface FinanceStore {
  transactions: Transaction[];
  balance: BalanceSummary;
  settings: AppSettings;
  isConfigured: boolean;
  syncStatus: SyncStatus;
  syncError: string | null;
  pendingCount: number;
  lastSyncedAt: string | null;
  addTransaction: (input: NewTransactionInput) => Transaction;
  deleteTransaction: (id: string) => void;
  setBalance: (targetAmount: number) => Promise<{ ok: boolean; message: string }>;
  syncNow: (overrideSettings?: AppSettings) => Promise<boolean>;
  updateSettings: (next: AppSettings) => Promise<boolean>;
  triggerTestReport: () => Promise<{ ok: boolean; message: string }>;
}

function computeBalance(
  transactions: Transaction[],
  initialBalance: number
): BalanceSummary {
  let totalIncomeAllTime = 0;
  let totalExpenseAllTime = 0;
  for (const tx of transactions) {
    const amt = Number(tx.amount) || 0;
    if (tx.type === 'income') {
      totalIncomeAllTime += amt;
    } else {
      totalExpenseAllTime += amt;
    }
  }
  const init = Math.round(Number.isFinite(initialBalance) ? initialBalance : 0);
  const inc = Math.round(totalIncomeAllTime);
  const exp = Math.round(totalExpenseAllTime);
  return {
    initialBalance: init,
    totalIncomeAllTime: inc,
    totalExpenseAllTime: exp,
    currentBalance: init + inc - exp,
  };
}

export function useFinanceStore(): FinanceStore {
  const [settings, setSettings] = useState<AppSettings>(() => loadSettings());
  const [transactions, setTransactions] = useState<Transaction[]>(() =>
    loadCachedTransactions().sort(compareTransactionsDesc)
  );
  const [initialBalance, setInitialBalance] = useState<number>(
    () => loadCachedBalance()?.initialBalance ?? 0
  );
  const [pendingOps, setPendingOps] = useState<PendingOp[]>(() => loadPendingOps());
  const [lastSyncedAt, setLastSyncedAt] = useState<string | null>(() => loadLastSyncedAt());
  const [syncStatus, setSyncStatus] = useState<SyncStatus>(() =>
    hasRemoteConfig(loadSettings()) ? 'idle' : 'unconfigured'
  );
  const [syncError, setSyncError] = useState<string | null>(null);

  const settingsRef = useRef(settings);
  settingsRef.current = settings;

  const pendingOpsRef = useRef(pendingOps);
  pendingOpsRef.current = pendingOps;

  const initialBalanceRef = useRef(initialBalance);
  initialBalanceRef.current = initialBalance;

  const syncInFlightRef = useRef(false);

  const balance = useMemo(
    () => computeBalance(transactions, initialBalance),
    [transactions, initialBalance]
  );

  const applyInitialBalance = useCallback(
    (nextInitial: number, basisTransactions?: Transaction[], serverBalance?: BalanceSummary) => {
      const safeInitial = Math.round(Number.isFinite(nextInitial) ? nextInitial : 0);
      initialBalanceRef.current = safeInitial;
      setInitialBalance(safeInitial);
      if (serverBalance) {
        saveCachedBalance(serverBalance);
      } else if (basisTransactions) {
        saveCachedBalance(computeBalance(basisTransactions, safeInitial));
      }
    },
    []
  );

  const persistPending = useCallback((next: PendingOp[]) => {
    pendingOpsRef.current = next;
    setPendingOps(next);
    savePendingOps(next);
  }, []);

  const persistTransactions = useCallback((updater: (prev: Transaction[]) => Transaction[]) => {
    setTransactions((prev) => {
      const next = updater(prev).sort(compareTransactionsDesc);
      saveCachedTransactions(next);
      saveCachedBalance(computeBalance(next, initialBalanceRef.current));
      return next;
    });
  }, []);

  const syncNow = useCallback(
    async (overrideSettings?: AppSettings): Promise<boolean> => {
      const activeSettings = overrideSettings ?? settingsRef.current;
      if (!hasRemoteConfig(activeSettings)) {
        setSyncStatus('unconfigured');
        setSyncError(null);
        return false;
      }

      if (syncInFlightRef.current) return false;
      syncInFlightRef.current = true;
      setSyncStatus('syncing');
      setSyncError(null);

      try {
        // 1. Flush queued offline mutations first
        const queue = [...pendingOpsRef.current];
        const remaining: PendingOp[] = [];
        let flushFailed = false;

        for (let i = 0; i < queue.length; i++) {
          const op = queue[i];
          if (flushFailed) {
            remaining.push(op);
            continue;
          }
          try {
            if (op.kind === 'add') {
              await remoteAddTransaction(activeSettings, op.tx);
            } else {
              await remoteDeleteTransaction(activeSettings, op.id);
            }
          } catch (err) {
            flushFailed = true;
            remaining.push(op);
            setSyncError(err instanceof Error ? err.message : 'Gagal sinkronisasi.');
          }
        }

        persistPending(remaining);

        if (flushFailed) {
          setSyncStatus('offline');
          return false;
        }

        // 2. Pull fresh list & balance from Google Sheets (includes Telegram entries)
        const { transactions: remoteList, balance: remoteBalance } =
          await fetchTransactions(activeSettings);

        // Preserve any ops queued while the fetch was in flight
        const inFlightOps = pendingOpsRef.current;
        const mergedMap = new Map<string, Transaction>();
        for (const tx of remoteList) {
          mergedMap.set(tx.id, tx);
        }
        for (const op of inFlightOps) {
          if (op.kind === 'add') {
            mergedMap.set(op.tx.id, op.tx);
          } else {
            mergedMap.delete(op.id);
          }
        }

        const merged = Array.from(mergedMap.values()).sort(compareTransactionsDesc);
        setTransactions(merged);
        saveCachedTransactions(merged);

        if (remoteBalance) {
          applyInitialBalance(
            remoteBalance.initialBalance,
            merged,
            inFlightOps.length === 0 ? remoteBalance : undefined
          );
        } else {
          saveCachedBalance(computeBalance(merged, initialBalanceRef.current));
        }

        const nowIso = new Date().toISOString();
        setLastSyncedAt(nowIso);
        saveLastSyncedAt(nowIso);
        setSyncStatus('synced');
        setSyncError(null);
        return true;
      } catch (err) {
        setSyncStatus('offline');
        setSyncError(
          err instanceof Error
            ? err.name === 'AbortError'
              ? 'Koneksi timeout. Coba lagi.'
              : err.message
            : 'Tidak dapat terhubung ke server.'
        );
        return false;
      } finally {
        syncInFlightRef.current = false;
      }
    },
    [applyInitialBalance, persistPending]
  );

  // Initial sync on mount if configured
  useEffect(() => {
    if (hasRemoteConfig(settingsRef.current)) {
      void syncNow();
    }
  }, [syncNow]);

  // Auto-retry sync when device comes back online
  useEffect(() => {
    const handleOnline = () => {
      if (hasRemoteConfig(settingsRef.current)) {
        void syncNow();
      }
    };
    window.addEventListener('online', handleOnline);
    return () => window.removeEventListener('online', handleOnline);
  }, [syncNow]);

  const addTransaction = useCallback(
    (input: NewTransactionInput): Transaction => {
      const tx: Transaction = {
        id: createTransactionId(),
        date: input.date,
        type: input.type,
        amount: Math.round(input.amount),
        category: input.category,
        wallet: input.wallet,
        note: input.note.trim(),
        source: 'web',
        created_at: new Date().toISOString(),
      };

      // Optimistic local update
      persistTransactions((prev) => [tx, ...prev]);

      const activeSettings = settingsRef.current;
      if (!hasRemoteConfig(activeSettings)) {
        setSyncStatus('unconfigured');
        return tx;
      }

      const op: PendingOp = { kind: 'add', tx, queuedAt: tx.created_at };
      persistPending([...pendingOpsRef.current, op]);
      setSyncStatus('syncing');
      setSyncError(null);

      void (async () => {
        try {
          const res = await remoteAddTransaction(activeSettings, tx);
          const nextOps = pendingOpsRef.current.filter(
            (item) => !(item.kind === 'add' && item.tx.id === tx.id)
          );
          persistPending(nextOps);
          if (res.balance) {
            applyInitialBalance(
              res.balance.initialBalance,
              undefined,
              nextOps.length === 0 ? res.balance : undefined
            );
          }
          const nowIso = new Date().toISOString();
          setLastSyncedAt(nowIso);
          saveLastSyncedAt(nowIso);
          setSyncStatus(nextOps.length === 0 ? 'synced' : 'offline');
        } catch (err) {
          setSyncStatus('offline');
          setSyncError(
            err instanceof Error ? err.message : 'Tersimpan lokal — gagal sync.'
          );
        }
      })();

      return tx;
    },
    [applyInitialBalance, persistPending, persistTransactions]
  );

  const deleteTransaction = useCallback(
    (id: string) => {
      // Optimistic local removal
      persistTransactions((prev) => prev.filter((tx) => tx.id !== id));

      const activeSettings = settingsRef.current;
      if (!hasRemoteConfig(activeSettings)) {
        setSyncStatus('unconfigured');
        return;
      }

      // If this tx was never pushed to remote yet, simply cancel its pending add
      const hadUnsentAdd = pendingOpsRef.current.some(
        (item) => item.kind === 'add' && item.tx.id === id
      );
      if (hadUnsentAdd) {
        const cleaned = pendingOpsRef.current.filter(
          (item) => !(item.kind === 'add' && item.tx.id === id)
        );
        persistPending(cleaned);
        setSyncStatus(cleaned.length === 0 ? 'synced' : 'offline');
        return;
      }

      const op: PendingOp = { kind: 'delete', id, queuedAt: new Date().toISOString() };
      persistPending([...pendingOpsRef.current, op]);
      setSyncStatus('syncing');
      setSyncError(null);

      void (async () => {
        try {
          const res = await remoteDeleteTransaction(activeSettings, id);
          const nextOps = pendingOpsRef.current.filter(
            (item) => !(item.kind === 'delete' && item.id === id)
          );
          persistPending(nextOps);
          if (res.balance) {
            applyInitialBalance(
              res.balance.initialBalance,
              undefined,
              nextOps.length === 0 ? res.balance : undefined
            );
          }
          const nowIso = new Date().toISOString();
          setLastSyncedAt(nowIso);
          saveLastSyncedAt(nowIso);
          setSyncStatus(nextOps.length === 0 ? 'synced' : 'offline');
        } catch (err) {
          setSyncStatus('offline');
          setSyncError(
            err instanceof Error ? err.message : 'Terhapus lokal — gagal sync.'
          );
        }
      })();
    },
    [applyInitialBalance, persistPending, persistTransactions]
  );

  const setBalance = useCallback(
    async (targetAmount: number): Promise<{ ok: boolean; message: string }> => {
      const safeTarget = Math.round(Number(targetAmount));
      if (!Number.isFinite(safeTarget) || safeTarget < 0) {
        return { ok: false, message: 'Nominal saldo harus angka >= 0.' };
      }

      const activeSettings = settingsRef.current;
      if (!hasRemoteConfig(activeSettings)) {
        return {
          ok: false,
          message: 'Hubungkan GAS Web App URL dan API Secret terlebih dahulu.',
        };
      }

      try {
        const result = await remoteSetBalance(activeSettings, safeTarget);
        applyInitialBalance(result.balance.initialBalance, undefined, result.balance);
        const nowIso = new Date().toISOString();
        setLastSyncedAt(nowIso);
        saveLastSyncedAt(nowIso);
        setSyncStatus('synced');
        return {
          ok: true,
          message: `Total Saldo diatur ke ${formatIDR(result.balance.currentBalance)} (offset: ${formatIDR(result.balance.initialBalance)}).`,
        };
      } catch (err) {
        return {
          ok: false,
          message: err instanceof Error ? err.message : 'Gagal mengatur saldo.',
        };
      }
    },
    [applyInitialBalance]
  );

  const updateSettings = useCallback(
    async (next: AppSettings): Promise<boolean> => {
      const cleaned: AppSettings = {
        gasWebappUrl: next.gasWebappUrl.trim(),
        apiSecret: next.apiSecret.trim(),
      };
      setSettings(cleaned);
      settingsRef.current = cleaned;
      saveSettings(cleaned);

      if (!hasRemoteConfig(cleaned)) {
        setSyncStatus('unconfigured');
        setSyncError(null);
        return true;
      }

      return syncNow(cleaned);
    },
    [syncNow]
  );

  const triggerTestReport = useCallback(async () => {
    const activeSettings = settingsRef.current;
    if (!hasRemoteConfig(activeSettings)) {
      return {
        ok: false,
        message: 'Isi GAS Web App URL dan API Secret terlebih dahulu.',
      };
    }
    try {
      const message = await sendTestWeeklyReport(activeSettings);
      return { ok: true, message };
    } catch (err) {
      return {
        ok: false,
        message: err instanceof Error ? err.message : 'Gagal mengirim test report.',
      };
    }
  }, []);

  return {
    transactions,
    balance,
    settings,
    isConfigured: hasRemoteConfig(settings),
    syncStatus,
    syncError,
    pendingCount: pendingOps.length,
    lastSyncedAt,
    addTransaction,
    deleteTransaction,
    setBalance,
    syncNow,
    updateSettings,
    triggerTestReport,
  };
}
