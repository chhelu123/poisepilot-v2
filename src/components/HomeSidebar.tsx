import React, { useEffect, useRef, useState, type ReactNode } from 'react';
import { Search, LayoutList, Sparkles, FileText, Settings, Eye, EyeOff, ChevronsUpDown, CreditCard, LogOut, Power, LogIn } from 'lucide-react';
import { useT } from '../i18n';
import { isMac } from '../utils/platformUtils';
import { PoisePilotLogoMark } from './PoisePilotLogoMark';
import { PoisePilotWordmark } from './PoisePilotWordmark';

/**
 * The home screen's left column, laid out like poisepilot-new's dashboard:
 * brand, Start session, navigation, screen-share status and the account card.
 */

interface PlanSummary {
    active: boolean;
    planName?: string;
    kind?: 'pass' | 'monthly';
    endsAt?: string;
    secondsLeft?: number;
    secondsTotal?: number;
    aiLeft?: number;
}

interface AccountState {
    signedIn: boolean;
    email: string;
    plan: PlanSummary | null;
}

interface HomeSidebarProps {
    isMeetingActive: boolean;
    isDetectable: boolean;
    onStart: () => void;
    onSearch: () => void;
    onSessions: () => void;
    sessionsActive: boolean;
    onAsk: () => void;
    askActive: boolean;
    onDocuments: () => void;
    documentsActive: boolean;
    onSettings: (tab?: string) => void;
    onToggleDetectable: () => void;
}

const accountApi = () => (window as any).electronAPI?.poisepilotAccount;

function hoursText(seconds?: number): string {
    if (!seconds || seconds <= 0) return '0 min';
    const h = Math.floor(seconds / 3600);
    const m = Math.round((seconds % 3600) / 60);
    if (h === 0) return `${m} min`;
    return m ? `${h} h ${m} min` : `${h} h`;
}

function useAccount(): AccountState | null {
    const [state, setState] = useState<AccountState | null>(null);
    useEffect(() => {
        let alive = true;
        accountApi()?.get?.().then((s: AccountState) => { if (alive) setState(s); }).catch(() => {});
        const off = accountApi()?.onChanged?.((s: AccountState) => setState(s));
        return () => { alive = false; off?.(); };
    }, []);
    return state;
}

