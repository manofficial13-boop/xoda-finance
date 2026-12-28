import { useMemo } from 'react';
import {
  formatIDR,
  formatIDRCompact,
  formatShortDate,
  getPeriodBounds,
  getTodayJakarta,
} from '../lib/format';
import {
  WALLETS,
  type BalanceSummary,
  type DashboardPeriod,
  type Transaction,
  type Wallet,
} from '../types';

interface DashboardViewProps {
  transactions: Transaction[];
  balance: BalanceSummary;
  period: DashboardPeriod;
  onChangePeriod: (period: DashboardPeriod) => void;
  onOpenQuickAdd: () => void;
  onGoToHistory: () => void;
  isConfigured: boolean;
  onOpenSettings: () => void;
}

export function DashboardView({
  transactions,
  balance,
  period,
  onChangePeriod,
  onOpenQuickAdd,
  onGoToHistory,
  isConfigured,
  onOpenSettings,
}: DashboardViewProps) {
  const today = getTodayJakarta();
  const bounds = useMemo(() => getPeriodBounds(period, today), [period, today]);

  const stats = useMemo(() => {
    let income = 0;
    let expense = 0;
    let count = 0;

    const categoryMap = new Map<string, number>();
    const walletMap = new Map<Wallet, { expense: number; income: number; count: number }>();
    for (const w of WALLETS) {
      walletMap.set(w, { expense: 0, income: 0, count: 0 });
    }

    for (const tx of transactions) {
      if (tx.date < bounds.startDate || tx.date > bounds.endDate) continue;
      count += 1;

      const wEntry = walletMap.get(tx.wallet) ?? { expense: 0, income: 0, count: 0 };
      wEntry.count += 1;

      if (tx.type === 'income') {
        income += tx.amount;
        wEntry.income += tx.amount;
      } else {
        expense += tx.amount;
        wEntry.expense += tx.amount;
        categoryMap.set(tx.category, (categoryMap.get(tx.category) ?? 0) + tx.amount);
      }
      walletMap.set(tx.wallet, wEntry);
    }

    const categories = Array.from(categoryMap.entries())
      .map(([name, total]) => ({
        name,
        total,
        percent: expense > 0 ? (total / expense) * 100 : 0,
      }))
      .sort((a, b) => b.total - a.total);

    const wallets = WALLETS.map((wallet) => {
      const entry = walletMap.get(wallet) ?? { expense: 0, income: 0, count: 0 };
      return {
        wallet,
        expense: entry.expense,
        income: entry.income,
        net: entry.income - entry.expense,
        count: entry.count,
      };
    });

    const net = income - expense;
    const dailyAvgExpense = Math.round(expense / bounds.elapsedDays);

    return { income, expense, net, dailyAvgExpense, count, categories, wallets };
  }, [transactions, bounds]);

  const recentTransactions = useMemo(() => transactions.slice(0, 4), [transactions]);

  return (
    <div className="space-y-4">
      {/* Unconfigured subtle banner */}
      {!isConfigured && (
        <div className="flex items-center justify-between gap-3 rounded-xl border border-[#1E1E22] bg-[#141418] px-3.5 py-3">
          <div className="min-w-0">
            <p className="text-xs font-medium text-[#F4F4F2]">
              Mode Lokal Aktif
            </p>
            <p className="text-xs text-[#8A8A8E]">
              Hubungkan Google Sheets untuk sync Telegram &amp; Gmail.
            </p>
          </div>
          <button
            type="button"
            onClick={onOpenSettings}
            className="shrink-0 rounded-lg border border-[#2C2C32] bg-[#0E0E10] px-3 py-2 text-xs font-medium text-[#F4F4F2] active:bg-[#19191E]"
          >
            Atur
          </button>
        </div>
      )}

      {/* Total Saldo (All-Time + Opening Offset) */}
      <section
        aria-label="Total saldo saat ini"
        className="flex items-end justify-between gap-3 rounded-2xl border border-[#1E1E22] bg-[#141418] px-4 py-3.5"
      >
        <div className="min-w-0">
          <p className="text-[11px] font-medium uppercase tracking-[0.12em] text-[#8A8A8E]">
            Total Saldo
          </p>
          <p
            className={`mt-1 truncate font-mono text-[26px] font-semibold leading-tight tracking-tight tabular-nums ${
              balance.currentBalance < 0 ? 'text-[#F87171]' : 'text-[#F4F4F2]'
            }`}
          >
            {formatIDR(balance.currentBalance)}
          </p>
        </div>
        {balance.initialBalance !== 0 && (
          <div className="shrink-0 text-right">
            <p className="text-[10px] uppercase tracking-[0.08em] text-[#8A8A8E]">
              Saldo Awal
            </p>
            <p className="mt-0.5 font-mono text-[11px] tabular-nums text-[#8A8A8E]">
              {formatIDR(balance.initialBalance)}
            </p>
          </div>
        )}
      </section>

      {/* Segmented Period Switch */}
      <div className="space-y-2">
        <div
          role="tablist"
          aria-label="Periode ringkasan"
          className="grid grid-cols-2 rounded-xl border border-[#1E1E22] bg-[#141418] p-1"
        >
          <button
            type="button"
            role="tab"
            aria-selected={period === 'week'}
            onClick={() => onChangePeriod('week')}
            className={`min-h-[40px] rounded-lg text-sm font-medium transition-colors ${
              period === 'week'
                ? 'bg-[#F4F4F2] text-[#0E0E10]'
                : 'text-[#8A8A8E] hover:text-[#F4F4F2]'
            }`}
          >
            Minggu Ini
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={period === 'month'}
            onClick={() => onChangePeriod('month')}
            className={`min-h-[40px] rounded-lg text-sm font-medium transition-colors ${
              period === 'month'
                ? 'bg-[#F4F4F2] text-[#0E0E10]'
                : 'text-[#8A8A8E] hover:text-[#F4F4F2]'
            }`}
          >
            Bulan Ini
          </button>
        </div>
        <div className="flex items-center justify-between px-0.5 text-[11px] font-mono tabular-nums text-[#8A8A8E]">
          <span>{bounds.label}</span>
          <span>{stats.count} transaksi</span>
        </div>
      </div>

      {/* Hero Net Cashflow Card */}
      <section
        aria-label="Ringkasan arus kas"
        className="rounded-2xl border border-[#1E1E22] bg-[#141418] p-4"
      >
        <p className="text-[11px] font-medium uppercase tracking-[0.12em] text-[#8A8A8E]">
          Net Cashflow
        </p>
        <p
          className={`mt-1.5 font-mono text-[28px] font-semibold leading-tight tracking-tight tabular-nums ${
            stats.net > 0
              ? 'text-[#34D399]'
              : stats.net < 0
                ? 'text-[#F87171]'
                : 'text-[#F4F4F2]'
          }`}
        >
          {formatIDR(stats.net, { signed: true })}
        </p>

        {/* Compact 2-col Income vs Expense */}
        <div className="mt-4 grid grid-cols-2 divide-x divide-[#1E1E22] border-t border-[#1E1E22] pt-3.5">
          <div className="pr-3">
            <p className="text-[11px] uppercase tracking-[0.08em] text-[#8A8A8E]">
              Masuk
            </p>
            <p className="mt-1 font-mono text-base font-semibold tabular-nums text-[#34D399]">
              {formatIDR(stats.income)}
            </p>
          </div>
          <div className="pl-3.5">
            <p className="text-[11px] uppercase tracking-[0.08em] text-[#8A8A8E]">
              Keluar
            </p>
            <p className="mt-1 font-mono text-base font-semibold tabular-nums text-[#F87171]">
              {formatIDR(stats.expense)}
            </p>
          </div>
        </div>

        {/* Daily Average Spend */}
        <div className="mt-3.5 flex items-center justify-between border-t border-[#1E1E22] pt-3 text-xs">
          <span className="text-[#8A8A8E]">
            Rata-rata keluar ({bounds.elapsedDays} hari)
          </span>
          <span className="font-mono font-medium tabular-nums text-[#F4F4F2]">
            {formatIDR(stats.dailyAvgExpense)}/hr
          </span>
        </div>
      </section>

      {/* Wallet Breakdown Pills */}
      <section aria-label="Ringkasan per wallet" className="space-y-2">
        <h2 className="px-0.5 text-[11px] font-medium uppercase tracking-[0.12em] text-[#8A8A8E]">
          Wallet Breakdown
        </h2>
        <div className="grid grid-cols-3 gap-2">
          {stats.wallets.map((item) => (
            <div
              key={item.wallet}
              className="rounded-xl border border-[#1E1E22] bg-[#141418] p-3"
            >
              <p className="truncate text-[11px] font-medium text-[#8A8A8E]">
                {item.wallet === 'E-Wallet / QRIS' ? 'QRIS / EW' : item.wallet}
              </p>
              <p
                className={`mt-1.5 truncate font-mono text-xs font-semibold tabular-nums ${
                  item.expense > 0 ? 'text-[#F4F4F2]' : 'text-[#8A8A8E]'
                }`}
                title={`Keluar: ${formatIDR(item.expense)} | Masuk: ${formatIDR(item.income)}`}
              >
                -{formatIDRCompact(item.expense)}
              </p>
              <p className="mt-0.5 truncate font-mono text-[10px] tabular-nums text-[#34D399]">
                +{formatIDRCompact(item.income)}
              </p>
            </div>
          ))}
        </div>
      </section>

      {/* Category Breakdown (Pure CSS Horizontal Bars) */}
      <section
        aria-label="Pengeluaran per kategori"
        className="rounded-2xl border border-[#1E1E22] bg-[#141418] p-4"
      >
        <div className="flex items-center justify-between">
          <h2 className="text-[11px] font-medium uppercase tracking-[0.12em] text-[#8A8A8E]">
            Pengeluaran per Kategori
          </h2>
          {stats.expense > 0 && (
            <span className="font-mono text-[11px] tabular-nums text-[#8A8A8E]">
              100%
            </span>
          )}
        </div>

        {stats.categories.length === 0 ? (
          <div className="py-7 text-center">
            <p className="text-sm text-[#8A8A8E]">
              Belum ada pengeluaran di periode ini.
            </p>
            <button
              type="button"
              onClick={onOpenQuickAdd}
              className="mt-3 rounded-lg border border-[#2C2C32] bg-[#0E0E10] px-3.5 py-2 text-xs font-medium text-[#F4F4F2] active:bg-[#19191E]"
            >
              + Catat Transaksi Pertama
            </button>
          </div>
        ) : (
          <ul className="mt-3.5 space-y-3">
            {stats.categories.map((cat) => {
              const barWidth = Math.max(2, Math.min(100, cat.percent));
              return (
                <li key={cat.name} className="space-y-1.5">
                  <div className="flex items-baseline justify-between gap-2 text-xs">
                    <span className="font-medium text-[#F4F4F2]">{cat.name}</span>
                    <div className="flex items-baseline gap-2 font-mono tabular-nums">
                      <span className="text-[#F4F4F2]">{formatIDR(cat.total)}</span>
                      <span className="w-10 text-right text-[11px] text-[#8A8A8E]">
                        {cat.percent.toFixed(0)}%
                      </span>
                    </div>
                  </div>
                  <div className="h-1.5 w-full overflow-hidden rounded-full bg-[#1E1E22]">
                    <div
                      className="h-full rounded-full bg-[#F87171]"
                      style={{ width: `${barWidth}%` }}
                    />
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </section>

      {/* Latest Activity Snapshot */}
      {recentTransactions.length > 0 && (
        <section
          aria-label="Aktivitas terakhir"
          className="rounded-2xl border border-[#1E1E22] bg-[#141418] p-4"
        >
          <div className="flex items-center justify-between">
            <h2 className="text-[11px] font-medium uppercase tracking-[0.12em] text-[#8A8A8E]">
              Terakhir Dicatat
            </h2>
            <button
              type="button"
              onClick={onGoToHistory}
              className="text-xs font-medium text-[#8A8A8E] hover:text-[#F4F4F2]"
            >
              Lihat semua
            </button>
          </div>
          <ul className="mt-3 divide-y divide-[#1E1E22]">
            {recentTransactions.map((tx) => (
              <li
                key={tx.id}
                className="flex items-center justify-between gap-3 py-2.5 first:pt-0 last:pb-0"
              >
                <div className="min-w-0">
                  <div className="flex items-center gap-1.5">
                    <span className="truncate text-sm font-medium text-[#F4F4F2]">
                      {tx.note || tx.category}
                    </span>
                    <span className="shrink-0 rounded border border-[#1E1E22] bg-[#0E0E10] px-1.5 py-0.5 font-mono text-[10px] uppercase text-[#8A8A8E]">
                      {tx.source === 'telegram' ? 'TG' : 'Web'}
                    </span>
                  </div>
                  <p className="mt-0.5 truncate text-[11px] text-[#8A8A8E]">
                    {tx.category} · {tx.wallet} ·{' '}
                    <span className="font-mono tabular-nums">
                      {formatShortDate(tx.date)}
                    </span>
                  </p>
                </div>
                <span
                  className={`shrink-0 font-mono text-sm font-medium tabular-nums ${
                    tx.type === 'income' ? 'text-[#34D399]' : 'text-[#F87171]'
                  }`}
                >
                  {tx.type === 'income' ? '+' : '-'}
                  {formatIDR(tx.amount)}
                </span>
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}
