import React, { useState, useEffect, useRef, useCallback } from 'react';
import { useT } from '../i18n';
import { FileText, ToggleLeft, ToggleRight, Search, Calendar, Globe, Clock, ChevronRight, LayoutGrid, RefreshCw, Eye, EyeOff, Ghost, MonitorOff, Plus, Mail, Link as LinkIcon, ChevronDown, Bell, DownloadCloud, CheckCircle, AlertCircle, User, Sparkles, ArrowUpRight } from 'lucide-react';
import { ProfileIntelligenceIcon } from './ProfileIntelligenceIcon';
import { PoisePilotWordmark } from './PoisePilotWordmark';
import HomeSidebar from './HomeSidebar';
import mainui from "../UI_comp/mainui.png";
import AssistToday from './assist/AssistToday';
import type { AssistEvent } from '../types/assist';
import { useToggleInit } from './settings/useToggleInit';
import { noteUpcomingEvents, warmCalendarSnapshot } from '../lib/calendarSnapshot.mjs';
import { plainMeetingTitle } from '../lib/codingAnswer.mjs';
import MeetingDetails from './MeetingDetails';
import TopSearchPill from './TopSearchPill';
import GlobalChatOverlay from './GlobalChatOverlay';
import DocumentsView from './DocumentsView';
import { motion, AnimatePresence, useReducedMotion, type TargetAndTransition, type Variants } from 'framer-motion';
import './LauncherCta.css';
import { analytics } from '../lib/analytics/analytics.service'; // Added analytics import
import { useShortcuts } from '../hooks/useShortcuts';
import { useResolvedTheme } from '../hooks/useResolvedTheme';
import { isMac } from '../utils/platformUtils';
import { APP_FEATURE_VERSION } from '../utils/appVersion';
import WindowControls from './WindowControls';
import { LiquidGlassBadge } from '../ui-components/LiquidGlassBadge';
import { emitOrchestratorEvent, setUserState as setOrchestratorUserState } from './onboarding/OrchestratedToasterHost';

interface Meeting {
    id: string;
    title: string;
    date: string;
    duration: string;
    summary: string;
    detailedSummary?: {
        actionItems: string[];
        keyPoints: string[];
    };
    transcript?: Array<{
        speaker: string;
        text: string;
        timestamp: number;
    }>;
    usage?: Array<{
        type: 'assist' | 'followup' | 'chat' | 'followup_questions';
        timestamp: number;
        question?: string;
        answer?: string;
        items?: string[];
    }>;
    active?: boolean; // UI state
    time?: string; // Optional for compatibility
}

/**
 * Something outside the Launcher asking it to open its search bar or a meeting
 * (Settings › About). A new `seq` is a new request, so asking twice works.
 */
export type LauncherRequest =
    | { kind: 'search'; seq: number }
    // The first-run guide's step 8 (Start PoisePilot again): back to Home.
    | { kind: 'home'; seq: number }
    | { kind: 'meeting'; id: string; seq: number }
    // The calendar reminder's "Running late" (main: assist/reminderDraftWindow):
    // back to the list, with that event's draft open.
    | { kind: 'reminder-draft'; event: AssistEvent; draftKind: 'running_late' | 'no_show' | 'reschedule'; seq: number };

interface LauncherProps {
    request?: LauncherRequest | null;
    onStartMeeting: () => void;
    onOpenSettings: (tab?: string) => void;
    onOpenProfile?: () => void;
    onOpenModes?: () => void;
    onPageChange?: (isMain: boolean) => void;
    ollamaPullStatus?: 'idle' | 'downloading' | 'complete' | 'failed';
    ollamaPullPercent?: number;
    ollamaPullMessage?: string;
}

// Helper to format date groups
const getGroupLabel = (dateStr: string) => {
    if (dateStr === "Today") return "Today"; // Backward compatibility

    const date = new Date(dateStr);
    const now = new Date();
    const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
    const yesterday = new Date(today);
    yesterday.setDate(yesterday.getDate() - 1);

    const checkDate = new Date(date.getFullYear(), date.getMonth(), date.getDate());

    if (checkDate.getTime() === today.getTime()) return "Today";
    if (checkDate.getTime() === yesterday.getTime()) return "Yesterday";

    return date.toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' });
};

// Helper to format time (e.g. 3:14pm)
const formatTime = (dateStr: string) => {
    if (dateStr === "Today") return "Just now"; // Legacy
    const date = new Date(dateStr);
    return date.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit', hour12: true }).toLowerCase();
};