const HomeSidebar: React.FC<HomeSidebarProps> = (p) => {
    const t = useT();
    const account = useAccount();
    const [menuOpen, setMenuOpen] = useState(false);
    const menuRef = useRef<HTMLDivElement>(null);

    useEffect(() => {
        const onDown = (e: MouseEvent) => { if (menuRef.current && !menuRef.current.contains(e.target as Node)) setMenuOpen(false); };
        document.addEventListener('mousedown', onDown);
        return () => document.removeEventListener('mousedown', onDown);
    }, []);

    const signedIn = !!account?.signedIn;
    const email = signedIn ? account!.email : '';
    const plan = account?.plan;
    const planLine = !signedIn ? t('Not signed in')
        : plan?.active ? `${plan.planName || t('Plan')} · ${hoursText(plan.secondsLeft)} ${t('left')}`
        : t('No active plan');
    const initials = (email.split('@')[0] || 'P').replace(/[^a-zA-Z]/g, '').slice(0, 2).toUpperCase() || 'P';

    const navItem = (o: { label: string; icon: ReactNode; active?: boolean; onClick: () => void; hint?: string }) => (
        <button
            key={o.label}
            onClick={o.onClick}
            className={`group w-full flex items-center gap-2.5 h-8 px-2.5 text-[13px] transition-colors ${
                o.active
                    ? 'bg-white text-gray-900 font-medium shadow-[0_1px_2px_rgba(16,16,24,0.06)] ring-1 ring-gray-200/80'
                    : 'text-gray-600 hover:bg-gray-200/50 hover:text-gray-900'
            }`}
        >
            <span className={o.active ? 'text-[#6D4AFF]' : 'text-gray-400 group-hover:text-gray-600'}>{o.icon}</span>
            <span className="flex-1 text-left truncate">{o.label}</span>
            {o.hint && <kbd className="font-sans text-[10.5px] text-gray-400 px-1.5 py-px border border-gray-200 bg-white/70">{o.hint}</kbd>}
        </button>
    );

    const menuButton = (label: string, icon: ReactNode, onClick: () => void, danger = false) => (
        <button
            onClick={() => { setMenuOpen(false); onClick(); }}
            className={`w-full text-left px-3.5 py-2 text-[13px] flex items-center gap-2.5 transition-colors ${danger ? 'text-red-600 hover:bg-red-50' : 'text-gray-700 hover:bg-gray-50'}`}
        >
            <span className={danger ? 'text-red-400' : 'text-gray-400'}>{icon}</span>
            <span>{label}</span>
        </button>
    );

    const total = plan?.secondsTotal || 0;
    const pct = total > 0 ? Math.max(0, Math.min(100, ((plan?.secondsLeft || 0) / total) * 100)) : 0;

    return (
        <aside className="relative z-[210] w-[232px] shrink-0 h-full flex flex-col bg-gray-50 border-r border-gray-200/80 select-none">
            {/* Drag region; on macOS it also clears the traffic lights. */}
            <div className={`${isMac ? 'h-11' : 'h-3'} shrink-0 drag-region`} />

            <div className="px-4 pb-4 flex items-center gap-2 text-gray-900">
                <PoisePilotLogoMark size={22} className="text-[#6D4AFF]" />
                <PoisePilotWordmark height={20} className="block" />
            </div>

            <div className="px-3 pb-3">
                {p.isMeetingActive ? (
                    <button
                        onClick={p.onStart}
                        className="w-full flex items-center justify-center gap-2 h-9 text-[13px] font-medium bg-emerald-50 text-emerald-700 ring-1 ring-emerald-200/70 hover:bg-emerald-100 transition-colors"
                    >
                        <span className="relative flex w-2 h-2">
                            <span className="absolute inline-flex h-full w-full rounded-full bg-emerald-400 opacity-75 animate-ping" />
                            <span className="relative inline-flex w-2 h-2 rounded-full bg-emerald-500" />
                        </span>
                        <span>{t('Session in progress')}</span>
                    </button>
                ) : (
                    <button
                        data-guide="start"
                        onClick={p.onStart}
                        className="w-full flex items-center justify-center gap-2 h-9 text-white bg-[#6D4AFF] hover:bg-[#5B3AE8] active:bg-[#2E1F6B] transition-colors"
                    >
                        <PoisePilotLogoMark size={16} className="text-white" />
                        <span className="pp-mono text-[12px] uppercase tracking-[0.14em]">{t('Start session')}</span>
                    </button>
                )}
            </div>

            <nav className="px-3 flex flex-col gap-0.5">
                {navItem({ label: t('Search sessions'), icon: <Search size={15} />, onClick: p.onSearch, hint: isMac ? '\u2318K' : 'Ctrl K' })}
                {navItem({ label: t('Sessions'), icon: <LayoutList size={15} />, active: p.sessionsActive, onClick: p.onSessions })}
                {navItem({ label: t('Ask AI'), icon: <Sparkles size={15} />, active: p.askActive, onClick: p.onAsk })}
                {navItem({ label: t('Documents'), icon: <FileText size={15} />, active: p.documentsActive, onClick: p.onDocuments })}
                {navItem({ label: t('Settings'), icon: <Settings size={15} />, onClick: () => p.onSettings() })}
            </nav>

            <div className="flex-1" />

            <div className="px-3 pb-2">
                <button
                    onClick={p.onToggleDetectable}
                    className="w-full flex items-center gap-2.5 h-8 px-2.5 text-xs text-gray-500 hover:bg-gray-200/50 hover:text-gray-800 transition-colors"
                >
                    {p.isDetectable ? <Eye size={14} className="text-gray-400" /> : <EyeOff size={14} className="text-[#6D4AFF]" />}
                    <span className="truncate">{p.isDetectable ? t('Visible to screen share') : t('Hidden from screen share')}</span>
                </button>
            </div>

            <div className="relative px-3 pb-3 pt-2 border-t border-gray-200/80" ref={menuRef}>
                <button
                    onClick={() => setMenuOpen((o) => !o)}
                    className="w-full flex items-center gap-2.5 p-1.5 hover:bg-gray-200/50 transition-colors text-left"
                >
                    <div className="w-7 h-7 shrink-0 bg-[#6D4AFF] flex items-center justify-center text-white text-[11px] font-semibold">{initials}</div>
                    <div className="min-w-0 flex-1">
                        <p className="text-[13px] font-medium text-gray-900 truncate leading-tight m-0" title={email || undefined}>{email || t('PoisePilot account')}</p>
                        <p className={`text-[11px] truncate leading-tight mt-0.5 mb-0 ${signedIn && !plan?.active ? 'text-amber-600' : 'text-gray-500'}`}>{planLine}</p>
                    </div>
                    <ChevronsUpDown size={14} className="text-gray-400 shrink-0" />
                </button>

                {menuOpen && (
                    <div className="absolute bottom-full left-3 right-3 mb-2 bg-white border border-gray-200 shadow-[0_12px_32px_-8px_rgba(16,16,24,0.18)] overflow-hidden z-50">
                        {signedIn && (
                            <div className="px-3.5 py-3 border-b border-gray-100 space-y-1">
                                <p className="text-[11px] text-gray-500 m-0">{t('Signed in as')}</p>
                                <p className="text-[13px] font-medium text-gray-900 truncate m-0" title={email}>{email}</p>
                                {plan?.active && (
                                    <div className="pt-1 space-y-1.5">
                                        <div className="text-[12px] font-medium text-gray-800">{plan.planName}</div>
                                        <div className="h-1.5 bg-gray-100 overflow-hidden"><div className="h-full bg-[#6D4AFF]" style={{ width: `${pct}%` }} /></div>
                                        <p className="text-[11px] text-gray-500 m-0">{hoursText(plan.secondsLeft)} {t('of meetings')} · {plan.aiLeft ?? 0} {t('AI answers left')}</p>
                                    </div>
                                )}
                            </div>
                        )}
                        <div className="py-1.5">
                            {signedIn
                                ? menuButton(t('Account & plan'), <CreditCard size={15} />, () => p.onSettings('plans'))
                                : menuButton(t('Sign in'), <LogIn size={15} />, () => { void accountApi()?.signIn?.(); })}
                            {menuButton(plan?.active ? t('Get more hours') : t('Choose a plan'), <Sparkles size={15} />, () => { void accountApi()?.open?.('plans'); })}
                            {menuButton(t('Settings'), <Settings size={15} />, () => p.onSettings())}
                        </div>
                        <div className="border-t border-gray-100 py-1.5">
                            {signedIn && menuButton(t('Sign out'), <LogOut size={15} />, () => { void accountApi()?.signOut?.(); })}
                            {menuButton(t('Quit PoisePilot'), <Power size={15} />, () => { void (window as any).electronAPI?.quitApp?.(); }, true)}
                        </div>
                    </div>
                )}
            </div>
        </aside>
    );
};

export default HomeSidebar;
