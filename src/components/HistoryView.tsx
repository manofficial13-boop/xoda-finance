import { useId, useMemo, useRef, useState } from 'react';
import { useNativeDialog } from '../hooks/useNativeDialog';
import {
  formatDateHeading,
  formatIDR,
  formatShortDate,
  getTodayJakarta,
} from '../lib/format';
import { WALLETS, type Transaction, type Wallet } from '../types';
import { CloseIcon, SearchIcon, TrashIcon } from './Icons';

interface HistoryViewProps {
  transactions: Transaction[];
  onDelete: (id: string) => void;
}

type TypeFilter = 'all' | 'expense' | 'income';
type WalletFilter = 'all' | Wallet;

export function HistoryView({ transactions, onDelete }: HistoryViewProps) {
  const [typeFilter, setTypeFilter] = useState<TypeFilter>('all');
  const [walletFilter, setWalletFilter] = useState<WalletFilter>('all');
  const [query, setQuery] = useState('');
  const [pendingDelete, setPendingDelete] = useState<Transaction | null>(null);

  const confirmDialogRef = useRef<HTMLDialogElement>(null);
  const searchInputId = useId();
  const confirmTitleId = useId();
  const today = getTodayJakarta();

  useNativeDialog(confirmDialogRef, {
    open: pendingDelete !== null,
    onClose: () => setPendingDelete(null),
    lightDismiss: true,
  });

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return transactions.filter((tx) => {
      if (typeFilter !== 'all' && tx.type !== typeFilter) return false;
      if (walletFilter !== 'all' && tx.wallet !== walletFilter) return false;
      if (q) {
        const haystack = `${tx.note} ${tx.category} ${tx.wallet} ${tx.date} ${tx.source}`.toLowerCase();
        if (!haystack.includes(q)) return false;
      }
      return true;
    });
  }, [transactions, typeFilter, walletFilter, query]);

  const grouped = useMemo(() => {
    const groups: { date: string; items: Transaction[]; dayNet: number }[] = [];
    const indexMap = new Map<string, number>();

    for (const tx of filtered) {
      const idx = indexMap.get(tx.date);
      const signed = tx.type === 'income' ? tx.amount : -tx.amount;
      if (idx === undefined) {
        indexMap.set(tx.date, groups.length);
        groups.push({ date: tx.date, items: [tx], dayNet: signed });
      } else {
        groups[idx].items.push(tx);
        groups[idx].dayNet += signed;
      }
    }
    return groups;
  }, [filtered]);

  const filteredTotals = useMemo(() => {
    let income = 0;
    let expense = 0;
    for (const tx of filtered) {
      if (tx.type === 'income') income += tx.amount;
      else expense += tx.amount;
    }
    return { income, expense, net: income - expense };
  }, [filtered]);

  const handleConfirmDelete = () => {
    if (!pendingDelete) return;
    onDelete(pendingDelete.id);
    setPendingDelete(null);
  };

  return (
    <div className="space-y-4">
      {/* Search & Filter Controls */}
      <search className="space-y-2.5">
        <div className="relative flex items-center">
          <label htmlFor={searchInputId} className="sr-only">
            Cari catatan, kategori, atau wallet
          </label>
          <SearchIcon className="pointer-events-none absolute left-3.5 h-4 w-4 text-[#8A8A8E]" />
          <input
            id={searchInputId}
            type="search"
            autoCorrect="off"
            autoCapitalize="none"
            spellCheck={false}
            enterKeyHint="search"
            placeholder="Cari catatan, kategori, tanggal..."
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            className="min-h-[48px] w-full rounded-xl border border-[#1E1E22] bg-[#141418] pl-10 pr-10 text-base text-[#F4F4F2] placeholder:text-[#55555C] focus:border-[#8A8A8E] focus:outline-none"
          />
          {query && (
            <button
              type="button"
              onClick={() => setQuery('')}
              aria-label="Hapus pencarian"
              className="absolute right-1.5 inline-flex h-9 w-9 items-center justify-center rounded-lg text-[#8A8A8E] hover:text-[#F4F4F2]"
            >
              <CloseIcon className="h-4 w-4" />
            </button>
          )}
        </div>

        {/* Type filter chips */}
        <div className="flex items-center gap-1.5">
          {(
            [
              { id: 'all', label: 'Semua' },
              { id: 'expense', label: 'Keluar' },
              { id: 'income', label: 'Masuk' },
            ] as const
          ).map((chip) => {
            const active = typeFilter === chip.id;
            return (
              <button
                key={chip.id}
                type="button"
                aria-pressed={active}
                onClick={() => setTypeFilter(chip.id)}
                className={`min-h-[38px] rounded-lg border px-3 text-xs font-medium transition-colors ${
                  active
                    ? 'border-[#F4F4F2] bg-[#F4F4F2] text-[#0E0E10]'
                    : 'border-[#1E1E22] bg-[#141418] text-[#8A8A8E] hover:text-[#F4F4F2]'
                }`}
              >
                {chip.label}
              </button>
            );
          })}
        </div>

        {/* Wallet filter chips */}
        <div className="no-scrollbar flex items-center gap-1.5 overflow-x-auto pb-0.5">
          <button
            type="button"
            aria-pressed={walletFilter === 'all'}
            onClick={() => setWalletFilter('all')}
            className={`min-h-[36px] shrink-0 rounded-lg border px-3 text-xs font-medium transition-colors ${
              walletFilter === 'all'
                ? 'border-[#2C2C32] bg-[#19191E] text-[#F4F4F2]'
                : 'border-[#1E1E22] bg-[#0E0E10] text-[#8A8A8E]'
            }`}
          >
            Semua Wallet
          </button>
          {WALLETS.map((w) => {
            const active = walletFilter === w;
            return (
              <button
                key={w}
                type="button"
                aria-pressed={active}
                onClick={() => setWalletFilter(w)}
                className={`min-h-[36px] shrink-0 rounded-lg border px-3 text-xs font-medium transition-colors ${
                  active
                    ? 'border-[#2C2C32] bg-[#19191E] text-[#F4F4F2]'
                    : 'border-[#1E1E22] bg-[#0E0E10] text-[#8A8A8E]'
                }`}
              >
                {w}
              </button>
            );
          })}
        </div>
      </search>

      {/* Filtered Summary Strip */}
      <div className="flex items-center justify-between rounded-xl border border-[#1E1E22] bg-[#141418] px-3.5 py-2.5 text-xs">
        <span className="font-mono tabular-nums text-[#8A8A8E]">
          {filtered.length} item
        </span>
        <span
          className={`font-mono font-medium tabular-nums ${
            filteredTotals.net > 0
              ? 'text-[#34D399]'
              : filteredTotals.net < 0
                ? 'text-[#F87171]'
                : 'text-[#F4F4F2]'
          }`}
        >
          Net {formatIDR(filteredTotals.net, { signed: true })}
        </span>
      </div>

      {/* Grouped List */}
      {grouped.length === 0 ? (
        <div className="rounded-2xl border border-[#1E1E22] bg-[#141418] px-4 py-10 text-center">
          <p className="text-sm text-[#8A8A8E]">
            {transactions.length === 0
              ? 'Belum ada transaksi tercatat.'
              : 'Tidak ada transaksi yang cocok dengan filter.'}
          </p>
        </div>
      ) : (
        <div className="space-y-4">
          {grouped.map((group) => (
            <section key={group.date} aria-label={group.date}>
              <div className="mb-1.5 flex items-baseline justify-between px-0.5">
                <h2 className="font-mono text-[11px] font-medium uppercase tracking-[0.08em] text-[#8A8A8E]">
                  {formatDateHeading(group.date, today)}
                </h2>
                <span className="font-mono text-[11px] tabular-nums text-[#8A8A8E]">
                  {formatIDR(group.dayNet, { signed: true })}
                </span>
              </div>

              <ul className="divide-y divide-[#1E1E22] overflow-hidden rounded-2xl border border-[#1E1E22] bg-[#141418]">
                {group.items.map((tx) => (
                  <li
                    key={tx.id}
                    className="flex items-center justify-between gap-2.5 px-3.5 py-3"
                  >
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-1.5">
                        <span className="truncate text-sm font-medium text-[#F4F4F2]">
                          {tx.note || tx.category}
                        </span>
                        <span
                          className={`shrink-0 rounded border px-1.5 py-0.5 font-mono text-[10px] font-medium uppercase ${
                            tx.source === 'telegram'
                              ? 'border-[#2C2C32] bg-[#19191E] text-[#F4F4F2]'
                              : 'border-[#1E1E22] bg-[#0E0E10] text-[#8A8A8E]'
                          }`}
                        >
                          {tx.source === 'telegram' ? 'TG' : 'Web'}
                        </span>
                      </div>
                      <div className="mt-1 flex flex-wrap items-center gap-1.5 text-[11px] text-[#8A8A8E]">
                        <span>{tx.category}</span>
                        <span aria-hidden="true">·</span>
                        <span className="rounded border border-[#1E1E22] bg-[#0E0E10] px-1.5 py-0.5 text-[10px]">
                          {tx.wallet}
                        </span>
                      </div>
                    </div>

                    <div className="flex shrink-0 items-center gap-1">
                      <span
                        className={`font-mono text-sm font-semibold tabular-nums ${
                          tx.type === 'income' ? 'text-[#34D399]' : 'text-[#F87171]'
                        }`}
                      >
                        {tx.type === 'income' ? '+' : '-'}
                        {formatIDR(tx.amount)}
                      </span>
                      <button
                        type="button"
                        onClick={() => setPendingDelete(tx)}
                        aria-label={`Hapus transaksi ${tx.note || tx.category} ${formatIDR(tx.amount)}`}
                        className="inline-flex h-10 w-10 items-center justify-center rounded-lg text-[#55555C] transition-colors hover:text-[#F87171] active:bg-[#0E0E10]"
                      >
                        <TrashIcon className="h-4 w-4" />
                      </button>
                    </div>
                  </li>
                ))}
              </ul>
            </section>
          ))}
        </div>
      )}

      {/* Delete Confirmation Dialog */}
      <dialog
        ref={confirmDialogRef}
        aria-labelledby={confirmTitleId}
        className="center-dialog"
        {...({ closedby: 'any' } as Record<string, string>)}
      >
        <div className="mx-auto max-w-sm rounded-2xl border border-[#1E1E22] bg-[#141418] p-5">
          <h1 id={confirmTitleId} className="text-base font-semibold text-[#F4F4F2]">
            Hapus transaksi ini?
          </h1>
          {pendingDelete && (
            <div className="mt-3 rounded-xl border border-[#1E1E22] bg-[#0E0E10] p-3 text-xs">
              <div className="flex items-baseline justify-between gap-2">
                <span className="font-medium text-[#F4F4F2]">
                  {pendingDelete.note || pendingDelete.category}
                </span>
                <span
                  className={`font-mono font-semibold tabular-nums ${
                    pendingDelete.type === 'income'
                      ? 'text-[#34D399]'
                      : 'text-[#F87171]'
                  }`}
                >
                  {pendingDelete.type === 'income' ? '+' : '-'}
                  {formatIDR(pendingDelete.amount)}
                </span>
              </div>
              <p className="mt-1 font-mono text-[11px] text-[#8A8A8E]">
                {pendingDelete.category} · {pendingDelete.wallet} ·{' '}
                {formatShortDate(pendingDelete.date)}
              </p>
            </div>
          )}
          <div className="mt-4 grid grid-cols-2 gap-2">
            <button
              type="button"
              autoFocus
              onClick={() => setPendingDelete(null)}
              className="min-h-[46px] rounded-xl border border-[#2C2C32] bg-[#0E0E10] text-sm font-medium text-[#F4F4F2] active:bg-[#19191E]"
            >
              Batal
            </button>
            <button
              type="button"
              onClick={handleConfirmDelete}
              className="min-h-[46px] rounded-xl bg-[#F87171] text-sm font-semibold text-[#0E0E10] active:opacity-85"
            >
              Hapus
            </button>
          </div>
        </div>
      </dialog>
    </div>
  );
}
