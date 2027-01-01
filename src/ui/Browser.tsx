import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ArrowDownAZ, ArrowUpDown, CalendarPlus, Clock3, Folder, Inbox, MousePointerClick, Pin, Plus, Search, SearchX, Trash2, Wand2, X } from 'lucide-react';
import type { ItemType, VaultItem } from '../types';
import { t } from '../i18n/strings';
import { foldersOf, groupItems, isTrashed, kindOf, passkeysFor, searchItems, sortItems, folderOf, type SortKey } from '../utils/items';
import { send } from './bridge';
import { ItemList, type ListSection } from './ItemList';
import { ItemDetail, type ItemActions } from './ItemDetail';
import { ItemEditor, savedDraft, type EditorStart } from './ItemEditor';
import { cx, Dialog, Empty, IconButton, MenuButton, PrimaryButton, SoftButton, TYPE_ICON, TYPE_NAME, useToast, type MenuEntry } from './parts';
import type { Vault } from './useVault';
import type { LoginItem } from '../types';

export interface Scope { type?: ItemType; folder?: string; pinned?: boolean; trash?: boolean }

export const CREATABLE: Exclude<ItemType, 'passkey'>[] = ['login', 'card', 'note', 'address', 'totp'];

const SECTION_TITLE = (key: string): string => {
    const names = { pinned: 'pinned', today: 'sectionToday', week: 'sectionWeek', month: 'sectionMonth', older: 'sectionOlder' } as const;
    return key in names ? t(names[key as keyof typeof names]) : key;
};

export interface BrowserProps {
    vault: Vault;
    scope: Scope;
    /** Items for the page the popup was opened on, best match first. */
    pageItems?: VaultItem[];
    pageHost?: string;
    pageUrl?: string;
    onAutofill?: (item: VaultItem) => void;
    onGenerator?: () => void;
    /** Drawn at the end of the search bar. */
    toolbar?: React.ReactNode;
    /** Drawn under the search bar. */
    filters?: React.ReactNode;
    /** Set to open an item or a new one from outside; changes when asked again. */
    request?: { open?: string; create?: EditorStart; nonce: number } | null;
    initialQuery?: string;
    listWidth: number;
    /** One pane at a time, for a narrow window. */
    single?: boolean;
}

