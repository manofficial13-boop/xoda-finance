import type { AppSettings, BalanceSummary, Transaction } from '../types';

interface ApiBaseResponse {
  ok: boolean;
  error?: string;
  message?: string;
}

interface ListResponse extends ApiBaseResponse {
  transactions?: Transaction[];
  balance?: BalanceSummary;
}

interface AddResponse extends ApiBaseResponse {
  transaction?: Transaction;
  balance?: BalanceSummary;
}

interface DeleteResponse extends ApiBaseResponse {
  deletedId?: string;
  balance?: BalanceSummary;
}

interface SetBalanceResponse extends ApiBaseResponse {
  balance?: BalanceSummary;
  previousBalance?: number;
}

interface ReportResponse extends ApiBaseResponse {
  sentTo?: string;
}

function normalizeBalance(raw: unknown): BalanceSummary | null {
  if (!raw || typeof raw !== 'object') return null;
  const b = raw as Record<string, unknown>;
  const initialBalance = Number(b.initialBalance);
  const totalIncomeAllTime = Number(b.totalIncomeAllTime);
  const totalExpenseAllTime = Number(b.totalExpenseAllTime);
  const currentBalance = Number(b.currentBalance);
  if (
    !Number.isFinite(initialBalance) ||
    !Number.isFinite(totalIncomeAllTime) ||
    !Number.isFinite(totalExpenseAllTime) ||
    !Number.isFinite(currentBalance)
  ) {
    return null;
  }
  return {
    initialBalance: Math.round(initialBalance),
    totalIncomeAllTime: Math.round(totalIncomeAllTime),
    totalExpenseAllTime: Math.round(totalExpenseAllTime),
    currentBalance: Math.round(currentBalance),
  };
}

/**
 * Sends a text/plain JSON POST request to Google Apps Script Web App.
 * Using Content-Type: text/plain avoids CORS preflight OPTIONS requests
 * which Google Apps Script does not answer natively.
 */
async function postGas<T extends ApiBaseResponse>(
  settings: AppSettings,
  payload: Record<string, unknown>,
  timeoutMs = 15_000
): Promise<T> {
  const controller = new AbortController();
  const timer = window.setTimeout(() => controller.abort(), timeoutMs);

  try {
    const response = await fetch(settings.gasWebappUrl, {
      method: 'POST',
      headers: {
        'Content-Type': 'text/plain;charset=utf-8',
      },
      body: JSON.stringify({
        secret: settings.apiSecret,
        ...payload,
      }),
      redirect: 'follow',
      signal: controller.signal,
    });

    if (!response.ok) {
      throw new Error(`HTTP ${response.status}`);
    }

    const rawText = await response.text();
    let parsed: T;
    try {
      parsed = JSON.parse(rawText) as T;
    } catch {
      throw new Error('Respons server bukan JSON valid. Cek URL Web App.');
    }

    if (!parsed.ok) {
      throw new Error(parsed.error || 'Permintaan ditolak oleh server.');
    }

    return parsed;
  } finally {
    window.clearTimeout(timer);
  }
}

export async function fetchTransactions(
  settings: AppSettings
): Promise<{ transactions: Transaction[]; balance: BalanceSummary | null }> {
  const data = await postGas<ListResponse>(settings, { action: 'list' });
  const list = Array.isArray(data.transactions) ? data.transactions : [];
  const transactions = list
    .map((tx) => ({
      ...tx,
      amount: Math.round(Number(tx.amount) || 0),
      note: typeof tx.note === 'string' ? tx.note : '',
      source: tx.source === 'telegram' ? ('telegram' as const) : ('web' as const),
    }))
    .sort(compareTransactionsDesc);
  return {
    transactions,
    balance: normalizeBalance(data.balance),
  };
}

export async function remoteAddTransaction(
  settings: AppSettings,
  tx: Transaction
): Promise<{ transaction: Transaction; balance: BalanceSummary | null }> {
  const data = await postGas<AddResponse>(settings, {
    action: 'add',
    transaction: tx,
  });
  return {
    transaction: data.transaction ?? tx,
    balance: normalizeBalance(data.balance),
  };
}

export async function remoteDeleteTransaction(
  settings: AppSettings,
  id: string
): Promise<{ balance: BalanceSummary | null }> {
  const data = await postGas<DeleteResponse>(settings, {
    action: 'delete',
    id,
  });
  return { balance: normalizeBalance(data.balance) };
}

export async function remoteSetBalance(
  settings: AppSettings,
  amount: number
): Promise<{ balance: BalanceSummary; previousBalance?: number }> {
  const data = await postGas<SetBalanceResponse>(settings, {
    action: 'set_balance',
    amount: Math.round(amount),
  });
  const balance = normalizeBalance(data.balance);
  if (!balance) {
    throw new Error('Server tidak mengembalikan ringkasan saldo.');
  }
  return {
    balance,
    previousBalance:
      typeof data.previousBalance === 'number' && Number.isFinite(data.previousBalance)
        ? Math.round(data.previousBalance)
        : undefined,
  };
}

export async function sendTestWeeklyReport(settings: AppSettings): Promise<string> {
  const data = await postGas<ReportResponse>(
    settings,
    { action: 'send_test_report' },
    25_000
  );
  return data.message || 'Weekly report terkirim ke Gmail.';
}

export function compareTransactionsDesc(a: Transaction, b: Transaction): number {
  if (a.date !== b.date) return b.date.localeCompare(a.date);
  return (b.created_at || '').localeCompare(a.created_at || '');
}
