import React, { useEffect, useState } from 'react';
import { PoisePilotLogoMark } from '../PoisePilotLogoMark';
import { useT } from '../../i18n';

/**
 * The only AI setting: the PoisePilot API. Answers and transcription run on the
 * signed-in PoisePilot account's plan, through the PoisePilot backend. There are
 * no keys to add.
 */

interface PlanSummary {
    active: boolean;
    plan: string;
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

const api = () => (window as any).electronAPI?.poisepilotAccount;

function hoursText(seconds?: number): string {
    if (!seconds || seconds <= 0) return '0 min';
    const h = Math.floor(seconds / 3600);
    const m = Math.round((seconds % 3600) / 60);
    if (h === 0) return `${m} min`;
    return m ? `${h} h ${m} min` : `${h} h`;
}

function dateText(iso?: string): string {
    if (!iso) return '';
    const d = new Date(iso);
    return isNaN(d.getTime()) ? '' : d.toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' });
}

export const PoisePilotApiAccount: React.FC = () => {
    const t = useT();
    const [state, setState] = useState<AccountState | null>(null);
    const [waiting, setWaiting] = useState(false);
    const [error, setError] = useState('');

    useEffect(() => {
        let alive = true;
        api()?.get?.().then((s: AccountState) => { if (alive) setState(s); });
        api()?.refresh?.().then((s: AccountState) => { if (alive) setState(s); });
        const offChanged = api()?.onChanged?.((s: AccountState) => { setState(s); setWaiting(false); setError(''); });
        const offError = api()?.onError?.((m: string) => { setError(m); setWaiting(false); });
        return () => { alive = false; offChanged?.(); offError?.(); };
    }, []);

    const signIn = async () => {
        setError('');
        setWaiting(true);
        try { await api()?.signIn?.(); } catch { setWaiting(false); setError(t('Could not open the browser. Please try again.')); }
    };

    const plan = state?.plan;
    const total = plan?.secondsTotal || 0;
    const left = plan?.secondsLeft || 0;
    const pct = total > 0 ? Math.max(0, Math.min(100, (left / total) * 100)) : 0;

    return (
        <div className="space-y-6 animated fadeIn">
            <header>
                <h2 className="settings-heading text-text-primary mb-1">PoisePilot API</h2>
                <p className="text-xs text-text-secondary">{t('Answers and live transcription run on your PoisePilot plan. Nothing else to set up.')}</p>
            </header>

            <div className="bg-bg-card rounded-xl border border-border-subtle p-5 space-y-4">
                <div className="flex items-center gap-3">
                    <span className="w-10 h-10 rounded-xl bg-bg-item-surface flex items-center justify-center shrink-0">
                        <PoisePilotLogoMark size={22} />
                    </span>
                    <div className="min-w-0 flex-1">
                        <div className="text-sm font-medium text-text-primary">PoisePilot API</div>
                        <div className="text-xs text-text-secondary truncate">
                            {state === null ? t('Checking…') : state.signedIn ? state.email || t('Signed in') : t('Not signed in')}
                        </div>
                    </div>
                    {state?.signedIn ? (
                        <button
                            type="button"
                            className="shrink-0 px-3 py-1.5 rounded-full text-xs font-medium border border-border-subtle text-text-primary hover:bg-bg-item-surface"
                            onClick={() => api()?.signOut?.()}
                        >
                            {t('Sign out')}
                        </button>
                    ) : (
                        <button
                            type="button"
                            disabled={waiting}
                            className="shrink-0 px-4 py-2 rounded-full text-xs font-medium bg-text-primary text-bg-primary disabled:opacity-60"
                            onClick={signIn}
                        >
                            {waiting ? t('Waiting for the browser…') : t('Sign in')}
                        </button>
                    )}
                </div>

                {error && <p className="text-xs text-red-500">{error}</p>}
                {!state?.signedIn && state !== null && (
                    <p className="text-xs text-text-secondary">
                        {t('Sign in with your poisepilot.com account. Your browser opens, and you come back here signed in.')}
                    </p>
                )}

                {state?.signedIn && (
                    plan?.active ? (
                        <div className="space-y-3 pt-1">
                            <div className="flex items-baseline justify-between">
                                <span className="text-sm font-medium text-text-primary">{plan.planName || plan.plan}</span>
                                {plan.endsAt && (
                                    <span className="text-xs text-text-secondary">
                                        {plan.kind === 'monthly' ? t('Renews on') : t('Valid until')} {dateText(plan.endsAt)}
                                    </span>
                                )}
                            </div>
                            <div>
                                <div className="flex justify-between text-xs text-text-secondary mb-1">
                                    <span>{t('Meeting time left')}</span>
                                    <span className="text-text-primary">{hoursText(left)}</span>
                                </div>
                                <div className="h-1.5 rounded-full bg-bg-item-surface overflow-hidden">
                                    <div className="h-full rounded-full bg-[#6D4AFF]" style={{ width: `${pct}%` }} />
                                </div>
                            </div>
                            {typeof plan.aiLeft === 'number' && (
                                <div className="flex justify-between text-xs text-text-secondary">
                                    <span>{t('AI answers left')}</span>
                                    <span className="text-text-primary">{plan.aiLeft.toLocaleString()}</span>
                                </div>
                            )}
                            <div className="flex gap-2 pt-1">
                                <button type="button" className="px-3 py-1.5 rounded-full text-xs font-medium border border-border-subtle text-text-primary hover:bg-bg-item-surface" onClick={() => api()?.open?.('plans')}>
                                    {t('Add more time')}
                                </button>
                                <button type="button" className="px-3 py-1.5 rounded-full text-xs font-medium border border-border-subtle text-text-primary hover:bg-bg-item-surface" onClick={() => api()?.open?.('dashboard')}>
                                    {t('Manage plan')}
                                </button>
                            </div>
                        </div>
                    ) : (
                        <div className="flex items-center justify-between gap-3 pt-1">
                            <p className="text-xs text-text-secondary">{t('No active plan. Pick a plan to start getting answers in meetings.')}</p>
                            <button type="button" className="shrink-0 px-4 py-2 rounded-full text-xs font-medium bg-text-primary text-bg-primary" onClick={() => api()?.open?.('plans')}>
                                {t('See plans')}
                            </button>
                        </div>
                    )
                )}
            </div>
        </div>
    );
};

export default PoisePilotApiAccount;