export function Browser({ vault, scope, pageItems, pageHost, pageUrl, onAutofill, onGenerator, toolbar, filters, request, initialQuery = '', listWidth, single }: BrowserProps) {
    const { settings, identities, saveSettings, refresh } = vault;
    const all = vault.items;
    const toast = useToast();
    const [query, setQuery] = useState(initialQuery);
    const [sort, setSort] = useState<SortKey>(() => (localStorage.getItem('vw_sort') as SortKey | null) ?? 'recent');
    const [selectedId, setSelectedId] = useState<string | null>(null);
    const [editing, setEditing] = useState<EditorStart | null>(null);
    const [marked, setMarked] = useState<ReadonlySet<string>>(new Set());
    const [confirming, setConfirming] = useState<{ items: VaultItem[]; body: string } | null>(null);
    const [naming, setNaming] = useState<VaultItem[] | null>(null);
    const searchBox = useRef<HTMLInputElement>(null);

    const items = all ?? [];
    const live = useMemo(() => items.filter(item => !isTrashed(item)), [items]);
    const folders = useMemo(() => foldersOf(live).map(folder => folder.name), [live]);
    const shown = useMemo(() => {
        const pool = scope.trash ? items.filter(isTrashed) : live;
        const inScope = pool.filter(item =>
            (!scope.type || kindOf(item) === scope.type) && (!scope.folder || folderOf(item) === scope.folder) && (!scope.pinned || item.metadata.favorite));
        // Best match beats the chosen order while searching.
        return query.trim() ? searchItems(sortItems(inScope, sort), query) : inScope;
    }, [items, live, scope, query, sort]);

    const sections: ListSection[] = useMemo(() => {
        if (query.trim()) return [{ key: 'results', title: t(shown.length === 1 ? 'oneResult' : 'manyResults', { n: String(shown.length) }), items: shown }];
        const suggested = (scope.trash || scope.type || scope.folder || scope.pinned ? [] : pageItems ?? []).filter(item => kindOf(item) !== 'note');
        const suggestedIds = new Set(suggested.map(item => item.id));
        return [
            { key: 'page', title: t('suggestedFor', { site: pageHost ?? '' }), items: suggested },
            ...groupItems(shown.filter(item => !suggestedIds.has(item.id)), sort).map(group => ({ key: group.key, title: SECTION_TITLE(group.key), items: group.items })),
        ];
    }, [shown, pageItems, pageHost, sort, query, scope]);
    const ordered = useMemo(() => sections.flatMap(section => section.items), [sections]);

    // Something is always on show beside the list: the first item, until one is picked.
    const selected = items.find(item => item.id === selectedId) ?? null;
    useEffect(() => {
        if (single || editing) return;
        if (selected && ordered.some(item => item.id === selected.id)) return;
        setSelectedId(ordered[0]?.id ?? null);
    }, [ordered, selected, single, editing]);
    useEffect(() => { setMarked(new Set()); }, [scope]);

    const create = useCallback((start: EditorStart) => setEditing({ folder: scope.folder, ...start }), [scope.folder]);
    const loaded = all !== null;
    useEffect(() => {
        if (!request || !loaded) return;
        if (request.create) create(request.create);
        if (request.open) { setEditing(null); setSelectedId(request.open); }
    }, [request?.nonce, loaded]); // eslint-disable-line react-hooks/exhaustive-deps

    // Pick up where a closed popup left off.
    useEffect(() => {
        if (!loaded || request?.create || request?.open) return;
        void savedDraft().then(draft => {
            if (!draft) return;
            const item = draft.itemId ? items.find(other => other.id === draft.itemId) : undefined;
            if (draft.itemId && !item) return;
            setSelectedId(draft.itemId);
            setEditing({ kind: draft.kind, item });
        });
    }, [loaded]); // eslint-disable-line react-hooks/exhaustive-deps

    /* ---------------------------------------------------------- actions */

    const run = async (type: string, payload: unknown, done: string, undo?: () => void) => {
        const reply = await send(type, payload);
        if (!reply.success) { toast(reply.error ?? t('popupCouldNotSave'), { bad: true }); return; }
        await refresh();
        toast(done, { undo });
    };
    const ids = (list: VaultItem[]) => list.map(item => item.id);
    const restore = (list: VaultItem[]) => run('RESTORE_ITEMS', { ids: ids(list) }, list.length === 1 ? t('restoredOne') : t('restoredMany', { n: String(list.length) }));
    const next = (gone: VaultItem[]) => {
        const lost = new Set(ids(gone));
        if (!selectedId || !lost.has(selectedId)) return;
        const at = ordered.findIndex(item => item.id === selectedId);
        const after = ordered.slice(at + 1).concat(ordered.slice(0, at).reverse()).find(item => !lost.has(item.id));
        setSelectedId(single ? null : after?.id ?? null);
    };
    const actions: ItemActions = {
        edit: item => { const kind = kindOf(item); if (kind !== 'passkey') setEditing({ kind, item }); },
        pin: (item, pinned) => void run('PIN_ITEM', { id: item.id, pinned }, pinned ? t('pinnedDone') : t('unpinnedDone')),
        trash: list => { next(list); setMarked(new Set()); void run('TRASH_ITEMS', { ids: ids(list) }, list.length === 1 ? t('trashedOne') : t('trashedMany', { n: String(list.length) }), () => void restore(list)); },
        restore: list => { next(list); setMarked(new Set()); void restore(list); },
        destroy: list => setConfirming({ items: list, body: list.length === 1 ? t('deleteOneBody', { name: list[0].metadata.label }) : t('deleteManyBody', { n: String(list.length) }) }),
        move: (list, folder) => { setMarked(new Set()); void run('MOVE_ITEMS', { ids: ids(list), folder }, folder ? t('movedTo', { folder }) : t('removedFromFolder')); },
        newFolder: setNaming,
        autofill: onAutofill,
        open: item => { setQuery(''); setSelectedId(item.id); },
    };

    const mark = (item: VaultItem) => setMarked(current => {
        const nextMarked = new Set(current);
        if (nextMarked.has(item.id)) nextMarked.delete(item.id); else nextMarked.add(item.id);
        return nextMarked;
    });
    const markedItems = items.filter(item => marked.has(item.id));

    const onKeyDown = (event: React.KeyboardEvent) => {
        if (editing || confirming || naming) return;
        const typing = event.target === searchBox.current;
        if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
            const at = ordered.findIndex(item => item.id === selectedId);
            const to = ordered[Math.max(0, Math.min(ordered.length - 1, at + (event.key === 'ArrowDown' ? 1 : -1)))];
            if (to) { event.preventDefault(); setSelectedId(to.id); }
        } else if (event.key === 'Enter' && typing && selected) {
            event.preventDefault();
            if (onAutofill && pageItems?.some(item => item.id === selected.id)) onAutofill(selected);
        } else if (event.key === 'Escape') {
            if (marked.size > 0) { event.preventDefault(); setMarked(new Set()); }
            else if (query) { event.preventDefault(); setQuery(''); }
        } else if ((event.key === '/' || (event.key.toLowerCase() === 'f' && (event.metaKey || event.ctrlKey))) && !typing) {
            event.preventDefault();
            searchBox.current?.focus();
        }
    };

    /* ------------------------------------------------------------ parts */

    const sortEntries: MenuEntry[] = ([['recent', 'vaultSortRecent', <Clock3 key="r" />], ['name', 'vaultSortName', <ArrowDownAZ key="n" />], ['created', 'vaultSortNewest', <CalendarPlus key="c" />]] as const)
        .map(([key, label, icon]) => ({ label: t(label), icon, checked: sort === key, onSelect: () => { setSort(key); localStorage.setItem('vw_sort', key); } }));
    const newEntries: MenuEntry[] = [
        ...CREATABLE.map(type => { const Glyph = TYPE_ICON[type]; return { label: TYPE_NAME(type), icon: <Glyph />, onSelect: () => create({ kind: type, url: type === 'login' ? pageUrl : undefined }) }; }),
        ...(onGenerator ? [{ label: t('passwordOnly'), icon: <Wand2 />, onSelect: onGenerator }] : []),
    ];
    const newButton = <MenuButton label={t('vaultNewItem')} entries={newEntries} trigger={() => (
        <button aria-label={t('vaultNewItem')} title={t('vaultNewItem')} className="w-9 h-9 rounded-full bg-t-accent-fill text-t-on-accent flex items-center justify-center flex-shrink-0 hover:brightness-105"><Plus className="w-5 h-5" /></button>
    )} />;

    const empty = !loaded ? null
        : query.trim() ? <Empty icon={<SearchX />} title={t('nothingFound')} body={t('nothingFoundBody', { query: query.trim() })} />
        : scope.trash ? <Empty icon={<Trash2 />} title={t('trashEmpty')} body={t('trashEmptyBody')} />
        : scope.pinned ? <Empty icon={<Pin />} title={t('noPinned')} body={t('noPinnedBody')} />
        : live.length === 0 ? (
            <Empty icon={<Inbox />} title={t('vaultNoItemsYet')} body={t('emptyVaultBody')}>
                <PrimaryButton onClick={() => create({ kind: 'login', url: pageUrl })}>{t('popupNewLogin')}</PrimaryButton>
            </Empty>
        ) : <Empty icon={<Inbox />} title={t('nothingHere')}><SoftButton onClick={() => create({ kind: scope.type && scope.type !== 'passkey' ? scope.type : 'login' })}>{t('vaultNewItem')}</SoftButton></Empty>;

    const identifiers = useMemo(() => {
        const uses = new Map<string, number>();
        for (const item of live) {
            if (item.itemType !== 'login') continue;
            const { email, username } = item.data as LoginItem;
            for (const value of new Set([email, username])) if (value) uses.set(value, (uses.get(value) ?? 0) + 1);
        }
        return [...uses].sort((a, b) => b[1] - a[1]).map(([value]) => value);
    }, [live]);
    const reusedWith = useMemo(() => {
        const password = selected?.itemType === 'login' ? (selected.data as LoginItem).password : '';
        return password ? live.filter(item => item.id !== selected!.id && item.itemType === 'login' && (item.data as LoginItem).password === password) : [];
    }, [live, selected]);

    const detail = editing ? (
        <ItemEditor key={editing.item?.id ?? `new:${editing.kind}`} start={editing} folders={folders} identifiers={identifiers} settings={settings} onSettings={saveSettings}
            onCancel={() => setEditing(null)}
            onDone={async item => { setQuery(''); await refresh(); setSelectedId(item.id); setEditing(null); }} />
    ) : selected ? (
        <ItemDetail item={selected} passkeys={passkeysFor(selected, live)} identity={identities.find(identity => identity.id === selected.identityId)}
            folders={folders} reusedWith={reusedWith} actions={actions}
            canAutofill={!!onAutofill && (selected.itemType === 'card' || selected.itemType === 'address' || !!pageItems?.some(item => item.id === selected.id))}
            onBack={single ? () => setSelectedId(null) : undefined} />
    ) : ordered.length > 0 ? <Empty icon={<MousePointerClick />} title={t('popupNothingSelected')} /> : null;

    const showList = !single || (!selected && !editing);
    const showDetail = !single || !showList;

    return (
        <div className="h-full flex min-w-0" onKeyDown={onKeyDown}>
            {showList && (
                <section className={cx('h-full flex flex-col min-w-0', single ? 'flex-1' : 'flex-shrink-0 border-r border-t-line')} style={single ? undefined : { width: listWidth }}>
                    <div className="flex items-center gap-1.5 px-3 h-14 flex-shrink-0">
                        <label className="flex-1 min-w-0 flex items-center gap-2 h-9 px-3 rounded-full bg-t-panel border border-t-line focus-within:border-t-violet">
                            <Search className="w-4 h-4 text-t-dim flex-shrink-0" />
                            <input ref={searchBox} type="text" autoFocus={!request?.create} aria-label={t('searchAll')} value={query} onChange={event => { setQuery(event.target.value); if (!single) setSelectedId(null); }}
                                placeholder={t('searchAll')} spellCheck={false} className="w-full min-w-0 bg-transparent text-[13px] text-t-ink outline-none placeholder:text-t-dim" />
                            {query && <button aria-label={t('clearSearch')} onClick={() => { setQuery(''); searchBox.current?.focus(); }} className="text-t-dim hover:text-t-ink rounded-full"><X className="w-4 h-4" /></button>}
                        </label>
                        {newButton}
                        {toolbar}
                    </div>
                    {marked.size > 0 ? (
                        <div className="flex items-center gap-1 px-3 pb-1 min-h-[36px]">
                            <span className="flex-1 text-[13px] text-t-ink">{t('selectedCount', { n: String(marked.size) })}</span>
                            {scope.trash ? <SoftButton onClick={() => actions.restore(markedItems)}>{t('restore')}</SoftButton> : (
                                <MenuButton label={t('moveToFolder')} trigger={() => <IconButton label={t('moveToFolder')}><Folder className="w-4 h-4" /></IconButton>} entries={[
                                    ...folders.map(name => ({ label: name, icon: <Folder />, onSelect: () => actions.move(markedItems, name) })),
                                    { label: t('noFolder'), onSelect: () => actions.move(markedItems, '') }, { label: t('newFolder'), icon: <Plus />, onSelect: () => setNaming(markedItems) },
                                ]} />
                            )}
                            <IconButton label={scope.trash ? t('deleteForever') : t('moveToTrash')} onClick={() => (scope.trash ? actions.destroy(markedItems) : actions.trash(markedItems))}><Trash2 className="w-4 h-4" /></IconButton>
                            <IconButton label={t('clearSelection')} onClick={() => setMarked(new Set())}><X className="w-4 h-4" /></IconButton>
                        </div>
                    ) : (
                        <div className="flex items-center gap-1 pl-3 pr-2 pb-1 min-h-[36px]">
                            <div className="flex-1 min-w-0 flex items-center gap-1">{filters}</div>
                            {scope.trash && shown.length > 0 && <button onClick={() => actions.destroy(shown)} className="px-3 min-h-[30px] rounded-full text-[12px] text-t-alert hover:bg-t-hover">{t('emptyTrash')}</button>}
                            <MenuButton label={t('vaultSortItems')} entries={sortEntries} trigger={() => <IconButton label={t('vaultSortItems')}><ArrowUpDown className="w-4 h-4" /></IconButton>} />
                        </div>
                    )}
                    {vault.problem && <p role="alert" className="mx-3 mb-2 px-3 py-2 rounded-xl text-[12px] text-t-alert border border-t-line">{vault.problem}</p>}
                    <div className="flex-1 min-h-0">
                        {!loaded ? <Skeleton /> : <ItemList sections={sections} selectedId={single ? null : selectedId} marked={marked} onMark={mark} empty={empty}
                            onSelect={item => { if (!editing) setSelectedId(item.id); else toast(t('finishEditing')); }}
                            onEnter={item => { if (onAutofill && pageItems?.some(other => other.id === item.id)) onAutofill(item); }} />}
                    </div>
                </section>
            )}
            {showDetail && <section className="flex-1 min-w-0 h-full">{loaded && detail}</section>}
            {confirming && <Dialog title={t('deleteForeverTitle')} body={confirming.body} confirm={t('deleteForever')} danger onCancel={() => setConfirming(null)}
                onConfirm={() => { const list = confirming.items; setConfirming(null); next(list); setMarked(new Set()); void run('DELETE_ITEMS', { ids: ids(list) }, t('deletedForever')); }} />}
            {naming && <FolderName onCancel={() => setNaming(null)} onSave={name => { const list = naming; setNaming(null); actions.move(list, name); }} />}
        </div>
    );
}

