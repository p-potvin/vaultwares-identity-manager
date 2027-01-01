import React, { useRef, useState } from 'react';
import { Upload, Download, AlertCircle, Check, Loader2, FileText, X } from 'lucide-react';
import { t } from '../i18n/strings';
import { send } from '../ui/bridge';
import { TYPE_NAME } from '../ui/parts';
import { parseImportInput, markDuplicates, ENCRYPTED_EXPORT, type ImportCandidate, type ParsedImport } from '../utils/import';
import { isTrashed } from '../utils/items';
import { downloadVaultCsv } from '../utils/export';
import { loginIdentifier } from '../types';
import type { LoginItem, CardItem, AddressItem, NoteItem, PasskeyItem, VaultItem } from '../types';

/** Each batch is sealed and written in one go, so progress still moves on a large vault. */
const IMPORT_BATCH = 50;

/** Everything but what is saved already with nothing to add. */
const worthwhile = (candidates: ImportCandidate[]): Set<number> =>
    new Set(candidates.map((c, i) => (c.repeated || (c.duplicateOfId && !c.fills) ? -1 : i)).filter(i => i >= 0));

/**
 * Import from another password manager.
 *
 * The file is read and parsed in the page — an export is the most sensitive
 * document a person owns, and shipping it somewhere to be converted would give
 * away exactly what the vault exists to protect.
 *
 * Nothing is written until the user confirms. A parse that quietly created
 * hundreds of records would be both alarming and awkward to undo, so the panel
 * always shows what it found, what it will skip, and why.
 */