const Launcher: React.FC<LauncherProps> = ({ request, onStartMeeting, onOpenSettings, onPageChange, ollamaPullStatus = 'idle', ollamaPullPercent = 0, ollamaPullMessage = '' }) => {
    const t = useT();
    const [meetings, setMeetings] = useState<Meeting[]>([]);
    // The review card waits for a few real meetings (stageCatalog's
    // REVIEW_PROMPT_MIN_MEETINGS). The seeded demo meeting is not one; the
    // list holds the latest 50, plenty for a threshold of five.
    useEffect(() => {
        setOrchestratorUserState({
            savedMeetingCount: meetings.filter((m) => m.id !== 'demo-meeting').length,
        });
    }, [meetings]);
    const [isDetectable, setIsDetectable] = useState(false);
    // The minute poll below is set up once: it reads the current value here.
    const isDetectableRef = useRef(isDetectable);
    isDetectableRef.current = isDetectable;
    const [isMeetingActive, setIsMeetingActive] = useState(false);
    const [selectedMeeting, setSelectedMeeting] = useState<Meeting | null>(null);
    // The notes page's "ask about this meeting" chat is open. See the details
    // panel's z-index below.
    const [meetingChatOpen, setMeetingChatOpen] = useState(false);
    const [upcomingEvents, setUpcomingEvents] = useState<any[]>([]);
    // The first calendar fetch has answered. Until then the calendar card shows
    // skeletons, not "No upcoming events", which would flash on every launch.
    const [eventsLoaded, setEventsLoaded] = useState(false);
    const [isCalendarConnected, setIsCalendarConnected] = useState(false);
    const [isRefreshing, setIsRefreshing] = useState(false);
    // The corner toast: the calendar refresh, or #630's mirror notices:
    // "hidden while your screen was mirrored", told once the mirror ends, and
    // "your screen is mirrored", when the user shows PoisePilot during one.
    const [notification, setNotification] = useState<'refreshed' | 'shown-after-mirror' | 'shown-while-mirrored' | null>(null);
    useEffect(() => {
        let timer: ReturnType<typeof setTimeout> | null = null;
        const off = window.electronAPI?.onMirrorNotice?.((kind) => {
            setNotification(kind);
            if (timer) clearTimeout(timer);
            timer = setTimeout(() => setNotification((n) => (n === kind ? null : n)), 8000);
        });
        return () => { off?.(); if (timer) clearTimeout(timer); };
    }, []);

    // Global search state (for AI chat overlay)
    const [isGlobalChatOpen, setIsGlobalChatOpen] = useState(false);
    const [isDocumentsOpen, setIsDocumentsOpen] = useState(false);
    const [submittedGlobalQuery, setSubmittedGlobalQuery] = useState('');

    const [showModesOnboarding, setShowModesOnboarding] = useState(false);
    const [showProfileOnboarding, setShowProfileOnboarding] = useState(false);
    const [launchCount, setLaunchCount] = useState<number>(0);
    // StrictMode-safe guard for mount-only side-effects: the dev build
    // intentionally double-invokes effects to surface this class of bug.
    const mountedOnceRef = useRef<boolean>(false);

    const fetchMeetings = () => {
        if (window.electronAPI && window.electronAPI.getRecentMeetings) {
            window.electronAPI.getRecentMeetings().then(setMeetings).catch(err => console.error("Failed to fetch meetings:", err));
        }
    };

    const fetchEvents = () => {
        if (window.electronAPI && window.electronAPI.getUpcomingEvents) {
            window.electronAPI.getUpcomingEvents()
                .then((list) => { setUpcomingEvents(list); noteUpcomingEvents(list); })
                .catch(err => console.error("Failed to fetch events:", err))
                .finally(() => setEventsLoaded(true));
        }
    }

    const handleRefresh = async () => {
        setIsRefreshing(true);
        analytics.trackCommandExecuted('refresh_calendar');
        try {
            if (window.electronAPI && window.electronAPI.calendarRefresh) {
                setNotification('refreshed');
                await window.electronAPI.calendarRefresh();
                fetchEvents();
                fetchMeetings();
                setTimeout(() => {
                    setNotification((n) => (n === 'refreshed' ? null : n));
                }, 3000);
            } else {
                console.warn("electronAPI.calendarRefresh not found");
            }
        } catch (e) {
            console.error("Refresh failed in handleRefresh:", e);
        } finally {
            // Ensure distinct feedback provided (min 500ms spin)
            setTimeout(() => setIsRefreshing(false), 500);
        }
    };

    // Keybinds
    const { isShortcutPressed, shortcuts } = useShortcuts();
    const isLight = useResolvedTheme() === 'light';
    useEffect(() => {
        let mounted = true;
        console.log("Launcher mounted");

        // StrictMode guard: React 18 dev mode runs effects (mount→unmount→mount)
        // so non-idempotent side-effects (localStorage writes, IPC round-trips,
        // counters) must be gated. `mountedOnceRef` survives the second mount.
        if (mountedOnceRef.current) {
            // Second StrictMode mount — keep subscriptions fresh, skip writes.
        } else {
            mountedOnceRef.current = true;

            // Track launch count for showing the "What's New" pill
            const storedCount = localStorage.getItem('poisepilot_launch_count_v2.7');
            const currentCount = storedCount ? parseInt(storedCount, 10) : 0;
            const newCount = currentCount + 1;
            localStorage.setItem('poisepilot_launch_count_v2.7', newCount.toString());
            if (mounted) {
                setLaunchCount(newCount);
            }
            // Seed demo data if needed (safe to call always — runs ONCE on mount)
            if (window.electronAPI && window.electronAPI.seedDemo) {
                window.electronAPI.seedDemo().catch(err => console.error("Failed to seed demo:", err));
            }

            // Onboarding state — push to orchestrator. The orchestrator handles
            // sequencing and timing; Launcher no longer auto-shows popovers.
            const hasSeenModesOnboarding = localStorage.getItem('poisepilot_seen_modes_onboarding_v5');
            const hasSeenProfileOnboarding = localStorage.getItem('poisepilot_seen_profile_onboarding_v1');
            setOrchestratorUserState({
                seenModesOnboarding: hasSeenModesOnboarding === 'true',
                seenProfileOnboarding: hasSeenProfileOnboarding === 'true',
            });
        }

        // Sync initial undetectable state
        if (window.electronAPI?.getUndetectable) {
            window.electronAPI.getUndetectable().then((undetectable) => {
                if (mounted) {
                    setIsDetectable(!undetectable);
                    analytics.setUndetectable(undetectable);
                }
            });
        }

        // Listen for undetectable changes
        let removeUndetectableListener: (() => void) | undefined;
        if (window.electronAPI?.onUndetectableChanged) {
            removeUndetectableListener = window.electronAPI.onUndetectableChanged((undetectable) => {
                if (mounted) {
                    setIsDetectable(!undetectable);
                    analytics.setUndetectable(undetectable);
                }
            });
        }

        fetchMeetings();
        fetchEvents();

        // Sync initial meeting active state — guarded so unmounted component isn't written to
        if (window.electronAPI?.getMeetingActive) {
            window.electronAPI.getMeetingActive()
                .then((active) => { if (mounted) setIsMeetingActive(active); })
                .catch(() => {});
        }

        // Listen for meeting state changes (e.g. meeting started/ended from overlay)
        let removeMeetingStateListener: (() => void) | undefined;
        if (window.electronAPI?.onMeetingStateChanged) {
            removeMeetingStateListener = window.electronAPI.onMeetingStateChanged(({ isActive }) => {
                setIsMeetingActive(isActive);
                emitOrchestratorEvent({ type: 'meeting:state', isActive });
            });
        }

        // Listen for background updates (e.g. after meeting processing finishes)
        const removeMeetingsListener = window.electronAPI.onMeetingsUpdated(() => {
            console.log("Received meetings-updated event");
            fetchMeetings();
        });

        // Simple polling for events every minute (stealth-gated: no calendar egress while undetectable)
        // Through the ref: this effect runs once, and `isDetectable` here would
        // stay the first render's false forever (the poll never ran).
        const interval = setInterval(() => { if (isDetectableRef.current) fetchEvents(); }, 60000);

        // Orchestrator: foreground/background tracking via window blur/focus.
        // On macOS Cmd+H and Cmd+Tab the BrowserWindow fires 'blur'/'focus'
        // (mapped to window blur/focus in renderer).
        const onFocus = () => emitOrchestratorEvent({ type: 'foreground:change', isForeground: true });
        const onBlur  = () => emitOrchestratorEvent({ type: 'foreground:change', isForeground: false });
        window.addEventListener('focus', onFocus);
        window.addEventListener('blur', onBlur);

        // Orchestrator: usage-time accumulator. Tick every 30s while launcher
        // is mounted and the window is foregrounded.
        //
        // This gate samples document.hasFocus() rather than
        // document.visibilityState. The launcher window is created with
        // `backgroundThrottling: false` (see WindowHelper.createWindow and the
        // boot-reveal bug it fixes), and that option makes the Page Visibility
        // API report this window as 'visible' even while it is hidden — so a
        // visibilityState gate here would accrue usage time for a launcher the
        // user has Cmd+H'd or covered behind another window.
        //
        // hasFocus() is sampled at tick time rather than tracked through the
        // focus/blur handlers above, so there is no seeded-state or missed-event
        // window to get out of sync: it is the ground truth those events report.
        //
        // KNOWN NARROWING, deliberate: this is stricter than the old gate. A
        // launcher that is on screen and being read, but does not hold keyboard
        // focus, no longer accrues usage time — where visibilityState would have
        // counted it. Under `backgroundThrottling: false` there is no renderer-
        // side signal left that distinguishes "on screen but unfocused" from
        // "hidden", and under-counting an unfocused window is the safer error
        // for this counter than billing time for a hidden one.
        const usageTimer = setInterval(() => {
            if (document.hasFocus()) {
                emitOrchestratorEvent({ type: 'usage:tick', deltaMs: 30_000 });
            }
        }, 30_000);

        return () => {
            mounted = false;
            if (removeMeetingsListener) removeMeetingsListener();
            if (removeUndetectableListener) removeUndetectableListener();
            if (removeMeetingStateListener) removeMeetingStateListener();
            clearInterval(interval);
            window.removeEventListener('focus', onFocus);
            window.removeEventListener('blur', onBlur);
            clearInterval(usageTimer);
        };
    // eslint-disable-next-line react-hooks/exhaustive-deps
    }, []); // Mount-only: stable setup that must run exactly once

    // The card follows the connection wherever it changes: a disconnect in
    // Settings › Calendar puts "Link your calendar" back, a connect there shows
    // the linked card. Its meetings go with a disconnect at once.
    useEffect(() => window.electronAPI?.onCalendarConnectionChanged?.((connected) => {
        setIsCalendarConnected(connected);
        if (connected) fetchEvents(); else setUpcomingEvents([]);
        void warmCalendarSnapshot(window.electronAPI);
    // eslint-disable-next-line react-hooks/exhaustive-deps
    }), []);

    // Settings › Calendar opens from calendarSnapshot instead of fetching: fill
    // it in the background once startup has settled (the minute poll above then
    // keeps its meetings current).
    useEffect(() => {
        const timer = window.setTimeout(() => { void warmCalendarSnapshot(window.electronAPI); }, 2000);
        return () => window.clearTimeout(timer);
    }, []);

    // Separate effect for keyboard listener — re-registers when isShortcutPressed changes
    useEffect(() => {
        const handleKeyDown = (e: KeyboardEvent) => {
            if (isShortcutPressed(e, 'toggleVisibility')) {
                e.preventDefault();
                window.electronAPI.toggleWindow();
            } else if (isShortcutPressed(e, 'moveWindowUp')) {
                e.preventDefault();
                window.electronAPI.moveWindowUp?.();
            } else if (isShortcutPressed(e, 'moveWindowDown')) {
                e.preventDefault();
                window.electronAPI.moveWindowDown?.();
            } else if (isShortcutPressed(e, 'moveWindowLeft')) {
                e.preventDefault();
                window.electronAPI.moveWindowLeft?.();
            } else if (isShortcutPressed(e, 'moveWindowRight')) {
                e.preventDefault();
                window.electronAPI.moveWindowRight?.();
            }
        };
        window.addEventListener('keydown', handleKeyDown);
        return () => {
            window.removeEventListener('keydown', handleKeyDown);
        };
    }, [isShortcutPressed]);

    // Declared above the `!window.electronAPI` early return below — a hook after
    // that guard would break the rules of hooks on the error path.
    const detectableToggleInit = useToggleInit();

    // Upcoming meetings (in-progress up to 5 min ago, or any future event in the API's 7-day
    // window), sorted soonest-first. Cap at 3 for the right-side calendar card peek stack.
    const upcomingMeetings = upcomingEvents
        .filter(e => new Date(e.startTime).getTime() - Date.now() > -5 * 60000)
        .sort((a, b) => new Date(a.startTime).getTime() - new Date(b.startTime).getTime());
    const visibleMeetings = upcomingMeetings.slice(0, 3);
    const nextMeeting = visibleMeetings[0];
    const moreMeetingsCount = Math.max(0, upcomingMeetings.length - visibleMeetings.length);

    const toggleDetectable = () => {
        const newState = !isDetectable;
        setIsDetectable(newState);
        window.electronAPI?.setUndetectable(!newState); // Note: setUndetectable takes the *undetectable* state, which is inverse of *detectable*
        analytics.trackModeSelected(newState ? 'launcher' : 'undetectable'); // If visible (detectable), mode is normal/launcher. If not detectable, mode is undetectable.
    };

    // Group meetings
    const groupedMeetings = meetings.reduce((acc, meeting) => {
        const label = getGroupLabel(meeting.date);
        if (!acc[label]) acc[label] = [];
        acc[label].push(meeting);
        return acc;
    }, {} as Record<string, Meeting[]>);

    // Group order (Today, Yesterday, then others sorted new to old is implicit via API return order ideally, 
    // but JS object key order isn't guaranteed. We can use a Map or just known keys.)
    // Simple sort for keys:
    const sortedGroups = Object.keys(groupedMeetings).sort((a, b) => {
        if (a === 'Today') return -1;
        if (b === 'Today') return 1;
        if (a === 'Yesterday') return -1;
        if (b === 'Yesterday') return 1;
        // Approximation for others: parse date
        return new Date(b).getTime() - new Date(a).getTime();
    });


    // A transcript moment to open the selected meeting at (a "Search past
    // meetings" hit). Cleared by any other navigation so a later open starts on
    // the summary as usual.
    const [selectedMomentMs, setSelectedMomentMs] = useState<number | null>(null);

    // Notify parent if we are on the main launcher list view; also feed the
    // orchestrator's homepage-mounted clock.
    useEffect(() => {
        const isMain = !selectedMeeting && !isGlobalChatOpen;
        if (onPageChange) onPageChange(isMain);
        if (isMain) {
            emitOrchestratorEvent({ type: 'launcher:mounted' });
        } else {
            emitOrchestratorEvent({ type: 'launcher:unmounted' });
        }
        // Cleanup on unmount: ensure unmount is fired
        return () => emitOrchestratorEvent({ type: 'launcher:unmounted' });
    }, [selectedMeeting, isGlobalChatOpen, onPageChange]);

    const handleOpenMeeting = async (meeting: Meeting) => {
        setSelectedMomentMs(null);
        console.log("[Launcher] Opening meeting:", meeting.id);
        analytics.trackCommandExecuted('open_meeting_details');

        // Fetch full meeting details including transcript and usage
        if (window.electronAPI && window.electronAPI.getMeetingDetails) {
            try {
                console.log("[Launcher] Fetching full meeting details...");
                const fullMeeting = await window.electronAPI.getMeetingDetails(meeting.id);
                console.log("[Launcher] Got meeting details:", fullMeeting);
                console.log("[Launcher] Transcript count:", fullMeeting?.transcript?.length);
                console.log("[Launcher] Usage count:", fullMeeting?.usage?.length);
                if (fullMeeting) {
                    setSelectedMeeting(fullMeeting);
                    return;
                }
            } catch (err) {
                console.error("[Launcher] Failed to fetch meeting details:", err);
            }
        } else {
            console.warn("[Launcher] getMeetingDetails not available on electronAPI");
        }
        // Fallback to list-view data if fetch fails
        setSelectedMeeting(meeting);
    };

    // The global chat sits over the notes and closes on the same Esc press.
    // Stable identity: MeetingDetails re-subscribes its Esc listener whenever
    // onBack changes, which was every Launcher render.
    const handleBack = useCallback(() => {
        if (isGlobalChatOpen) return;
        setSelectedMeeting(null);
        setSelectedMomentMs(null);
    }, [isGlobalChatOpen]);
    // Open a search hit BY ID at the moment it was said. The hit may be older than
    // the 50 meetings this list holds, so it is fetched directly rather than looked
    // up in `meetings`. Returns false when it cannot be opened (caller falls back).
    const openMeetingAtMoment = async (meetingId: string, momentMs?: number): Promise<boolean> => {
        try {
            const full = await window.electronAPI?.getMeetingDetails?.(meetingId);
            if (!full) return false;
            setSelectedMomentMs(typeof momentMs === 'number' ? momentMs : null);
            setSelectedMeeting(full);
            return true;
        } catch {
            return false;
        }
    };

    // Requests from outside (Settings › About). A meeting is fetched by id, as a
    // search hit is; one that no longer exists (the demo meeting deleted, say)
    // leaves the Launcher where it is.
    const [searchOpenRequest, setSearchOpenRequest] = useState(0);
    const [reminderDraftRequest, setReminderDraftRequest] = useState<{ event: AssistEvent; kind: 'running_late' | 'no_show' | 'reschedule'; seq: number } | null>(null);
    const handledRequest = useRef(request?.seq ?? 0);
    useEffect(() => {
        if (!request || request.seq === handledRequest.current) return;
        handledRequest.current = request.seq;
        if (request.kind === 'search') setSearchOpenRequest(request.seq);
        else if (request.kind === 'home') {
            setSelectedMeeting(null);
            setSelectedMomentMs(null);
            setIsGlobalChatOpen(false);
        }
        else if (request.kind === 'reminder-draft') {
            setSelectedMeeting(null);
            setSelectedMomentMs(null);
            setIsGlobalChatOpen(false);
            setReminderDraftRequest({ event: request.event, kind: request.draftKind, seq: request.seq });
        }
        else void openMeetingAtMoment(request.id);
        // openMeetingAtMoment only reads setters and the IPC bridge.
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [request]);

    // Helper to format duration to mm:ss or mmm:ss
    // Helper to format duration to mm:ss or mmm:ss
    const formatDurationPill = (durationStr: string) => {
        if (!durationStr) return "00:00";

        // Check if it's already in colon format (e.g. "5:30", "105:20")
        if (durationStr.includes(':')) {
            const parts = durationStr.split(':');
            const mins = parts[0];
            const secs = parts[1] || "00";

            // Allow 3 digits for mins if >= 100, otherwise pad to 2
            const formattedMins = mins.length >= 3 ? mins : mins.padStart(2, '0');
            return `${formattedMins}:${secs}`;
        }

        // Fallback for "X min" format (legacy)
        const minutes = parseInt(durationStr.replace('min', '').trim()) || 0;
        const mm = minutes.toString().padStart(2, '0');
        return `${mm}:00`;
    };

    // ── List ⇄ meeting-notes navigation transition ─────────────────────────────
    // Cover/uncover model: the details panel is ALWAYS the upper layer (z-20) and
    // the list is ALWAYS the lower layer (z-10). The list never moves laterally,
    // it only recedes by scaling *up* past the clip box. Scaling up (rather than
    // the usual iOS scale down) is deliberate: the container clips the overflow,
    // so no edge of the window is ever uncovered mid-transition — important
    // because this is a transparent Electron surface where an uncovered edge is a
    // hole to the desktop, not a background colour.
    //
    // Because direction is decided by *which layer mounts*, not by which meeting
    // is selected, handleOpenMeeting / handleBack both produce the
    // correct motion with no direction state to keep in sync.
    //
    // The details layer is split in two, and that split is the whole reason this
    // reads as smooth. Fading one combined panel from opacity 0 meant the list
    // stayed legible *through* the notes for the length of the fade — you read
    // two documents stacked on each other, gradient promo card and all. Instead:
    //
    //   1. a veil painted in the meeting-notes grey covers the list first, fast.
    //      A flat colour fading over content reads as a surface arriving; it has
    //      no text of its own to ghost against.
    //   2. the notes content settles onto that already-opaque surface. Because
    //      MeetingDetails' own root is painted the SAME grey, fading the content
    //      only ever fades the *text* — the background never flickers, and the
    //      20px the content travels only ever uncovers more of the same colour.
    const prefersReducedMotion = useReducedMotion();
    // iOS/Ionic panel curve — strong ease-out, no overshoot. Used for the parts
    // that are mechanical rather than expressive: the veil landing and lifting.
    const NAV_EASE: [number, number, number, number] = [0.32, 0.72, 0, 1];

    // Apple states its springs as duration + bounce rather than stiffness and
    // damping, and this is the reason the motion reads as an object settling
    // rather than a value being tweened: a spring decelerates asymmetrically and
    // keeps a trace of momentum right at the end, where a bezier simply stops.
    // Bounce stays near zero — a full-window surface that overshoots reads as
    // sloppy, not playful. What is wanted is the settle, not the wobble.
    const SETTLE = { type: 'spring' as const, duration: 0.62, bounce: 0.05 };
    // Leaving is the system getting out of the way, so it is quicker and has no
    // bounce at all.
    const RELEASE = { type: 'spring' as const, duration: 0.46, bounce: 0 };

    // Exactly the token MeetingDetails paints its own root with. If these two
    // ever disagree the seam becomes visible as a tint shift mid-transition.
    const NOTES_SURFACE = isLight ? 'bg-bg-secondary' : 'bg-bg-elevated';

    // Nothing visual — this only carries the variant labels down to the two
    // layers below and takes the panel out of the hit-testing path on the way out.
    const panelVariants: Variants = {
        hidden: {},
        shown: {},
        gone: { pointerEvents: 'none' },
    };

    // The grey. Deliberately NOT slowed along with everything else: it is the
    // mechanical half of the transition, and it is also the thing standing
    // between the notes and the list. It reaches full opacity around 160ms, and
    // every frame after that the list is completely hidden — so time spent
    // beyond this point would be spent on something nobody can see, while time
    // added *before* it would put the list back underneath the notes text.
    const veilVariants: Variants = prefersReducedMotion
        ? {
            hidden: { opacity: 0 },
            shown: { opacity: 1, transition: { duration: 0.16, ease: 'linear' } },
            gone: { opacity: 0, transition: { duration: 0.16, ease: 'linear' } },
        }
        : {
            hidden: { opacity: 0 },
            shown: { opacity: 1, transition: { duration: 0.16, ease: 'easeOut' } },
            // Lingers well past the text, then lifts. Leaving in the other order
            // would flash the list behind still-legible notes.
            gone: { opacity: 0, transition: { duration: 0.3, ease: NAV_EASE, delay: 0.18 } },
        };

    // The notes. This is where the length lives — the part worth watching.
    //
    // The delay is tuned to one invariant, verified frame by frame: content must
    // never be legible while the list still is. Whenever content opacity is above
    // ~0.05, veil opacity is already above ~0.97.
    //
    // The scale is what separates this from a slide. Coming forward from 0.985
    // while travelling the last 28px reads as the page arriving in depth rather
    // than sliding along a rail; at full size the difference is a couple of
    // pixels of text, which is exactly the amount you feel without seeing.
    const contentVariants: Variants = prefersReducedMotion
        ? {
            hidden: { opacity: 0 },
            shown: { opacity: 1, transition: { duration: 0.16, ease: 'linear', delay: 0.06 } },
            gone: { opacity: 0, transition: { duration: 0.14, ease: 'linear' } },
        }
        : {
            hidden: { opacity: 0, transform: 'translateX(28px) scale(0.985)' },
            shown: {
                opacity: 1,
                transform: 'translateX(0px) scale(1)',
                transition: {
                    opacity: { duration: 0.34, ease: 'easeOut', delay: 0.15 },
                    transform: SETTLE,
                },
            },
            gone: {
                opacity: 0,
                transform: 'translateX(22px) scale(0.99)',
                transition: {
                    opacity: { duration: 0.18, ease: 'easeOut' },
                    transform: RELEASE,
                },
            },
        };

    // The list keeps opacity 1 throughout — it is covered by an opaque surface,
    // so cross-dissolving it too would only muddy the blend. It recedes a little
    // further than before (4.5%) and on the same spring as the notes, so coming
    // back the two halves settle as one movement rather than two.
    //
    // Under reduced motion it still needs *something* to animate even though it
    // must not move: AnimatePresence drops an exiting child as soon as its exit
    // animation finishes, and an empty target finishes on the first frame —
    // measured, the list unmounted at 3ms and the veil then faded in over bare
    // background. The 0.999 is imperceptible and holds the layer for the fade.
    const listRecede: TargetAndTransition = prefersReducedMotion
        ? { opacity: 0.999, transition: { duration: 0.16, ease: 'linear' } }
        : { transform: 'scale(1.045)', transition: RELEASE };
    const listSettle: TargetAndTransition = prefersReducedMotion
        ? { opacity: 1, transition: { duration: 0.16, ease: 'linear' } }
        : { transform: 'scale(1)', transition: SETTLE };

    // After every hook: an early return above them would change the hook count between renders.
    if (!window.electronAPI) {
        return <div className="text-white p-10">Error: Electron API not initialized. Check preload script.</div>;
    }

    return (
        <div className="pp-home h-full w-full flex bg-white text-gray-900 font-sans overflow-hidden selection:bg-[#6D4AFF]/20">
            <HomeSidebar
                isMeetingActive={isMeetingActive}
                isDetectable={isDetectable}
                onStart={() => {
                    if (isMeetingActive) {
                        window.electronAPI?.setWindowMode?.('overlay', true);
                        analytics.trackCommandExecuted('resume_meeting_from_launcher');
                    } else {
                        emitOrchestratorEvent({ type: 'turn:done', surface: 'meeting' });
                        onStartMeeting();
                        analytics.trackCommandExecuted('start_poisepilot_cta');
                    }
                }}
                onSearch={() => setSearchOpenRequest((n) => n + 1)}
                onSessions={() => { setIsDocumentsOpen(false); if (selectedMeeting) handleBack(); }}
                sessionsActive={!isGlobalChatOpen && !isDocumentsOpen}
                onAsk={() => { setIsDocumentsOpen(false); setSubmittedGlobalQuery(''); setIsGlobalChatOpen(true); }}
                askActive={isGlobalChatOpen}
                onDocuments={() => { setIsGlobalChatOpen(false); setIsDocumentsOpen(true); }}
                documentsActive={isDocumentsOpen && !isGlobalChatOpen}
                onSettings={(tab) => onOpenSettings(tab)}
                onToggleDetectable={() => { detectableToggleInit.arm(); toggleDetectable(); }}
            />
            <div className="relative flex-1 min-w-0 flex flex-col overflow-hidden">
            <header className="relative w-full h-[44px] shrink-0 flex items-center justify-between pl-0 drag-region select-none bg-white z-[200]">

                {/* Center: Spotlight-style Search Pill */}
                <TopSearchPill
                    meetings={meetings}
                    openRequest={searchOpenRequest}
                    onAIQuery={(query) => {
                        analytics.trackCommandExecuted('ai_query_search');
                        emitOrchestratorEvent({ type: 'turn:done', surface: 'chat' });
                        setSubmittedGlobalQuery(query);
                        setIsGlobalChatOpen(true);
                    }}
                    onLiteralSearch={(query) => {
                        analytics.trackCommandExecuted('literal_search');
                        emitOrchestratorEvent({ type: 'turn:done', surface: 'chat' });
                        // GLOBAL SEARCH V2 (Phase 9): real local-DB literal search behind
                        // global_search_v2_enabled. When enabled and there's a match, open
                        // the top-ranked meeting directly. Otherwise fall back to the
                        // existing AI-query behavior (preserved). The backend returns
                        // { enabled:false } when the flag is off, so this is a pure no-op then.
                        // The handler stays synchronous (prop is `(q) => void`); the await
                        // runs in an inner IIFE so we never return a floating Promise to the
                        // event-handler prop.
                        const runFallback = () => {
                            setSubmittedGlobalQuery(query);
                            setIsGlobalChatOpen(true);
                        };
                        void (async () => {
                            try {
                                const resp = await window.electronAPI.searchGlobalMeetings?.(query);
                                if (resp?.enabled && Array.isArray(resp.results)) {
                                    // Best hit that is a real meeting (long-term-memory hits
                                    // carry a synthetic id), opened at the matching line.
                                    const top = resp.results.find((r: any) => typeof r?.meetingId === 'string' && !r.meetingId.startsWith('hindsight:'));
                                    if (top && await openMeetingAtMoment(top.meetingId, top.timestampMs)) {
                                        analytics.trackCommandExecuted('open_meeting_from_search');
                                        return;
                                    }
                                }
                            } catch (_) { /* fall through to AI query */ }
                            runFallback();
                        })();
                    }}
                    onOpenMeeting={(meetingId) => {
                        const meeting = meetings.find(m => m.id === meetingId);
                        if (meeting) {
                            handleOpenMeeting(meeting);
                            analytics.trackCommandExecuted('open_meeting_from_search');
                            return;
                        }
                        // A long-term memory can link to a meeting older than the 50
                        // this list holds — open that one by id.
                        void openMeetingAtMoment(meetingId).then((opened) => {
                            if (opened) analytics.trackCommandExecuted('open_meeting_from_search');
                        });
                    }}
                />

                <div className={`ml-auto flex items-center gap-1 no-drag shrink-0 ${isMac ? 'mr-1' : ''}`}>
                    {!isMac && <WindowControls />}
                </div>
            </header>

            <div className="relative flex-1 flex flex-col overflow-hidden">
                {!isDetectable && (
                    <div className={`absolute inset-1 border-2 border-dashed rounded-2xl pointer-events-none z-[100] ${isLight ? 'border-black/15' : 'border-white/20'}`} />
                )}
                {/* initial={false} — the panel that is present on first paint must not
                    animate in: the launcher is opened by a global shortcut many times a
                    day, and an entrance animation there only makes it feel slower. */}
                {isDocumentsOpen && (
                    <div className="absolute inset-0 z-30 bg-white flex flex-col overflow-hidden">
                        <DocumentsView />
                    </div>
                )}
                <AnimatePresence initial={false}>
                    {selectedMeeting ? (
                        <motion.div
                            key="details"
                            data-page="details"
                            // z-20 is the cover/uncover order (above the list at
                            // z-10). While the meeting chat is open the page goes
                            // above the header (z-[200]) and the undetectable ring
                            // (z-[100]) too: the chat's dim lives in this page, and
                            // like the dim behind Settings and the toasters it has to
                            // cover the whole window, header included.
                            className={`absolute inset-0 overflow-hidden ${meetingChatOpen ? 'z-[250]' : 'z-20'}`}
                            variants={panelVariants}
                            initial="hidden"
                            animate="shown"
                            exit="gone"
                        >
                            {/* The grey, covering the list before any notes text
                                is legible. Purely a surface — it holds no content,
                                so there is nothing for the list to ghost against
                                while it fades. */}
                            <motion.div
                                data-layer="veil"
                                className={`absolute inset-0 ${NOTES_SURFACE}`}
                                variants={veilVariants}
                            />
                            {/* Settles onto the surface above. MeetingDetails paints
                                its own root the same grey, so the 20px of travel
                                only ever uncovers more of that same colour. */}
                            {/* While the meeting chat is open the settled
                                transform is forced off (!transform-none beats
                                Framer's inline style). translateX(0) scale(1) is
                                invisible but still a transform, and a transformed
                                ancestor is the containing block for every
                                position:fixed inside it — it cut the chat's
                                full-window dim to this layer, short of the header.
                                Not via transitionEnd: Framer then animates the exit
                                FROM 'none' as if from scale(0), and the page
                                collapsed to 20% on the way back (measured). Only
                                while the chat is open, so the exit always starts
                                from Framer's own identity transform. */}
                            <motion.div
                                data-layer="content"
                                className={`relative h-full w-full ${meetingChatOpen ? '!transform-none' : ''}`}
                                variants={contentVariants}
                            >
                                {/* Keyed by meeting: the page copies its meeting into state once, so
                                    opening another meeting over an open page (the notes window's
                                    "Open meeting", a search hit) kept the old page and its Ask. */}
                                <MeetingDetails
                                    key={selectedMeeting.id}
                                    meeting={selectedMeeting}
                                    initialMomentMs={selectedMomentMs ?? undefined}
                                    onBack={handleBack}
                                    onOpenSettings={onOpenSettings}
                                    onChatOpenChange={setMeetingChatOpen}
                                    onTitleSaved={fetchMeetings}
                                />
                            </motion.div>
                        </motion.div>
                    ) : (
                        <motion.div
                            key="launcher"
                            data-page="launcher"
                            className="absolute inset-0 z-10 flex flex-col overflow-hidden"
                            initial={listRecede}
                            animate={listSettle}
                            exit={listRecede}
                        >

                            <main className="flex-1 overflow-y-auto custom-scrollbar bg-white">
                                <div className="max-w-[860px] mx-auto w-full px-10 pt-2 pb-16">
                                    <div className="mb-6 flex items-end justify-between gap-4">
                                        <div>
                                            <h1 className="pp-serif text-[36px] leading-tight text-gray-900 font-normal m-0">{t('Sessions')}</h1>
                                            <p className="text-[13px] text-gray-500 mt-1">
                                                {meetings.length} {meetings.length === 1 ? t('session') : t('sessions')} · {t('transcripts, answers and notes')}
                                            </p>
                                        </div>
                                        <AnimatePresence>
                                            {ollamaPullStatus !== 'idle' && (
                                                <motion.div
                                                    key="ollama-pull-pill"
                                                    initial={{ opacity: 0, y: 6 }}
                                                    animate={{ opacity: 1, y: 0 }}
                                                    exit={{ opacity: 0, y: 6 }}
                                                    className="flex items-center gap-2 px-3 py-1.5 border border-gray-200 bg-gray-50 text-[11px] text-gray-600"
                                                >
                                                    {ollamaPullStatus === 'downloading' ? <DownloadCloud size={13} className="text-[#6D4AFF] animate-pulse" />
                                                        : ollamaPullStatus === 'complete' ? <CheckCircle size={13} className="text-emerald-600" />
                                                        : <AlertCircle size={13} className="text-red-500" />}
                                                    <span className="whitespace-nowrap">
                                                        {ollamaPullStatus === 'downloading' ? `${t('Setting up AI memory...')} ${ollamaPullPercent}%` : ollamaPullMessage}
                                                    </span>
                                                </motion.div>
                                            )}
                                        </AnimatePresence>
                                    </div>

                                    <AssistToday isLight={true} draftRequest={reminderDraftRequest} />

                                    {sortedGroups.map((label) => (
                                        <section key={label} className="mb-6">
                                            <div className="sticky top-0 z-10 py-2 pp-mono text-[11px] uppercase tracking-[0.12em] text-gray-400 bg-white/95 backdrop-blur">
                                                {label}
                                            </div>
                                            <div className="border border-gray-200/90 bg-white divide-y divide-gray-100 overflow-hidden shadow-[0_1px_2px_rgba(16,16,24,0.04)]">
                                                <AnimatePresence initial={false}>
                                                {groupedMeetings[label].map((m) => {
                                                    const processing = m.title === 'Processing...';
                                                    return (
                                                    <motion.div
                                                        key={m.id}
                                                        layoutId={`meeting-${m.id}`}
                                                        exit={prefersReducedMotion
                                                            ? { opacity: 0, pointerEvents: 'none', transition: { duration: 0.15 } }
                                                            : { opacity: 0, height: 0, paddingTop: 0, paddingBottom: 0, pointerEvents: 'none', transition: { duration: 0.25, ease: [0.22, 1, 0.36, 1] } }}
                                                        className="group relative flex items-center justify-between py-3 px-4 cursor-pointer select-none hover:bg-gray-50 transition-colors duration-150"
                                                        onClick={() => handleOpenMeeting(m)}
                                                    >
                                                        <div className="flex items-center gap-3 min-w-0 flex-1 mr-6">
                                                            <span className="w-8 h-8 shrink-0 flex items-center justify-center bg-[#F5F2FF] text-[#6D4AFF]">
                                                                <FileText size={16} strokeWidth={1.8} />
                                                            </span>
                                                            <span className={`truncate text-[13.5px] font-medium ${processing ? 'text-gray-400 animate-pulse' : 'text-gray-900'}`}>
                                                                {processing ? t('Processing session...') : plainMeetingTitle(m.title)}
                                                            </span>
                                                        </div>

                                                        <div className="flex items-center gap-2 shrink-0">
                                                            {processing ? (
                                                                <span className="flex items-center gap-2 text-xs text-[#6D4AFF]">
                                                                    <RefreshCw size={12} className="animate-spin" /> {t('Finalizing...')}
                                                                </span>
                                                            ) : (
                                                                <>
                                                                    <span className="text-[11.5px] text-gray-500 tabular-nums bg-gray-50 ring-1 ring-gray-200/80 px-2 py-0.5">
                                                                        {formatDurationPill(m.duration)}
                                                                    </span>
                                                                    <div className="w-[70px] relative h-6 flex items-center justify-end">
                                                                        <span className="text-xs text-gray-400 tabular-nums absolute right-0 transition-all duration-200 ease-out group-hover:opacity-0 group-hover:-translate-x-3">
                                                                            {formatTime(m.date)}
                                                                        </span>
                                                                        <button
                                                                            className="absolute right-0 h-[22px] px-2.5 text-[12px] font-medium text-gray-500 bg-gray-100 hover:bg-red-50 hover:text-red-600 opacity-0 translate-x-3 pointer-events-none transition-all duration-200 ease-out group-hover:opacity-100 group-hover:translate-x-0 group-hover:pointer-events-auto"
                                                                            onClick={async (e) => {
                                                                                e.stopPropagation();
                                                                                if (window.electronAPI && window.electronAPI.deleteMeeting) {
                                                                                    const success = await window.electronAPI.deleteMeeting(m.id);
                                                                                    if (success) setMeetings(prev => prev.filter(meeting => meeting.id !== m.id));
                                                                                }
                                                                            }}
                                                                        >
                                                                            {t('Delete')}
                                                                        </button>
                                                                    </div>
                                                                </>
                                                            )}
                                                        </div>
                                                    </motion.div>
                                                    );
                                                })}
                                                </AnimatePresence>
                                            </div>
                                        </section>
                                    ))}

                                    {meetings.length === 0 && (
                                        <div className="mt-4 border border-dashed border-gray-300 bg-gray-50/60 px-10 py-14 text-center">
                                            <h2 className="text-[15px] font-semibold text-gray-900 m-0">{t('No sessions yet')}</h2>
                                            <p className="mt-1.5 text-[13px] text-gray-500 max-w-sm mx-auto leading-relaxed">
                                                {t('Press Start session before your next interview or meeting. PoisePilot transcribes it, suggests answers live, and writes up notes afterwards.')}
                                            </p>
                                        </div>
                                    )}
                                </div>
                            </main>
                        </motion.div>
                    )}
                </AnimatePresence>
            </div>
            </div>

            {/* Notification Toast - Liquid Glass (macOS 26 Tahoe Concept) */}
            <AnimatePresence>
                {notification && (
                    <motion.div
                        key="refresh-toast"
                        // The corner notices' slide (genieMotion.mjs SLIDE, where the
                        // numbers are explained): in from past the right edge, seen
                        // travelling; out as a swipe that is fastest at the edge.
                        // The travel is the toast's own width plus its 40px inset, so
                        // a long translation still starts and ends past the edge.
                        // Reduced motion: the plain fade, in place.
                        initial={prefersReducedMotion ? { opacity: 0 } : { x: 'calc(100% + 40px)', opacity: 0, filter: 'blur(2px)' }}
                        animate={prefersReducedMotion
                            ? { opacity: 1, transition: { duration: 0.15, ease: 'linear' } }
                            : { x: 'calc(0% + 0px)', opacity: 1, filter: 'blur(0px)', transition: { x: { duration: 0.5, ease: [0.33, 1, 0.68, 1] }, opacity: { duration: 0.25, ease: [0.33, 1, 0.68, 1] }, filter: { duration: 0.35, ease: [0.33, 1, 0.68, 1] } } }}
                        exit={prefersReducedMotion
                            ? { opacity: 0, transition: { duration: 0.15, ease: 'linear' } }
                            : { x: 'calc(100% + 40px)', opacity: 0, filter: 'blur(2px)', transition: { x: { duration: 0.4, ease: [0.4, 0.2, 1, 0.8] }, opacity: { duration: 0.4, ease: [0.7, 0, 1, 1] }, filter: { duration: 0.4, ease: [0.7, 0, 1, 1] } } }}
                        className={`fixed bottom-10 right-10 z-[2000] max-w-[340px] flex items-center gap-4 pl-4 pr-6 py-3.5 rounded-[18px] backdrop-blur-xl saturate-[180%] ring-1 ring-black/10 ${isLight ? 'bg-bg-elevated/90 border border-border-muted shadow-[0_8px_32px_rgba(0,0,0,0.15),inset_0_1px_0_rgba(255,255,255,0.9)]' : 'bg-[#2A2A2E]/40 border border-white/10 shadow-[0_40px_80px_-20px_rgba(0,0,0,0.6),inset_0_1px_0_rgba(255,255,255,0.3),inset_0_-1px_0_rgba(255,255,255,0.05)]'}`}
                    >
                        {/* Liquid Icon Orb */}
                        <div className="relative flex items-center justify-center w-9 h-9 rounded-full bg-gradient-to-b from-violet-400/20 to-violet-600/20 shadow-[inset_0_1px_0_rgba(255,255,255,0.2)] border border-white/5">
                            <div className="absolute inset-0 rounded-full bg-violet-500/20 blur-md" />
                            {/* Light: a darker blue and no glow, as ProviderChangeNotice's ORB does;
                                the dark theme's pale violet-300 vanished into the pale disc. */}
                            {notification === 'shown-after-mirror' || notification === 'shown-while-mirrored'
                                ? <MonitorOff size={15} className={`relative ${isLight ? 'text-violet-600' : 'text-violet-300 drop-shadow-[0_0_5px_rgba(124, 92, 255,0.6)]'}`} />
                                : <RefreshCw size={15} className={`relative animate-[spin_2s_linear_infinite] ${isLight ? 'text-violet-600' : 'text-violet-300 drop-shadow-[0_0_5px_rgba(124, 92, 255,0.6)]'}`} />}
                        </div>

                        {/* Text Content */}
                        <div className="flex flex-col gap-0.5">
                            <span className="text-[14px] font-semibold text-text-primary leading-none tracking-tight">
                                {notification === 'shown-while-mirrored' ? t('Screen mirrored')
                                    : notification === 'shown-after-mirror' ? t('Mirroring ended')
                                    : t('Refreshed')}
                            </span>
                            <span className="text-[11px] text-text-tertiary font-medium leading-none tracking-wide">
                                {/* One short line, as "Synced with calendar": the toast keeps the
                                    size of the app's other corner toasts (340px at most). */}
                                {notification === 'shown-while-mirrored' ? `${(shortcuts.toggleVisibility ?? []).join(isMac ? '' : '+')} ${t('hides PoisePilot')}`
                                    : notification === 'shown-after-mirror' ? t('PoisePilot was hidden')
                                    : t('Synced with calendar')}
                            </span>
                        </div>

                        {/* Specular Highlight Overlay */}
                        <div className="absolute inset-0 rounded-[18px] bg-gradient-to-tr from-white/5 via-transparent to-transparent pointer-events-none" />
                    </motion.div>
                )}
            </AnimatePresence>

            {/* Global Chat Overlay */}
            <GlobalChatOverlay
                isOpen={isGlobalChatOpen}
                onClose={() => {
                    setIsGlobalChatOpen(false);
                    setSubmittedGlobalQuery('');
                }}
                initialQuery={submittedGlobalQuery}
            />

        </div >
    );
};

export default Launcher;
