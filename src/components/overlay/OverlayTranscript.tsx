import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';

/**
 * The overlay's Transcript tab (2026-12-19, like poisepilot-new): the whole
 * meeting so far, "Them" (system audio) and "You" (microphone), with the line
 * being spoken shown live. The log is kept by useOverlayTranscriptLog at the
 * overlay's top level, so nothing is lost while the Responses tab is showing.
 */

export type TranscriptLine = { id: number; speaker: 'them' | 'you'; text: string };
export type TranscriptLog = { lines: TranscriptLine[]; live: { them: string; you: string } };

const MAX_LINES = 400;

export function useOverlayTranscriptLog(): TranscriptLog {
    const [lines, setLines] = useState<TranscriptLine[]>([]);
    const [live, setLive] = useState<{ them: string; you: string }>({ them: '', you: '' });
    const nextId = useRef(1);

    useEffect(() => {
        const api = window.electronAPI;
        const offT = api?.onNativeAudioTranscript?.((tr) => {
            const speaker: 'them' | 'you' | null = tr.speaker === 'interviewer' ? 'them' : tr.speaker === 'user' ? 'you' : null;
            const text = (tr.text || '').trim();
            if (!speaker) return;
            if (!tr.final) {
                setLive((l) => ({ ...l, [speaker]: text }));
                return;
            }
            setLive((l) => ({ ...l, [speaker]: '' }));
            if (!text) return;
            setLines((prev) => {
                const last = prev[prev.length - 1];
                // Consecutive finals from the same speaker read as one paragraph.
                if (last && last.speaker === speaker && last.text.length < 600) {
                    const merged = { ...last, text: `${last.text} ${text}` };
                    return [...prev.slice(0, -1), merged];
                }
                const next = [...prev, { id: nextId.current++, speaker, text }];
                return next.length > MAX_LINES ? next.slice(-MAX_LINES) : next;
            });
        });
        // A new meeting starts with an empty transcript.
        const offM = api?.onMeetingStateChanged?.((d) => {
            if (d?.isActive) { setLines([]); setLive({ them: '', you: '' }); }
        });
        return () => { offT?.(); offM?.(); };
    }, []);

    return { lines, live };
}

export const OverlayTabs: React.FC<{
    value: 'responses' | 'transcript';
    onChange: (v: 'responses' | 'transcript') => void;
    labels: { responses: string; transcript: string };
}> = ({ value, onChange, labels }) => (
    <div className="ov-tabs no-drag flex items-end gap-5 px-5 pt-2" role="tablist">
        {(['responses', 'transcript'] as const).map((id) => (
            <button
                key={id}
                type="button"
                role="tab"
                aria-selected={value === id}
                onClick={() => onChange(id)}
                className={`ov-tab relative pb-2 text-[12.5px] font-medium transition-colors ${value === id ? 'text-[color:var(--lv-ink,#F6F4FA)]' : 'text-[color:var(--lv-ink-3,rgba(246,244,250,0.56))] hover:text-[color:var(--lv-ink-2,rgba(246,244,250,0.74))]'}`}
            >
                {labels[id]}
                {value === id && <span className="absolute left-0 right-0 -bottom-px h-[2px] bg-[#A894FF]" />}
            </button>
        ))}
    </div>
);

export const OverlayTranscriptPanel: React.FC<{
    log: TranscriptLog;
    labels: { them: string; you: string; empty: string };
}> = ({ log, labels }) => {
    const ref = useRef<HTMLDivElement>(null);
    const stick = useRef(true);
    const { lines, live } = log;

    useLayoutEffect(() => {
        const el = ref.current;
        if (el && stick.current) el.scrollTop = el.scrollHeight;
    }, [lines, live]);

    const empty = lines.length === 0 && !live.them && !live.you;
    const row = (key: React.Key, speaker: 'them' | 'you', text: string, isLive = false) => (
        <div key={key} className="flex gap-3">
            <span className={`pp-mono uppercase text-[10px] tracking-[0.12em] pt-[3px] w-10 shrink-0 ${speaker === 'you' ? 'text-[#A894FF]' : 'text-[color:var(--lv-ink-3,rgba(246,244,250,0.56))]'}`}>
                {speaker === 'you' ? labels.you : labels.them}
            </span>
            <p className={`text-[13px] leading-relaxed m-0 ${isLive ? 'text-[color:var(--lv-ink-3,rgba(246,244,250,0.56))]' : 'text-[color:var(--lv-ink,#F6F4FA)]'}`}>{text}</p>
        </div>
    );

    return (
        <div
            ref={ref}
            onScroll={(e) => {
                const el = e.currentTarget;
                stick.current = el.scrollHeight - el.scrollTop - el.clientHeight < 24;
            }}
            className="ov-transcript no-drag overflow-y-auto px-5 py-3 space-y-2.5"
            style={{ maxHeight: 260, minHeight: 96, scrollbarWidth: 'none' }}
        >
            {empty ? (
                <p className="text-[12.5px] text-[color:var(--lv-ink-3,rgba(246,244,250,0.56))] m-0 py-6 text-center">{labels.empty}</p>
            ) : (
                <>
                    {lines.map((l) => row(l.id, l.speaker, l.text))}
                    {live.them && row('live-them', 'them', live.them, true)}
                    {live.you && row('live-you', 'you', live.you, true)}
                </>
            )}
        </div>
    );
};
