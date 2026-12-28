import { useEffect, useId, useRef, useState, type FormEvent } from 'react';
import { useNativeDialog } from '../hooks/useNativeDialog';
import { formatIDR, formatNumericInput, parseAmountDigits } from '../lib/format';
import type { AppSettings, BalanceSummary, SyncStatus } from '../types';
import { CloseIcon, EyeIcon, EyeOffIcon, MailIcon, RefreshIcon } from './Icons';

const APP_VERSION = 'v1.0.0';

interface SettingsDialogProps {
  open: boolean;
  onClose: () => void;
  balance: BalanceSummary;
  settings: AppSettings;
  syncStatus: SyncStatus;
  syncError: string | null;
  pendingCount: number;
  lastSyncedAt: string | null;
  onSaveSettings: (next: AppSettings) => Promise<boolean>;
  onSetBalance: (amount: number) => Promise<{ ok: boolean; message: string }>;
  onSendTestReport: () => Promise<{ ok: boolean; message: string }>;
}

export function SettingsDialog({
  open,
  onClose,
  balance,
  settings,
  syncStatus,
  syncError,
  pendingCount,
  lastSyncedAt,
  onSaveSettings,
  onSetBalance,
  onSendTestReport,
}: SettingsDialogProps) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  const urlId = useId();
  const secretId = useId();
  const balanceId = useId();

  const [gasUrl, setGasUrl] = useState(settings.gasWebappUrl);
  const [apiSecret, setApiSecret] = useState(settings.apiSecret);
  const [showSecret, setShowSecret] = useState(false);
  const [saving, setSaving] = useState(false);
  const [saveFeedback, setSaveFeedback] = useState<{ ok: boolean; text: string } | null>(
    null
  );
  const [balanceRaw, setBalanceRaw] = useState('');
  const [settingBalance, setSettingBalance] = useState(false);
  const [balanceFeedback, setBalanceFeedback] = useState<{
    ok: boolean;
    text: string;
  } | null>(null);
  const [testingReport, setTestingReport] = useState(false);
  const [reportFeedback, setReportFeedback] = useState<{
    ok: boolean;
    text: string;
  } | null>(null);

  useNativeDialog(dialogRef, { open, onClose, lightDismiss: true });

  const wasOpenRef = useRef(false);

  useEffect(() => {
    if (open && !wasOpenRef.current) {
      setGasUrl(settings.gasWebappUrl);
      setApiSecret(settings.apiSecret);
      setShowSecret(false);
      setSaveFeedback(null);
      setBalanceRaw(
        balance.currentBalance >= 0 ? String(balance.currentBalance) : ''
      );
      setBalanceFeedback(null);
      setReportFeedback(null);
    }
    wasOpenRef.current = open;
  }, [open, settings, balance.currentBalance]);

  const handleSubmit = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const trimmedUrl = gasUrl.trim();
    const trimmedSecret = apiSecret.trim();

    if (trimmedUrl && !trimmedUrl.startsWith('https://')) {
      setSaveFeedback({
        ok: false,
        text: 'URL Web App harus dimulai dengan https://',
      });
      return;
    }

    setSaving(true);
    setSaveFeedback(null);
    const ok = await onSaveSettings({
      gasWebappUrl: trimmedUrl,
      apiSecret: trimmedSecret,
    });
    setSaving(false);

    if (!trimmedUrl || !trimmedSecret) {
      setSaveFeedback({
        ok: true,
        text: 'Pengaturan disimpan. Aplikasi berjalan dalam Mode Lokal.',
      });
    } else if (ok) {
      setSaveFeedback({
        ok: true,
        text: 'Tersimpan & berhasil sinkron dengan Google Sheets.',
      });
    } else {
      setSaveFeedback({
        ok: false,
        text: 'Tersimpan di perangkat, tetapi sinkronisasi gagal. Cek URL & API Secret.',
      });
    }
  };

  const handleSetBalance = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const cleanedDigits = balanceRaw.replace(/\D/g, '');
    if (cleanedDigits === '') {
      setBalanceFeedback({
        ok: false,
        text: 'Masukkan nominal saldo (contoh: 170000 atau 0).',
      });
      return;
    }

    const amount = parseAmountDigits(cleanedDigits);
    setSettingBalance(true);
    setBalanceFeedback(null);
    const result = await onSetBalance(amount);
    setSettingBalance(false);
    setBalanceFeedback({ ok: result.ok, text: result.message });
  };

  const handleTestReport = async () => {
    setTestingReport(true);
    setReportFeedback(null);
    const result = await onSendTestReport();
    setTestingReport(false);
    setReportFeedback({ ok: result.ok, text: result.message });
  };

  const handleReloadLatest = () => {
    const url = new URL(window.location.href);
    url.searchParams.set('v', String(Date.now()));
    window.location.replace(url.toString());
  };

  const formattedLastSync = lastSyncedAt
    ? new Date(lastSyncedAt).toLocaleString('id-ID', {
        timeZone: 'Asia/Jakarta',
        day: '2-digit',
        month: 'short',
        hour: '2-digit',
        minute: '2-digit',
      })
    : 'Belum pernah';

  return (
    <dialog
      ref={dialogRef}
      aria-labelledby={titleId}
      className="sheet-dialog"
      {...({ closedby: 'any' } as Record<string, string>)}
    >
      <div className="mx-auto w-full max-w-md rounded-t-2xl border-x border-t border-[#1E1E22] bg-[#141418] px-4 pt-3 pb-[calc(1.25rem+env(safe-area-inset-bottom))]">
        <div className="mx-auto mb-3 h-1 w-9 rounded-full bg-[#2C2C32]" aria-hidden="true" />

        <div className="flex items-center justify-between">
          <h1 id={titleId} className="text-base font-semibold text-[#F4F4F2]">
            Settings &amp; Sync
          </h1>
          <button
            type="button"
            onClick={onClose}
            aria-label="Tutup pengaturan"
            className="inline-flex h-10 w-10 items-center justify-center rounded-lg text-[#8A8A8E] hover:text-[#F4F4F2] active:bg-[#19191E]"
          >
            <CloseIcon className="h-5 w-5" />
          </button>
        </div>

        <p className="mt-2 text-xs leading-relaxed text-[#8A8A8E]">
          Kredensial hanya disimpan di <code className="font-mono text-[#F4F4F2]">localStorage</code>{' '}
          browser HP ini dan tidak pernah ditanam di kode frontend.
        </p>

        <form onSubmit={handleSubmit} className="mt-4 space-y-3.5" noValidate>
          <div>
            <label
              htmlFor={urlId}
              className="block text-[11px] font-medium uppercase tracking-[0.1em] text-[#8A8A8E]"
            >
              GAS Web App URL
            </label>
            <input
              id={urlId}
              name="gasWebappUrl"
              type="url"
              inputMode="url"
              autoComplete="off"
              autoCorrect="off"
              autoCapitalize="none"
              spellCheck={false}
              placeholder="https://script.google.com/macros/s/.../exec"
              value={gasUrl}
              onChange={(e) => setGasUrl(e.target.value)}
              className="mt-1.5 min-h-[48px] w-full rounded-xl border border-[#1E1E22] bg-[#0E0E10] px-3 font-mono text-base text-[#F4F4F2] placeholder:text-[#55555C] focus:border-[#8A8A8E] focus:outline-none"
            />
          </div>

          <div>
            <label
              htmlFor={secretId}
              className="block text-[11px] font-medium uppercase tracking-[0.1em] text-[#8A8A8E]"
            >
              API Secret
            </label>
            <div className="mt-1.5 flex items-center rounded-xl border border-[#1E1E22] bg-[#0E0E10] pr-1.5 focus-within:border-[#8A8A8E]">
              <input
                id={secretId}
                name="apiSecret"
                type={showSecret ? 'text' : 'password'}
                autoComplete="current-password"
                autoCorrect="off"
                autoCapitalize="none"
                spellCheck={false}
                placeholder="Secret yang sama di Script Properties"
                value={apiSecret}
                onChange={(e) => setApiSecret(e.target.value)}
                className="min-h-[48px] w-full bg-transparent px-3 font-mono text-base text-[#F4F4F2] placeholder:text-[#55555C] focus:outline-none"
              />
              <button
                type="button"
                aria-pressed={showSecret}
                aria-label={showSecret ? 'Sembunyikan API Secret' : 'Tampilkan API Secret'}
                onClick={() => setShowSecret((prev) => !prev)}
                className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-lg text-[#8A8A8E] hover:text-[#F4F4F2]"
              >
                {showSecret ? (
                  <EyeOffIcon className="h-4 w-4" />
                ) : (
                  <EyeIcon className="h-4 w-4" />
                )}
              </button>
            </div>
          </div>

          <button
            type="submit"
            disabled={saving}
            className="min-h-[48px] w-full rounded-xl bg-[#F4F4F2] px-4 text-sm font-semibold text-[#0E0E10] transition-opacity active:opacity-85 disabled:opacity-50"
          >
            {saving ? 'Menyimpan & Sync...' : 'Simpan & Sinkronkan'}
          </button>

          {saveFeedback && (
            <p
              role="status"
              aria-live="polite"
              className={`rounded-xl border px-3 py-2.5 text-xs ${
                saveFeedback.ok
                  ? 'border-[#34D399]/30 bg-[#34D399]/10 text-[#34D399]'
                  : 'border-[#F87171]/30 bg-[#F87171]/10 text-[#F87171]'
              }`}
            >
              {saveFeedback.text}
            </p>
          )}
        </form>

        {/* Set Saldo Saat Ini (Auto-Adjust INITIAL_BALANCE) */}
        <form
          onSubmit={handleSetBalance}
          className="mt-5 border-t border-[#1E1E22] pt-4"
          noValidate
        >
          <div className="flex items-baseline justify-between gap-2">
            <label
              htmlFor={balanceId}
              className="text-[11px] font-medium uppercase tracking-[0.1em] text-[#8A8A8E]"
            >
              Set Saldo Saat Ini (Rp)
            </label>
            <span className="font-mono text-[11px] tabular-nums text-[#8A8A8E]">
              {formatIDR(balance.currentBalance)}
            </span>
          </div>
          <div className="mt-2 flex items-center gap-2">
            <div className="flex min-w-0 flex-1 items-center rounded-xl border border-[#1E1E22] bg-[#0E0E10] px-3 focus-within:border-[#8A8A8E]">
              <span className="font-mono text-sm text-[#8A8A8E]">Rp</span>
              <input
                id={balanceId}
                name="currentBalance"
                type="text"
                inputMode="numeric"
                enterKeyHint="done"
                autoComplete="off"
                autoCorrect="off"
                spellCheck={false}
                placeholder="0"
                value={formatNumericInput(balanceRaw)}
                onChange={(e) => {
                  const digits = e.target.value.replace(/\D/g, '').slice(0, 12);
                  setBalanceRaw(digits);
                  if (balanceFeedback) setBalanceFeedback(null);
                }}
                className="min-h-[48px] w-full bg-transparent px-2 font-mono text-base tabular-nums text-[#F4F4F2] placeholder:text-[#55555C] focus:outline-none"
              />
            </div>
            <button
              type="submit"
              disabled={settingBalance}
              className="min-h-[48px] shrink-0 rounded-xl border border-[#2C2C32] bg-[#0E0E10] px-4 text-sm font-medium text-[#F4F4F2] active:bg-[#19191E] disabled:opacity-50"
            >
              {settingBalance ? 'Simpan...' : 'Atur'}
            </button>
          </div>
          {balanceFeedback && (
            <p
              role="status"
              aria-live="polite"
              className={`mt-2 rounded-xl border px-3 py-2.5 text-xs ${
                balanceFeedback.ok
                  ? 'border-[#34D399]/30 bg-[#34D399]/10 text-[#34D399]'
                  : 'border-[#F87171]/30 bg-[#F87171]/10 text-[#F87171]'
              }`}
            >
              {balanceFeedback.text}
            </p>
          )}
        </form>

        {/* Weekly Gmail Report Test Section */}
        <div className="mt-5 border-t border-[#1E1E22] pt-4">
          <p className="text-[11px] font-medium uppercase tracking-[0.1em] text-[#8A8A8E]">
            Weekly Gmail Report
          </p>
          <button
            type="button"
            onClick={handleTestReport}
            disabled={testingReport}
            className="mt-2 inline-flex min-h-[48px] w-full items-center justify-center gap-2 rounded-xl border border-[#2C2C32] bg-[#0E0E10] px-4 text-sm font-medium text-[#F4F4F2] active:bg-[#19191E] disabled:opacity-50"
          >
            <MailIcon className="h-4 w-4 text-[#8A8A8E]" />
            <span>
              {testingReport ? 'Mengirim Report...' : 'Kirim Test Report Gmail'}
            </span>
          </button>

          {reportFeedback && (
            <p
              role="status"
              aria-live="polite"
              className={`mt-2 rounded-xl border px-3 py-2.5 text-xs ${
                reportFeedback.ok
                  ? 'border-[#34D399]/30 bg-[#34D399]/10 text-[#34D399]'
                  : 'border-[#F87171]/30 bg-[#F87171]/10 text-[#F87171]'
              }`}
            >
              {reportFeedback.text}
            </p>
          )}
        </div>

        {/* Sync Metadata & App Refresh */}
        <div className="mt-4 space-y-1 rounded-xl border border-[#1E1E22] bg-[#0E0E10] p-3 text-[11px] text-[#8A8A8E]">
          <div className="flex items-center justify-between">
            <span>Versi aplikasi</span>
            <span className="font-mono tabular-nums text-[#F4F4F2]">
              {APP_VERSION}
            </span>
          </div>
          <div className="flex items-center justify-between">
            <span>Terakhir sync</span>
            <span className="font-mono tabular-nums text-[#F4F4F2]">
              {formattedLastSync}
            </span>
          </div>
          <div className="flex items-center justify-between">
            <span>Antrian offline</span>
            <span className="font-mono tabular-nums text-[#F4F4F2]">
              {pendingCount} item
            </span>
          </div>
          {syncStatus === 'offline' && syncError && (
            <p className="pt-1 text-[#F87171]">{syncError}</p>
          )}
        </div>

        <button
          type="button"
          onClick={handleReloadLatest}
          className="mt-3 inline-flex min-h-[44px] w-full items-center justify-center gap-2 rounded-xl border border-[#1E1E22] bg-[#0E0E10] px-4 text-xs font-medium text-[#8A8A8E] hover:text-[#F4F4F2] active:bg-[#19191E]"
        >
          <RefreshIcon className="h-3.5 w-3.5" />
          <span>Muat Ulang Versi Terbaru</span>
        </button>
      </div>
    </dialog>
  );
}
