import type { ActiveTab } from '../types';
import { HomeIcon, ListIcon, PlusIcon } from './Icons';

interface BottomNavProps {
  activeTab: ActiveTab;
  onSelectTab: (tab: ActiveTab) => void;
  onOpenQuickAdd: () => void;
}

export function BottomNav({
  activeTab,
  onSelectTab,
  onOpenQuickAdd,
}: BottomNavProps) {
  return (
    <nav
      aria-label="Navigasi utama"
      className="fixed inset-x-0 bottom-0 z-30 border-t border-[#1E1E22] bg-[#0E0E10]/95 pb-[env(safe-area-inset-bottom)]"
    >
      <div className="mx-auto grid h-16 max-w-md grid-cols-3 items-center px-3">
        <button
          type="button"
          onClick={() => onSelectTab('home')}
          aria-current={activeTab === 'home' ? 'page' : undefined}
          className={`flex min-h-[48px] flex-col items-center justify-center gap-1 rounded-xl text-[11px] font-medium transition-colors ${
            activeTab === 'home'
              ? 'text-[#F4F4F2]'
              : 'text-[#8A8A8E] hover:text-[#F4F4F2]'
          }`}
        >
          <HomeIcon className="h-5 w-5" />
          <span>Home</span>
        </button>

        <div className="flex justify-center">
          <button
            type="button"
            onClick={onOpenQuickAdd}
            className="inline-flex min-h-[46px] items-center justify-center gap-1.5 rounded-full bg-[#F4F4F2] px-5 text-sm font-semibold text-[#0E0E10] transition-opacity active:opacity-85"
          >
            <PlusIcon className="h-4 w-4" />
            <span>Catat</span>
          </button>
        </div>

        <button
          type="button"
          onClick={() => onSelectTab('history')}
          aria-current={activeTab === 'history' ? 'page' : undefined}
          className={`flex min-h-[48px] flex-col items-center justify-center gap-1 rounded-xl text-[11px] font-medium transition-colors ${
            activeTab === 'history'
              ? 'text-[#F4F4F2]'
              : 'text-[#8A8A8E] hover:text-[#F4F4F2]'
          }`}
        >
          <ListIcon className="h-5 w-5" />
          <span>Riwayat</span>
        </button>
      </div>
    </nav>
  );
}
