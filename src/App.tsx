import { useCallback, useRef, useState, type TouchEvent } from 'react';
import { BottomNav } from './components/BottomNav';
import { DashboardView } from './components/DashboardView';
import { HistoryView } from './components/HistoryView';
import { QuickAddSheet } from './components/QuickAddSheet';
import { SettingsDialog } from './components/SettingsDialog';
import { TopBar } from './components/TopBar';
import { useFinanceStore } from './hooks/useFinanceStore';
import { formatIDR } from './lib/format';
import type { ActiveTab, DashboardPeriod, NewTransactionInput } from './types';

const PULL_THRESHOLD_PX = 72;

export default function App() {
  const store = useFinanceStore();
  const [activeTab, setActiveTab] = useState<ActiveTab>('home');
  const [period, setPeriod] = useState<DashboardPeriod>('week');
  const [quickAddOpen, setQuickAddOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [toast, setToast] = useState<string | null>(null);
  const [pullDistance, setPullDistance] = useState(0);
  const touchStartYRef = useRef<number | null>(null);

  const showToast = useCallback((message: string) => {
    setToast(message);
    window.setTimeout(() => {
      setToast((current) => (current === message ? null : current));
    }, 2600);
  }, []);

  const handleAddTransaction = useCallback(
    (input: NewTransactionInput) => {
      const created = store.addTransaction(input);
      const sign = created.type === 'income' ? '+' : '-';
      showToast(`Tercatat ${sign}${formatIDR(created.amount)} · ${created.category}`);
    },
    [store, showToast]
  );

  const handleDeleteTransaction = useCallback(
    (id: string) => {
      store.deleteTransaction(id);
      showToast('Transaksi dihapus');
    },
    [store, showToast]
  );

  const handleRefresh = useCallback(async () => {
    const ok = await store.syncNow();
    if (ok) {
      showToast('Data diperbarui dari Google Sheets');
    }
  }, [store, showToast]);

  const handleTouchStart = (e: TouchEvent<HTMLDivElement>) => {
    if (!store.isConfigured || window.scrollY > 0 || store.syncStatus === 'syncing') {
      touchStartYRef.current = null;
      return;
    }
    touchStartYRef.current = e.touches[0]?.clientY ?? null;
  };

  const handleTouchMove = (e: TouchEvent<HTMLDivElement>) => {
    if (touchStartYRef.current === null) return;
    const currentY = e.touches[0]?.clientY ?? touchStartYRef.current;
    const delta = currentY - touchStartYRef.current;
    if (delta > 0 && window.scrollY <= 0) {
      setPullDistance(Math.min(96, Math.round(delta * 0.55)));
    } else {
      setPullDistance(0);
    }
  };

  const handleTouchEnd = () => {
    const shouldRefresh = pullDistance >= PULL_THRESHOLD_PX;
    touchStartYRef.current = null;
    setPullDistance(0);
    if (shouldRefresh && store.isConfigured) {
      void handleRefresh();
    }
  };

  return (
    <div
      onTouchStart={handleTouchStart}
      onTouchMove={handleTouchMove}
      onTouchEnd={handleTouchEnd}
      className="mx-auto flex min-h-[100dvh] max-w-md flex-col bg-[#0E0E10] text-[#F4F4F2]"
    >
      <TopBar
        syncStatus={store.syncStatus}
        pendingCount={store.pendingCount}
        isConfigured={store.isConfigured}
        onRefresh={() => void handleRefresh()}
        onOpenSettings={() => setSettingsOpen(true)}
      />

      {pullDistance > 16 && (
        <div
          aria-hidden="true"
          className="flex items-center justify-center border-b border-[#1E1E22] bg-[#141418] py-2 font-mono text-[11px] text-[#8A8A8E]"
        >
          {pullDistance >= PULL_THRESHOLD_PX
            ? 'Lepas untuk sinkronkan Telegram & Sheets'
            : 'Tarik ke bawah untuk refresh...'}
        </div>
      )}

      <main className="flex-1 px-4 pt-4 pb-[calc(5.75rem+env(safe-area-inset-bottom))]">
        {activeTab === 'home' ? (
          <DashboardView
            transactions={store.transactions}
            balance={store.balance}
            period={period}
            onChangePeriod={setPeriod}
            onOpenQuickAdd={() => setQuickAddOpen(true)}
            onGoToHistory={() => setActiveTab('history')}
            isConfigured={store.isConfigured}
            onOpenSettings={() => setSettingsOpen(true)}
          />
        ) : (
          <HistoryView
            transactions={store.transactions}
            onDelete={handleDeleteTransaction}
          />
        )}
      </main>

      {/* Subtle Toast Feedback */}
      {toast && (
        <div
          role="status"
          aria-live="polite"
          className="pointer-events-none fixed inset-x-0 bottom-[calc(4.75rem+env(safe-area-inset-bottom))] z-40 mx-auto flex max-w-md justify-center px-4"
        >
          <div className="rounded-full border border-[#2C2C32] bg-[#141418] px-4 py-2 font-mono text-xs text-[#F4F4F2]">
            {toast}
          </div>
        </div>
      )}

      <BottomNav
        activeTab={activeTab}
        onSelectTab={setActiveTab}
        onOpenQuickAdd={() => setQuickAddOpen(true)}
      />

      <QuickAddSheet
        open={quickAddOpen}
        onClose={() => setQuickAddOpen(false)}
        onSubmit={handleAddTransaction}
      />

      <SettingsDialog
        open={settingsOpen}
        onClose={() => setSettingsOpen(false)}
        balance={store.balance}
        settings={store.settings}
        syncStatus={store.syncStatus}
        syncError={store.syncError}
        pendingCount={store.pendingCount}
        lastSyncedAt={store.lastSyncedAt}
        onSaveSettings={store.updateSettings}
        onSetBalance={store.setBalance}
        onSendTestReport={store.triggerTestReport}
      />
    </div>
  );
}
