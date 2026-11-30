import {
  BarChart3,
  BookMarked,
  BookOpen,
  Building2,
  CalendarClock,
  ClipboardList,
  FileSpreadsheet,
  FolderArchive,
  History,
  Landmark,
  Languages,
  LogOut,
  Receipt,
  Scale,
  Settings,
  Store,
  TrendingUp,
  UserCheck,
  Users,
  WalletCards,
  X,
} from 'lucide-react';
import type { Language, ModuleId, UserProfile } from '../types/erp';
import { MODULE_META } from '../types/erp';
import { hasModulePermission } from '../utils/accounting';

const SYSTEM_WORDMARK_LOGO = '/assets/aistudio/360_Logo_-_Black_Text__PNG__a57518a5_a57518a5.png';

interface SidebarProps {
  activeTab: ModuleId;
  onSelectTab: (tab: ModuleId) => void;
  user: UserProfile;
  language: Language;
  onToggleLanguage: () => void;
  onLogout: () => void;
  mobileOpen: boolean;
  onCloseMobile: () => void;
}

const ICONS: Record<ModuleId, React.ComponentType<{ className?: string }>> = {
  dashboard: BarChart3,
  brands: Building2,
  clients: UserCheck,
  vendors: Store,
  tasks: ClipboardList,
  sales: TrendingUp,
  expenses: Receipt,
  journals: BookOpen,
  banking: Landmark,
  ledgers: BookMarked,
  reconciliation: Scale,
  attendance: CalendarClock,
  payroll: WalletCards,
  documents: FolderArchive,
  reports: FileSpreadsheet,
  history: History,
  users: Users,
  settings: Settings,
};

export function Sidebar({
  activeTab,
  onSelectTab,
  user,
  language,
  onToggleLanguage,
  onLogout,
  mobileOpen,
  onCloseMobile,
}: SidebarProps) {
  const sections: {
    key: 'core' | 'financial' | 'workforce' | 'admin';
    titleEn: string;
    titleSi: string;
  }[] = [
    { key: 'core', titleEn: 'Core Operations', titleSi: 'මූලික මෙහෙයුම්' },
    { key: 'financial', titleEn: 'Accounting & Finance', titleSi: 'ගිණුම්කරණය සහ මූල්‍ය' },
    { key: 'workforce', titleEn: 'Workforce & Payroll', titleSi: 'සේවක සහ වැටුප්' },
    { key: 'admin', titleEn: 'Audit & Control', titleSi: 'විගණනය සහ පාලනය' },
  ];

  return (
    <>
      {mobileOpen && (
        <div
          className="fixed inset-0 bg-slate-900/30 backdrop-blur-[1px] z-30 md:hidden no-print"
          onClick={onCloseMobile}
          aria-hidden="true"
        />
      )}

      <aside
        aria-label="Primary Navigation"
        className={`no-print fixed md:static inset-y-0 left-0 z-40 w-64 bg-white text-slate-700 border-r border-slate-200 flex flex-col shrink-0 transition-transform duration-200 ${
          mobileOpen ? 'translate-x-0' : '-translate-x-full md:translate-x-0'
        }`}
      >
        {/* Crisp White & Red Top Brand Header */}
        <div className="h-16 px-3.5 bg-white border-b border-red-100 flex items-center justify-between gap-2 shrink-0 relative">
          <div className="absolute top-0 left-0 right-0 h-0.5 bg-brand-600" aria-hidden="true" />
          <a
            href="/dashboard"
            onClick={(e) => {
              e.preventDefault();
              onSelectTab('dashboard');
            }}
            className="flex items-center justify-between gap-1.5 min-w-0 flex-1"
          >
            <div className="h-11 flex-1 min-w-0 overflow-hidden flex items-center justify-center">
              <img
                src={SYSTEM_WORDMARK_LOGO}
                alt="360 MANAGEMENT"
                className="w-full h-auto scale-[1.28] object-contain"
              />
            </div>
          </a>
          <button
            type="button"
            onClick={onCloseMobile}
            aria-label="Close navigation menu"
            className="md:hidden p-1.5 rounded-lg text-slate-500 hover:text-brand-600 hover:bg-red-50 cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Nav Sections */}
        <nav className="flex-1 overflow-y-auto custom-scrollbar px-3 py-4 space-y-5">
          {sections.map((sec) => {
            const items = (Object.values(MODULE_META) as typeof MODULE_META[ModuleId][]).filter(
              (m) => m.section === sec.key && hasModulePermission(user, m.id)
            );
            if (items.length === 0) return null;

            return (
              <div key={sec.key} className="space-y-1">
                <div className="px-3 text-[11px] font-bold uppercase tracking-wider text-slate-400 mb-1.5">
                  {language === 'si' ? sec.titleSi : sec.titleEn}
                </div>
                {items.map((item) => {
                  const Icon = ICONS[item.id];
                  const active = activeTab === item.id;
                  return (
                    <a
                      key={item.id}
                      href={`/${item.id}`}
                      aria-current={active ? 'page' : undefined}
                      onClick={(e) => {
                        e.preventDefault();
                        onSelectTab(item.id);
                        onCloseMobile();
                      }}
                      className={`w-full flex items-center gap-3 px-3 py-2 rounded-lg text-left text-sm font-medium transition-colors whitespace-nowrap cursor-pointer ${
                        active
                          ? 'bg-brand-600 text-white shadow-xs'
                          : 'text-slate-700 hover:text-brand-700 hover:bg-red-50/70'
                      }`}
                    >
                      <Icon className={`w-4 h-4 shrink-0 ${active ? 'text-white' : 'text-slate-400'}`} />
                      <span className="truncate">
                        {language === 'si' ? item.labelSi : item.labelEn}
                      </span>
                    </a>
                  );
                })}
              </div>
            );
          })}
        </nav>

        {/* Language Toggle & User Footer */}
        <div className="p-3 bg-slate-50/80 border-t border-slate-200 space-y-2.5 shrink-0">
          <button
            type="button"
            onClick={onToggleLanguage}
            className="w-full flex items-center justify-between px-3 py-2 rounded-lg bg-white hover:bg-red-50/50 border border-slate-200 hover:border-red-200 text-xs font-medium text-slate-700 transition-colors cursor-pointer"
          >
            <span className="flex items-center gap-2">
              <Languages className="w-3.5 h-3.5 text-brand-600" />
              <span>Language</span>
            </span>
            <span className="font-semibold text-brand-700">
              {language === 'en' ? 'EN / සිංහල' : 'සිංහල / EN'}
            </span>
          </button>

          <div className="flex items-center justify-between gap-2 px-1">
            <div className="flex items-center gap-2.5 min-w-0">
              <div className="w-8 h-8 rounded-lg bg-brand-50 border border-brand-200 text-brand-700 flex items-center justify-center font-bold text-xs shrink-0">
                {user.name.slice(0, 2).toUpperCase()}
              </div>
              <div className="min-w-0">
                <div className="text-xs font-semibold text-slate-900 truncate">{user.name}</div>
                <div className="text-[11px] text-slate-500 truncate capitalize">{user.role}</div>
              </div>
            </div>
            <button
              type="button"
              onClick={onLogout}
              aria-label="Sign out"
              title="Sign out"
              className="p-2 rounded-lg text-slate-500 hover:text-brand-600 hover:bg-red-50 transition-colors cursor-pointer shrink-0"
            >
              <LogOut className="w-4 h-4" />
            </button>
          </div>
        </div>
      </aside>
    </>
  );
}
