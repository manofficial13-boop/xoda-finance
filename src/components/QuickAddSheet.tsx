import { useEffect, useId, useRef, useState, type FormEvent } from 'react';
import { useNativeDialog } from '../hooks/useNativeDialog';
import {
  formatIDR,
  formatNumericInput,
  getTodayJakarta,
  parseAmountDigits,
} from '../lib/format';
import {
  EXPENSE_CATEGORIES,
  INCOME_CATEGORIES,
  QUICK_PRESETS,
  WALLETS,
  type Category,
  type NewTransactionInput,
  type TransactionType,
  type Wallet,
} from '../types';
import { CloseIcon } from './Icons';

interface QuickAddSheetProps {
  open: boolean;
  onClose: () => void;
  onSubmit: (input: NewTransactionInput) => void;
}

export function QuickAddSheet({ open, onClose, onSubmit }: QuickAddSheetProps) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const amountInputRef = useRef<HTMLInputElement>(null);
  const titleId = useId();
  const amountId = useId();
  const noteId = useId();
  const dateId = useId();

  const [type, setType] = useState<TransactionType>('expense');
  const [amountRaw, setAmountRaw] = useState('');
  const [category, setCategory] = useState<Category>('Makan');
  const [wallet, setWallet] = useState<Wallet>('E-Wallet / QRIS');
  const [note, setNote] = useState('');
  const [date, setDate] = useState(() => getTodayJakarta());
  const [error, setError] = useState<string | null>(null);

  useNativeDialog(dialogRef, { open, onClose, lightDismiss: true });

  // Reset form fresh each time the sheet opens
  useEffect(() => {
    if (open) {
      setType('expense');
      setAmountRaw('');
      setCategory('Makan');
      setWallet('E-Wallet / QRIS');
      setNote('');
      setDate(getTodayJakarta());
      setError(null);
      requestAnimationFrame(() => {
        amountInputRef.current?.focus();
      });
    }
  }, [open]);

  const numericAmount = parseAmountDigits(amountRaw);
  const categories = type === 'expense' ? EXPENSE_CATEGORIES : INCOME_CATEGORIES;

  const handleTypeChange = (nextType: TransactionType) => {
    setType(nextType);
    if (nextType === 'expense') {
      if (!EXPENSE_CATEGORIES.includes(category as (typeof EXPENSE_CATEGORIES)[number])) {
        setCategory('Makan');
      }
    } else {
      if (!INCOME_CATEGORIES.includes(category as (typeof INCOME_CATEGORIES)[number])) {
        setCategory('Utama');
      }
    }
  };

  const handleAddPreset = (delta: number) => {
    const next = numericAmount + delta;
    setAmountRaw(String(next));
    if (error) setError(null);
  };

  const handleSubmit = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (numericAmount <= 0) {
      setError('Masukkan nominal lebih dari Rp 0.');
      amountInputRef.current?.focus();
      return;
    }

    onSubmit({
      date: date || getTodayJakarta(),
      type,
      amount: numericAmount,
      category,
      wallet,
      note,
    });
    onClose();
  };

  return (
    <dialog
      ref={dialogRef}
      aria-labelledby={titleId}
      className="sheet-dialog"
      {...({ closedby: 'any' } as Record<string, string>)}
    >
      <div className="mx-auto w-full max-w-md rounded-t-2xl border-x border-t border-[#1E1E22] bg-[#141418] px-4 pt-3 pb-[calc(1rem+env(safe-area-inset-bottom))]">
        {/* Drag handle indicator */}
        <div className="mx-auto mb-3 h-1 w-9 rounded-full bg-[#2C2C32]" aria-hidden="true" />

        <div className="flex items-center justify-between">
          <h1 id={titleId} className="text-base font-semibold text-[#F4F4F2]">
            Catat Transaksi
          </h1>
          <button
            type="button"
            onClick={onClose}
            aria-label="Tutup form catat transaksi"
            className="inline-flex h-10 w-10 items-center justify-center rounded-lg text-[#8A8A8E] hover:text-[#F4F4F2] active:bg-[#19191E]"
          >
            <CloseIcon className="h-5 w-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="mt-3 space-y-4" noValidate>
          {/* Expense / Income Toggle */}
          <div className="grid grid-cols-2 gap-2" role="group" aria-label="Tipe transaksi">
            <button
              type="button"
              onClick={() => handleTypeChange('expense')}
              aria-pressed={type === 'expense'}
              className={`min-h-[44px] rounded-xl border text-sm font-medium transition-colors ${
                type === 'expense'
                  ? 'border-[#F87171] bg-[#F87171]/10 text-[#F87171]'
                  : 'border-[#1E1E22] bg-[#0E0E10] text-[#8A8A8E]'
              }`}
            >
              Keluar
            </button>
            <button
              type="button"
              onClick={() => handleTypeChange('income')}
              aria-pressed={type === 'income'}
              className={`min-h-[44px] rounded-xl border text-sm font-medium transition-colors ${
                type === 'income'
                  ? 'border-[#34D399] bg-[#34D399]/10 text-[#34D399]'
                  : 'border-[#1E1E22] bg-[#0E0E10] text-[#8A8A8E]'
              }`}
            >
              Masuk
            </button>
          </div>

          {/* Large Numeric IDR Input + Quick Presets */}
          <div>
            <label
              htmlFor={amountId}
              className="block text-[11px] font-medium uppercase tracking-[0.1em] text-[#8A8A8E]"
            >
              Nominal (IDR)
            </label>
            <div
              className={`mt-1.5 flex items-center rounded-xl border bg-[#0E0E10] px-3.5 ${
                error
                  ? 'border-[#F87171]'
                  : 'border-[#1E1E22] focus-within:border-[#8A8A8E]'
              }`}
            >
              <span className="font-mono text-lg font-medium text-[#8A8A8E]">
                Rp
              </span>
              <input
                ref={amountInputRef}
                id={amountId}
                name="amount"
                type="text"
                inputMode="numeric"
                enterKeyHint="done"
                autoComplete="off"
                autoCorrect="off"
                spellCheck={false}
                placeholder="0"
                aria-invalid={error ? 'true' : undefined}
                aria-describedby={error ? `${amountId}-err` : undefined}
                value={formatNumericInput(amountRaw)}
                onChange={(e) => {
                  const digits = e.target.value.replace(/\D/g, '').slice(0, 12);
                  setAmountRaw(digits);
                  if (error) setError(null);
                }}
                className="min-h-[56px] w-full bg-transparent px-2.5 font-mono text-[26px] font-semibold tabular-nums text-[#F4F4F2] placeholder:text-[#3A3A40] focus:outline-none"
              />
              {numericAmount > 0 && (
                <button
                  type="button"
                  onClick={() => setAmountRaw('')}
                  aria-label="Hapus nominal"
                  className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-lg text-[#8A8A8E] hover:text-[#F4F4F2]"
                >
                  <CloseIcon className="h-4 w-4" />
                </button>
              )}
            </div>

            {error && (
              <p
                id={`${amountId}-err`}
                role="alert"
                className="mt-1.5 text-xs text-[#F87171]"
              >
                {error}
              </p>
            )}

            {/* Quick Preset Chips */}
            <div className="mt-2 grid grid-cols-4 gap-1.5">
              {QUICK_PRESETS.map((preset) => (
                <button
                  key={preset.label}
                  type="button"
                  onClick={() => handleAddPreset(preset.value)}
                  className="min-h-[40px] rounded-lg border border-[#1E1E22] bg-[#0E0E10] font-mono text-xs font-medium tabular-nums text-[#F4F4F2] active:border-[#8A8A8E] active:bg-[#19191E]"
                >
                  {preset.label}
                </button>
              ))}
            </div>
          </div>

          {/* Category Chips */}
          <fieldset>
            <legend className="text-[11px] font-medium uppercase tracking-[0.1em] text-[#8A8A8E]">
              Kategori
            </legend>
            <div className="mt-1.5 grid grid-cols-3 gap-1.5">
              {categories.map((cat) => {
                const active = category === cat;
                return (
                  <button
                    key={cat}
                    type="button"
                    aria-pressed={active}
                    onClick={() => setCategory(cat)}
                    className={`min-h-[42px] rounded-xl border px-2 text-xs font-medium transition-colors ${
                      active
                        ? 'border-[#F4F4F2] bg-[#F4F4F2] text-[#0E0E10]'
                        : 'border-[#1E1E22] bg-[#0E0E10] text-[#8A8A8E] hover:text-[#F4F4F2]'
                    }`}
                  >
                    {cat}
                  </button>
                );
              })}
            </div>
          </fieldset>

          {/* Wallet Selector */}
          <fieldset>
            <legend className="text-[11px] font-medium uppercase tracking-[0.1em] text-[#8A8A8E]">
              Wallet
            </legend>
            <div className="mt-1.5 grid grid-cols-3 gap-1.5">
              {WALLETS.map((w) => {
                const active = wallet === w;
                return (
                  <button
                    key={w}
                    type="button"
                    aria-pressed={active}
                    onClick={() => setWallet(w)}
                    className={`min-h-[42px] rounded-xl border px-2 text-xs font-medium transition-colors ${
                      active
                        ? 'border-[#F4F4F2] bg-[#F4F4F2] text-[#0E0E10]'
                        : 'border-[#1E1E22] bg-[#0E0E10] text-[#8A8A8E] hover:text-[#F4F4F2]'
                    }`}
                  >
                    {w === 'E-Wallet / QRIS' ? 'QRIS / EW' : w}
                  </button>
                );
              })}
            </div>
          </fieldset>

          {/* Optional Note & Date */}
          <div className="grid grid-cols-5 gap-2">
            <div className="col-span-3">
              <label
                htmlFor={noteId}
                className="block text-[11px] font-medium uppercase tracking-[0.1em] text-[#8A8A8E]"
              >
                Catatan
              </label>
              <input
                id={noteId}
                name="note"
                type="text"
                maxLength={120}
                enterKeyHint="done"
                placeholder="Soto, kopi, parkir..."
                value={note}
                onChange={(e) => setNote(e.target.value)}
                className="mt-1.5 min-h-[48px] w-full rounded-xl border border-[#1E1E22] bg-[#0E0E10] px-3 text-base text-[#F4F4F2] placeholder:text-[#55555C] focus:border-[#8A8A8E] focus:outline-none"
              />
            </div>

            <div className="col-span-2">
              <label
                htmlFor={dateId}
                className="block text-[11px] font-medium uppercase tracking-[0.1em] text-[#8A8A8E]"
              >
                Tanggal
              </label>
              <input
                id={dateId}
                name="date"
                type="date"
                required
                value={date}
                onChange={(e) => setDate(e.target.value)}
                className="mt-1.5 min-h-[48px] w-full rounded-xl border border-[#1E1E22] bg-[#0E0E10] px-2.5 font-mono text-base tabular-nums text-[#F4F4F2] focus:border-[#8A8A8E] focus:outline-none"
              />
            </div>
          </div>

          {/* Primary Submit */}
          <button
            type="submit"
            className="min-h-[52px] w-full rounded-xl bg-[#F4F4F2] px-4 font-medium text-[#0E0E10] transition-opacity active:opacity-85"
          >
            {numericAmount > 0 ? (
              <span className="inline-flex items-center gap-1.5">
                <span>Simpan</span>
                <span className="font-mono text-sm font-semibold tabular-nums">
                  {type === 'income' ? '+' : '-'}
                  {formatIDR(numericAmount)}
                </span>
              </span>
            ) : (
              'Simpan Transaksi'
            )}
          </button>
        </form>
      </div>
    </dialog>
  );
}
