import React, { useCallback, useEffect, useState } from 'react';
import { FileText, FileUp, Loader2, Trash2 } from 'lucide-react';
import { useT } from '../i18n';

/**
 * Documents: files PoisePilot uses when answering (like poisepilot-new's
 * "Your files"). They are stored as reference files on the built-in General
 * mode and indexed on this computer; only the passages that match a question
 * go out with it. The switch makes General the active mode (files used) or
 * clears it (files kept, not used).
 */

type DocFile = { id: string; fileName: string; createdAt: string };
type DocStatus = { fileId: string; status: string; chunkCount: number };

function formatDate(iso: string): string {
    const d = new Date(iso);
    return isNaN(d.getTime()) ? '' : d.toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' });
}

export const DocumentsView: React.FC = () => {
    const t = useT();
    const api = window.electronAPI;
    const [modeId, setModeId] = useState<string | null>(null);
    const [files, setFiles] = useState<DocFile[] | null>(null);
    const [statuses, setStatuses] = useState<Record<string, DocStatus>>({});
    const [enabled, setEnabled] = useState(false);
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState<string | null>(null);

    const refresh = useCallback(async (id: string) => {
        const [list, st, active] = await Promise.all([
            api?.modesGetReferenceFiles?.(id).catch(() => []),
            api?.modesGetReferenceFileStatus?.(id).catch(() => undefined),
            api?.modesGetActive?.().catch(() => null),
        ]);
        setFiles((list || []).map((f) => ({ id: f.id, fileName: f.fileName, createdAt: f.createdAt })));
        const map: Record<string, DocStatus> = {};
        for (const s of st?.statuses || []) map[s.fileId] = s;
        setStatuses(map);
        setEnabled(!!active && active.id === id);
    }, [api]);

    useEffect(() => {
        let live = true;
        void (async () => {
            const modes = await api?.modesGetAll?.().catch(() => []);
            const general = (modes || []).find((m) => m.templateType === 'general');
            if (!live) return;
            if (!general) { setFiles([]); setError(t('Documents are not ready yet. Restart PoisePilot and try again.')); return; }
            setModeId(general.id);
            await refresh(general.id);
        })();
        return () => { live = false; };
    }, [api, refresh, t]);

    useEffect(() => {
        if (!modeId) return;
        const off = api?.onModeFileIndexStatus?.((d) => { if (d.modeId === modeId) void refresh(modeId); });
        return () => { off?.(); };
    }, [api, modeId, refresh]);

    const setUse = useCallback(async (on: boolean) => {
        if (!modeId) return;
        setError(null);
        const res = await api?.modesSetActive?.(on ? modeId : null).catch(() => undefined);
        if (!res?.success) { setError(t('Could not change this. Check that your plan is active.')); return; }
        setEnabled(on);
    }, [api, modeId, t]);

    const add = useCallback(async () => {
        if (!modeId || busy) return;
        setBusy(true);
        setError(null);
        try {
            const hadFiles = (files?.length || 0) > 0;
            const res = await api?.modesUploadReferenceFile?.(modeId);
            if (res?.cancelled) return;
            if (!res?.success) { setError(res?.error || t('That file could not be added.')); return; }
            if (!hadFiles && !enabled) await setUse(true);
            await refresh(modeId);
        } finally {
            setBusy(false);
        }
    }, [api, modeId, busy, files, enabled, setUse, refresh, t]);

    const remove = useCallback(async (f: DocFile) => {
        if (!modeId) return;
        const res = await api?.modesDeleteReferenceFile?.(f.id).catch(() => undefined);
        if (!res?.success) { setError(t('That file could not be removed.')); return; }
        await refresh(modeId);
    }, [api, modeId, refresh, t]);

    const hasFiles = (files?.length || 0) > 0;

    return (
        <main className="flex-1 overflow-y-auto custom-scrollbar bg-white h-full">
            <div className="max-w-[860px] mx-auto w-full px-10 pt-2 pb-16">
                <div className="mb-6 flex items-end justify-between gap-4">
                    <div>
                        <h1 className="pp-serif text-[36px] leading-tight text-gray-900 font-normal m-0">{t('Documents')}</h1>
                        <p className="text-[13px] text-gray-500 mt-1">
                            {t('Résumés, notes, product docs: PoisePilot uses them when it answers. They are indexed on this computer, and only the passages that match a question are sent with it.')}
                        </p>
                    </div>
                </div>

                <div className="border border-gray-200 bg-white flex items-center justify-between gap-4 px-5 py-4 mb-4">
                    <div className="min-w-0">
                        <div className="text-[14px] font-medium text-gray-900">{t('Use my documents in answers')}</div>
                        <div className="text-[12px] text-gray-500">
                            {enabled ? t('On: answers draw on these documents.') : t('Off: your documents are kept but not used.')}
                        </div>
                    </div>
                    <button
                        type="button"
                        role="switch"
                        aria-checked={enabled}
                        aria-label={t('Use my documents in answers')}
                        disabled={!modeId}
                        onClick={() => void setUse(!enabled)}
                        className={`relative w-10 h-[22px] shrink-0 transition-colors ${enabled ? 'bg-[#6D4AFF]' : 'bg-gray-300'} disabled:opacity-50`}
                    >
                        <span className={`absolute top-[3px] left-[3px] w-4 h-4 bg-white shadow transition-transform ${enabled ? 'translate-x-[18px]' : ''}`} />
                    </button>
                </div>

                <button
                    type="button"
                    onClick={() => void add()}
                    disabled={!modeId || busy}
                    className="w-full border border-dashed border-gray-300 hover:border-[#6D4AFF] hover:bg-[#F5F2FF] transition-colors px-5 py-6 flex flex-col items-center gap-2 text-gray-600 disabled:opacity-60"
                >
                    {busy ? <Loader2 size={20} className="animate-spin text-[#6D4AFF]" /> : <FileUp size={20} className="text-[#6D4AFF]" />}
                    <span className="text-[13px] font-medium text-gray-900">{busy ? t('Adding…') : t('Add a document')}</span>
                    <span className="pp-mono uppercase text-[10.5px] tracking-[0.1em] text-gray-400">PDF · DOCX · TXT · MD</span>
                </button>

                {error && <p className="mt-3 text-[12px] text-red-600">{error}</p>}

                <div className="mt-8">
                    <div className="pp-mono uppercase text-[11px] tracking-[0.12em] text-gray-400 mb-2">
                        {t('Your documents')}{hasFiles ? ` · ${files!.length}` : ''}
                    </div>
                    {files === null ? (
                        <div className="text-[13px] text-gray-400 py-6">{t('Loading…')}</div>
                    ) : !hasFiles ? (
                        <div className="border border-dashed border-gray-200 px-5 py-8 text-center text-[13px] text-gray-500">
                            {t('No documents yet. Add one and PoisePilot will use it in your next answer.')}
                        </div>
                    ) : (
                        <>
                            {!enabled && <p className="text-[12px] text-amber-600 mb-2">{t("Switched off: answers won't use these documents.")}</p>}
                            <div className="border border-gray-200 bg-white divide-y divide-gray-100">
                                {files.map((f) => {
                                    const st = statuses[f.id];
                                    const indexing = !st || /index|pending|queued|processing/i.test(st.status);
                                    return (
                                        <div key={f.id} className="group flex items-center gap-3 px-4 py-3 select-none">
                                            <span className="w-8 h-8 bg-[#F5F2FF] flex items-center justify-center shrink-0">
                                                <FileText size={15} className="text-[#6D4AFF]" />
                                            </span>
                                            <div className="min-w-0 flex-1">
                                                <div className="text-[14px] text-gray-900 truncate">{f.fileName}</div>
                                                <div className="text-[12px] text-gray-500">
                                                    {formatDate(f.createdAt)}
                                                    {indexing ? ` · ${t('Indexing…')}` : st?.chunkCount ? ` · ${st.chunkCount} ${t('passages')}` : ''}
                                                </div>
                                            </div>
                                            <button
                                                type="button"
                                                onClick={() => void remove(f)}
                                                aria-label={`${t('Remove')} ${f.fileName}`}
                                                className="opacity-0 group-hover:opacity-100 focus:opacity-100 text-gray-400 hover:text-red-600 p-1.5 transition-opacity"
                                            >
                                                <Trash2 size={15} />
                                            </button>
                                        </div>
                                    );
                                })}
                            </div>
                        </>
                    )}
                </div>
            </div>
        </main>
    );
};

export default DocumentsView;