export function ImportPanel({ existingItems, onImported }: {
    existingItems: VaultItem[];
    onImported: () => Promise<void> | void;
}) {
    const fileInput = useRef<HTMLInputElement>(null);
    const [parsed, setParsed] = useState<ParsedImport | null>(null);
    const [candidates, setCandidates] = useState<ImportCandidate[]>([]);
    const [selected, setSelected] = useState<Set<number>>(new Set());
    const [error, setError] = useState('');
    const [busy, setBusy] = useState(false);
    const [progress, setProgress] = useState({ done: 0, total: 0 });
    const [imported, setImported] = useState<number | null>(null);

    const reset = () => {
        setParsed(null);
        setCandidates([]);
        setSelected(new Set());
        setError('');
        setImported(null);
        if (fileInput.current) fileInput.current.value = '';
    };

    const handleFile = async (file: File) => {
        setError('');
        setImported(null);
        try {
            const buffer = await file.arrayBuffer();
            const result = await parseImportInput(file.name, buffer);
            const marked = markDuplicates(result.candidates, existingItems.filter(item => !isTrashed(item)));

            setParsed(result);
            setCandidates(marked);
            // Duplicates start unticked: re-importing after adding entries by
            // hand is normal, and silently doubling them is not helpful. One that
            // completes a saved login stays ticked.
            setSelected(worthwhile(marked));
        } catch (e) {
            setParsed(null);
            setCandidates([]);
            setError((e as Error).message === ENCRYPTED_EXPORT ? t('importEncrypted') : (e as Error).message);
        }
    };

    const toggle = (index: number) => {
        setSelected(prev => {
            const next = new Set(prev);
            if (next.has(index)) next.delete(index);
            else next.add(index);
            return next;
        });
    };

    const commit = async () => {
        setBusy(true);
        const chosen = [...selected].sort((a, b) => a - b).map(i => candidates[i]);
        setProgress({ done: 0, total: chosen.length });

        let saved = 0;
        let failure = '';
        const added = chosen.filter(candidate => !candidate.fills);
        const currentById = new Map(existingItems.map(existing => [existing.id, existing]));
        for (const { duplicateOfId, fills } of chosen) {
            const item = fills && duplicateOfId ? currentById.get(duplicateOfId) : undefined;
            if (!item || !fills) continue;
            const mergedData = { ...item.data, ...fills };
            const reply = await send('UPDATE_ITEM', { id: item.id, data: mergedData, metadata: item.metadata });
            if (!reply.success) { failure = reply.error ?? t('importFailed'); break; }
            currentById.set(item.id, { ...item, data: mergedData });
            saved += 1;
            setProgress({ done: saved, total: chosen.length });
        }
        const completed = saved;
        for (let at = 0; at < added.length && !failure; at += IMPORT_BATCH) {
            const batch = added.slice(at, at + IMPORT_BATCH)
                .map(({ itemType, data, metadata }) => ({ itemType, data, metadata }));
            const reply = await send<VaultItem[]>('CREATE_ITEMS', { items: batch });
            if (!reply.success) { failure = reply.error ?? t('importFailed'); break; }
            saved += reply.data?.length ?? 0;
            setProgress({ done: completed + at + batch.length, total: chosen.length });
        }
        setError(failure);

        await onImported();
        setBusy(false);
        setImported(saved);
        setParsed(null);
        setCandidates([]);
        setSelected(new Set());
        if (fileInput.current) fileInput.current.value = '';
    };

    const describe = (candidate: ImportCandidate): string => {
        switch (candidate.itemType) {
            case 'login': {
                const login = candidate.data as LoginItem;
                return [loginIdentifier(login), login.url].filter(Boolean).join(' · ') || '—';
            }
            case 'card': {
                const card = candidate.data as CardItem;
                return [card.holderName, card.cardNumber ? `•••• ${card.cardNumber.slice(-4)}` : ''].filter(Boolean).join(' · ') || '—';
            }
            case 'address': {
                const addr = candidate.data as AddressItem;
                return [addr.fullName, addr.city, addr.country].filter(Boolean).join(' · ') || '—';
            }
            case 'passkey': {
                const pk = candidate.data as PasskeyItem;
                return [pk.userDisplayName || pk.userName, pk.rpId].filter(Boolean).join(' · ') || '—';
            }
            case 'note': return (candidate.data as NoteItem).text.split('\n')[0];
            default:
                return TYPE_NAME(candidate.itemType);
        }
    };

    return (
        <div className="vw-card p-5">
            <div className="flex items-center gap-2 mb-1">
                <Upload className="w-4 h-4 text-t-accent" />
                <h3 className="text-sm font-semibold text-t-ink">{t('importTitle')}</h3>
            </div>
            <p className="text-xs text-t-dim mb-4">
                {t('importBody')}
            </p>

            <input
                ref={fileInput}
                type="file"
                accept=".zip,.json,.csv,.tsv,.txt"
                onChange={(e) => { const f = e.target.files?.[0]; if (f) void handleFile(f); }}
                className="block w-full text-xs text-t-dim file:mr-3 file:py-2 file:px-3 file:rounded-xl file:border-0 file:text-xs file:font-medium file:bg-t-accent-fill file:text-t-on-accent hover:file:brightness-105 file:cursor-pointer"
            />

            <button
                onClick={() => downloadVaultCsv(existingItems)}
                className="w-full mt-3 py-2 border border-t-line rounded-xl text-xs text-t-dim hover:text-t-ink hover:border-t-accent flex items-center justify-center gap-2"
            >
                <Download className="w-3.5 h-3.5" /> {t('exportCsv')}
            </button>

            {error && (
                <div className="flex items-start gap-2 mt-3 px-3 py-2 rounded-xl border border-t-line bg-t-raised text-xs text-t-alert">
                    <AlertCircle className="w-4 h-4 flex-shrink-0 mt-px" />
                    <span>{error}</span>
                </div>
            )}

            {imported !== null && (
                <div className="flex items-center gap-2 mt-3 px-3 py-2 rounded-xl border border-t-line bg-t-raised text-xs text-t-online">
                    <Check className="w-4 h-4 flex-shrink-0" />
                    <span>{t(imported === 1 ? 'importedOne' : 'importedMany', { n: String(imported) })}</span>
                </div>
            )}

            {parsed && (
                <div className="mt-4">
                    <div className="flex items-center justify-between mb-2">
                        <div className="flex items-center gap-2 text-xs text-t-dim">
                            <FileText className="w-3.5 h-3.5" />
                            <span>
                                {t('importFound', { source: parsed.sourceLabel, n: String(candidates.length), selected: String(selected.size) })}
                            </span>
                        </div>
                        <button onClick={reset} className="text-t-dim hover:text-t-ink">
                            <X className="w-4 h-4" />
                        </button>
                    </div>

                    <div className="flex items-center gap-3 mb-2 text-[12px]">
                        <button
                            onClick={() => setSelected(new Set(candidates.map((_, i) => i)))}
                            className="text-t-accent hover:underline"
                        >
                            {t('selectAll')}
                        </button>
                        <button
                            onClick={() => setSelected(new Set())}
                            className="text-t-dim hover:text-t-ink"
                        >
                            {t('selectNone')}
                        </button>
                        <button
                            onClick={() => setSelected(worthwhile(candidates))}
                            className="text-t-dim hover:text-t-ink"
                        >
                            {t('skipDuplicates')}
                        </button>
                    </div>

                    <div className="max-h-64 overflow-y-auto border border-t-line rounded-xl divide-y divide-t-line">
                        {candidates.map((candidate, index) => (
                            <label
                                key={index}
                                className="flex items-center gap-3 px-3 py-2 text-xs cursor-pointer hover:bg-t-surface"
                            >
                                <input
                                    type="checkbox"
                                    checked={selected.has(index)}
                                    onChange={() => toggle(index)}
                                    className="accent-t-accent-fill flex-shrink-0"
                                />
                                <span className="flex-1 min-w-0">
                                    <span className="block text-t-ink truncate">{candidate.metadata.label}</span>
                                    <span className="block text-t-dim truncate">{describe(candidate)}</span>
                                </span>
                                {(candidate.duplicateOfId || candidate.repeated) && (
                                    <span className="flex-shrink-0 text-[12px] text-t-warning border border-t-line rounded-full px-2 py-0.5">
                                        {t(candidate.repeated ? 'importRepeated' : candidate.fills ? 'importCompletes' : 'alreadySaved')}
                                    </span>
                                )}
                            </label>
                        ))}
                    </div>

                    {parsed.skipped.length > 0 && (
                        <details className="mt-2">
                            <summary className="text-[12px] text-t-dim cursor-pointer hover:text-t-ink">
                                {t(parsed.skipped.length === 1 ? 'importSkippedOne' : 'importSkippedMany', { n: String(parsed.skipped.length) })}
                            </summary>
                            <ul className="mt-1 space-y-0.5 max-h-32 overflow-y-auto">
                                {parsed.skipped.map((skip, i) => (
                                    <li key={i} className="text-[12px] text-t-dim">
                                        {skip.detail ? `${skip.detail} — ` : ''}{skip.reason}
                                    </li>
                                ))}
                            </ul>
                        </details>
                    )}

                    <button
                        onClick={commit}
                        disabled={busy || selected.size === 0}
                        className="w-full mt-3 py-2.5 bg-t-accent-fill text-t-on-accent rounded-xl text-sm font-medium hover:brightness-105 disabled:opacity-50 flex items-center justify-center gap-2"
                    >
                        {busy
                            ? <><Loader2 className="w-4 h-4 animate-spin" /> {t('importing', { done: String(progress.done), total: String(progress.total) })}</>
                            : <>{t(selected.size === 1 ? 'importOne' : 'importMany', { n: String(selected.size) })}</>}
                    </button>
                </div>
            )}
        </div>
    );
}