function Skeleton() {
    return (
        <div aria-hidden className="px-4 pt-3 space-y-5 animate-pulse">
            {[0, 1, 2, 3, 4].map(n => (
                <div key={n} className="flex items-center gap-3"><span className="w-9 h-9 rounded-[11px] bg-t-raised" /><span className="flex-1 space-y-2"><span className="block h-3 w-2/3 rounded bg-t-raised" /><span className="block h-2.5 w-1/2 rounded bg-t-raised" /></span></div>
            ))}
        </div>
    );
}

function FolderName({ onSave, onCancel }: { onSave: (name: string) => void; onCancel: () => void }) {
    const [name, setName] = useState('');
    return (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-5 bg-black/50" onMouseDown={onCancel}>
            <form onMouseDown={event => event.stopPropagation()} onSubmit={event => { event.preventDefault(); if (name.trim()) onSave(name); }}
                onKeyDown={event => { if (event.key === 'Escape') { event.stopPropagation(); onCancel(); } }}
                className="w-full max-w-[340px] rounded-3xl bg-t-panel border border-t-line p-6 shadow-[var(--vw-shadow)]">
                <h2 className="text-[16px] font-semibold text-t-ink">{t('newFolder')}</h2>
                <input autoFocus maxLength={40} aria-label={t('folderName')} placeholder={t('folderName')} value={name} onChange={event => setName(event.target.value)}
                    className="mt-4 w-full h-11 px-4 rounded-2xl bg-t-surface border border-t-line text-[14px] text-t-ink outline-none focus:border-t-violet" />
                <div className="mt-5 flex justify-end gap-2"><SoftButton type="button" onClick={onCancel}>{t('actionCancel')}</SoftButton><PrimaryButton type="submit" disabled={!name.trim()}>{t('actionSave')}</PrimaryButton></div>
            </form>
        </div>
    );
}
