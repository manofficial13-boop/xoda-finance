import type { SyncStatus } from '../types';
import { RefreshIcon, SettingsIcon } from './Icons';

interface TopBarProps {
  syncStatus: SyncStatus;
  pendingCount: number;
  isConfigured: boolean;
  onRefresh: () => void;
  onOpenSettings: () => void;
}

export function TopBar({
  syncStatus,
  pendingCount,
  isConfigured,
  onRefresh,
  onOpenSettings,
}: TopBarProps) {
  const pill = getStatusPill(syncStatus, pendingCount, isConfigured);

  return (
    <header className="sticky top-0 z-20 border-b border-[#1E1E22] bg-[#0E0E10]/95 pt-[env(safe-area-inset-top)]">
      <div className="mx-auto flex h-14 max-w-md items-center justify-between px-4">
        <div className="flex items-center gap-2.5">
          <span className="text-sm font-semibold tracking-[0.12em] text-[#F4F4F2]">
            ABUSE MODE
          </span>
          <button
            type="button"
            onClick={isConfigured ? onRefresh : onOpenSettings}
            role="status"
            aria-live="polite"
            className="inline-flex items-center gap-1.5 rounded-full border border-[#1E1E22] bg-[#141418] px-2.5 py-1 text-[11px] font-medium text-[#8A8A8E] transition-colors active:bg-[#19191E]"
            title={pill.title}
          >
            <span
              className={`h-1.5 w-1.5 rounded-full ${pill.dotClass}`}
              aria-hidden="true"
            />
            <span className={pill.textClass}>{pill.label}</span>
          </button>
        </div>

        <div className="flex items-center gap-1">
          {isConfigured && (
            <button
              type="button"
              onClick={onRefresh}
              disabled={syncStatus === 'syncing'}
              aria-label="Sinkronkan transaksi terbaru"
              className="inline-flex h-11 w-11 items-center justify-center rounded-lg text-[#8A8A8E] transition-colors hover:text-[#F4F4F2] active:bg-[#141418] disabled:opacity-50"
            >
              <RefreshIcon
                className={`h-[18px] w-[18px] ${
                  syncStatus === 'syncing' ? 'animate-spin text-[#F4F4F2]' : ''
                }`}
              />
            </button>
          )}
          <button
            type="button"
            onClick={onOpenSettings}
            aria-label="Pengaturan dan sinkronisasi"
            className="inline-flex h-11 w-11 items-center justify-center rounded-lg text-[#8A8A8E] transition-colors hover:text-[#F4F4F2] active:bg-[#141418]"
          >
            <SettingsIcon className="h-[19px] w-[19px]" />
          </button>
        </div>
      </div>
    </header>
  );
}

function getStatusPill(
  status: SyncStatus,
  pendingCount: number,
  isConfigured: boolean
) {
  if (!isConfigured || status === 'unconfigured') {
    return {
      label: 'Local',
      dotClass: 'bg-[#8A8A8E]',
      textClass: 'text-[#8A8A8E]',
      title: 'Belum terhubung ke Google Sheets — klik untuk pengaturan',
    };
  }
  if (status === 'syncing') {
    return {
      label: 'Syncing...',
      dotClass: 'bg-[#F4F4F2]',
      textClass: 'text-[#F4F4F2]',
      title: 'Sedang menyinkronkan dengan Google Sheets',
    };
  }
  if (status === 'offline') {
    return {
      label: pendingCount > 0 ? `Offline (${pendingCount}) — Retry` : 'Offline — Retry',
      dotClass: 'bg-[#F87171]',
      textClass: 'text-[#F87171]',
      title: 'Gagal terhubung — ketuk untuk coba lagi',
    };
  }
  return {
    label: 'Synced',
    dotClass: 'bg-[#34D399]',
    textClass: 'text-[#8A8A8E]',
    title: 'Tersinkronisasi — ketuk untuk refresh data dari Telegram',
  };
}
