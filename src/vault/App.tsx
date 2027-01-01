import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Folder, LayoutGrid, Lock, Monitor, Pin, RefreshCw, Settings, ShieldCheck, Trash2, Users, Wand2 } from 'lucide-react';
import type { ItemType } from '../types';
import type { SyncStatus } from '../background';
import { t } from '../i18n/strings';
import { foldersOf, isTrashed, kindOf } from '../utils/items';
import { Browser, type Scope } from '../ui/Browser';
import type { EditorStart } from '../ui/ItemEditor';
import { Generator } from '../ui/Generator';
import { Health } from '../ui/Health';
import { Logo, Opening, Unlock } from '../ui/Unlock';
import { useVault } from '../ui/useVault';
import { cx, IconButton, PrimaryButton, ToastHost, TYPE_ICON, TYPE_PLURAL } from '../ui/parts';
import { DevicesPanel } from './DevicesPanel';
import { Identities } from './Identities';
import { KitRestorePanel } from './KitRestorePanel';
import { MasterPasswordRestorePanel } from './MasterPasswordRestorePanel';
import { SettingsPage } from './SettingsPage';

type Page = 'items' | 'health' | 'generator' | 'identities' | 'devices' | 'settings';

export default function App() {
    return <div className="vw-app h-screen overflow-hidden"><ToastHost><VaultPage /></ToastHost></div>;
}

function useNarrow(width: number): boolean {
    const [narrow, setNarrow] = useState(window.innerWidth < width);
    useEffect(() => {
        const measure = () => setNarrow(window.innerWidth < width);
        window.addEventListener('resize', measure);
        return () => window.removeEventListener('resize', measure);
    }, [width]);
    return narrow;
}

function VaultPage() {
    const vault = useVault();
    const params = useMemo(() => new URLSearchParams(window.location.search), []);
    const [page, setPage] = useState<Page>(params.get('tab') === 'settings' ? 'settings' : 'items');
    const [scope, setScope] = useState<Scope>({});
    const [request, setRequest] = useState<{ open?: string; create?: EditorStart; nonce: number } | null>(() => {
        // Opened by "save this login" on a page, or by an item in the popup.
        if (params.get('action') === 'create') return { create: { kind: 'login', url: params.get('url') ?? undefined }, nonce: 1 };
        return params.get('item') ? { open: params.get('item')!, nonce: 1 } : null;
    });
    // The browser's Back and Forward move between sections, not out of the vault.
    useEffect(() => {
        const restore = (event: PopStateEvent) => {
            setPage(event.state?.page ?? 'items');
            setScope(event.state?.scope ?? {});
        };
        window.addEventListener('popstate', restore);
        return () => window.removeEventListener('popstate', restore);
    }, []);
    const iconsOnly = useNarrow(980);
    const single = useNarrow(720);

    const live = useMemo(() => (vault.items ?? []).filter(item => !isTrashed(item)), [vault.items]);
    const folders = useMemo(() => foldersOf(live), [live]);
    const counts = useMemo(() => {
        const byType = new Map<ItemType, number>();
        for (const item of live) byType.set(kindOf(item), (byType.get(kindOf(item)) ?? 0) + 1);
        return byType;
    }, [live]);
    const trashCount = (vault.items ?? []).length - live.length;

    if (vault.phase === 'loading') return <Opening />;
    if (vault.phase === 'setup') {
        return (
            <div className="h-full flex flex-col items-center justify-center text-center px-8">
                <Logo />
                <h1 className="mt-4 text-[20px] font-semibold">{t('vaultNotSetUp')}</h1>
                <p className="mt-1 text-[13px] leading-relaxed text-t-dim max-w-[340px]">{t('vaultNotSetUpBody')}</p>
                <PrimaryButton className="mt-6" onClick={() => { window.location.href = chrome.runtime.getURL('onboarding.html'); }}>{t('actionStartSetup')}</PrimaryButton>
            </div>
        );
    }
    if (vault.phase === 'locked') return <LockScreen onUnlocked={vault.opened} />;

    const go = (nextPage: Page, nextScope: Scope = {}) => {
        window.history.pushState({ page: nextPage, scope: nextScope }, '');
        setPage(nextPage);
        setScope(nextScope);
    };
    const at = (test: Scope) => page === 'items' && test.type === scope.type && test.folder === scope.folder && !!test.pinned === !!scope.pinned && !!test.trash === !!scope.trash;
    const types: ItemType[] = ['login', 'passkey', 'card', 'note', 'address', 'totp'];

    const link = (key: string, label: string, icon: React.ReactNode, active: boolean, onClick: () => void, count?: number) => (
        <button key={key} onClick={onClick} aria-current={active ? 'page' : undefined} aria-label={label} title={iconsOnly ? label : undefined}
            className={cx('w-full flex items-center gap-3 h-9 rounded-xl text-[13px] text-left', iconsOnly ? 'justify-center' : 'px-3', active ? 'bg-t-selected text-t-ink font-medium' : 'text-t-dim hover:text-t-ink hover:bg-t-hover')}>
            <span className={cx('[&>svg]:w-[18px] [&>svg]:h-[18px] flex-shrink-0', active && 'text-t-violet')}>{icon}</span>
            {!iconsOnly && <span className="flex-1 min-w-0 truncate">{label}</span>}
            {!iconsOnly && !!count && <span className="text-[12px] tabular-nums text-t-dim">{count}</span>}
        </button>
    );

    return (
        <div className="h-full flex">
            <nav aria-label={t('vaultNavVault')} className={cx('h-full flex-shrink-0 flex flex-col bg-t-surface border-r border-t-line', iconsOnly ? 'w-[60px] px-2' : 'w-[232px] px-3')}>
                <div className={cx('flex items-center gap-3 h-14 flex-shrink-0', iconsOnly ? 'justify-center' : 'px-2')}>
                    <Logo size={26} />{!iconsOnly && <span className="text-[14px] font-semibold text-t-ink">VaultWares</span>}
                </div>
                <div className="flex-1 min-h-0 overflow-y-auto pb-3 flex flex-col gap-0.5">
                    {link('all', t('allItems'), <LayoutGrid />, at({}), () => go('items'), live.length)}
                    {live.some(item => item.metadata.favorite) && link('pinned', t('pinned'), <Pin />, at({ pinned: true }), () => go('items', { pinned: true }), live.filter(item => item.metadata.favorite).length)}
                    {types.map(type => { const Glyph = TYPE_ICON[type]; return link(type, TYPE_PLURAL(type), <Glyph />, at({ type }), () => go('items', { type }), counts.get(type)); })}
                    {folders.length > 0 && <Gap label={iconsOnly ? '' : t('folders')} />}
                    {folders.map(folder => link(`f:${folder.name}`, folder.name, <Folder />, at({ folder: folder.name }), () => go('items', { folder: folder.name }), folder.count))}
                    <Gap label="" />
                    {link('health', t('healthNav'), <ShieldCheck />, page === 'health', () => go('health'))}
                    {link('generator', t('vaultNavGenerator'), <Wand2 />, page === 'generator', () => go('generator'))}
                    {link('identities', t('vaultIdentitiesTitle'), <Users />, page === 'identities', () => go('identities'), vault.identities.length)}
                    {link('trash', t('trash'), <Trash2 />, at({ trash: true }), () => go('items', { trash: true }), trashCount)}
                    <Gap label="" />
                    {link('devices', t('vaultNavDevices'), <Monitor />, page === 'devices', () => go('devices'))}
                    {link('settings', t('vaultNavSettings'), <Settings />, page === 'settings', () => go('settings'))}
                </div>
                <div className={cx('flex-shrink-0 border-t border-t-line py-2 flex items-center', iconsOnly && 'flex-col')}>
                    {!iconsOnly && <SyncLine status={vault.sync} />}
                    <IconButton label={t('syncNowAction')} disabled={vault.sync?.state === 'syncing'} onClick={async () => { await vault.syncNow(); await vault.refresh(); }}>
                        <RefreshCw className={cx('w-[18px] h-[18px]', vault.sync?.state === 'syncing' && 'animate-spin')} />
                    </IconButton>
                    <IconButton label={t('vaultLockVault')} onClick={() => void vault.lock()}><Lock className="w-[18px] h-[18px]" /></IconButton>
                </div>
            </nav>
            <main className="flex-1 min-w-0 h-full">
                {page === 'items' && <Browser vault={vault} scope={scope} listWidth={340} single={single} request={request} initialQuery={params.get('search') ?? ''}
                    onGenerator={() => go('generator')}
                    filters={<h1 className="text-[13px] text-t-dim truncate">{scope.trash ? t('trash') : scope.pinned ? t('pinned') : scope.folder ?? (scope.type ? TYPE_PLURAL(scope.type) : t('allItems'))}</h1>} />}
                {page === 'health' && <Health items={vault.items ?? []} onOpen={item => { setRequest({ open: item.id, nonce: Date.now() }); go('items'); }} />}
                {page === 'generator' && <Page title={t('vaultNavGenerator')}><Generator settings={vault.settings} onSettings={vault.saveSettings} history /></Page>}
                {page === 'identities' && <Identities vault={vault} onOpenItem={item => { setRequest({ open: item.id, nonce: Date.now() }); go('items'); }}
                    onNewItem={() => { setRequest({ create: { kind: 'login' }, nonce: Date.now() }); go('items'); }} />}
                {page === 'devices' && <div className="h-full overflow-y-auto"><div className="mx-auto max-w-[880px] px-6 py-6"><DevicesPanel onOpenSettings={() => go('settings')} /></div></div>}
                {page === 'settings' && <SettingsPage vault={vault} />}
            </main>
        </div>
    );
}

const Gap = ({ label }: { label: string }) => <div className={cx('px-3 text-[12px] text-t-dim flex-shrink-0', label ? 'pt-4 pb-1' : 'pt-3')}>{label}</div>;

function Page({ title, children }: { title: string; children: React.ReactNode }) {
    return <div className="h-full overflow-y-auto"><div className="mx-auto max-w-[520px] px-6 py-6"><h1 className="mb-5 text-[22px] font-semibold text-t-ink">{title}</h1>{children}</div></div>;
}

function LockScreen({ onUnlocked }: { onUnlocked: () => void }) {
    const [restoring, setRestoring] = useState<'kit' | 'password' | null>(null);
    const restored = useCallback(() => { setRestoring(null); onUnlocked(); }, [onUnlocked]);
    return (
        <div className="h-full overflow-y-auto flex flex-col items-center px-6 py-10">
            <div className="w-full my-auto flex flex-col items-center gap-6">
                {restoring ? (
                    <div className="w-full max-w-[400px] rounded-3xl bg-t-panel border border-t-line p-6">
                        {restoring === 'kit' ? <KitRestorePanel onRestored={restored} /> : <MasterPasswordRestorePanel onRestored={restored} />}
                        <button onClick={() => setRestoring(null)} className="mt-4 text-[13px] text-t-accent hover:underline">{t('actionBack')}</button>
                    </div>
                ) : (
                    <>
                        <Unlock onUnlocked={onUnlocked} />
                        <div className="flex flex-col items-center gap-2 text-[13px]">
                            <button onClick={() => setRestoring('kit')} className="text-t-dim hover:text-t-ink">{t('kitRestoreLink')}</button>
                            <button onClick={() => setRestoring('password')} className="text-t-dim hover:text-t-ink">{t('mpRestoreLink')}</button>
                        </div>
                    </>
                )}
            </div>
        </div>
    );
}

function relativeTime(iso: string): string {
    const seconds = Math.max(0, Math.round((Date.now() - new Date(iso).getTime()) / 1000));
    if (seconds < 60) return t('vaultJustNow');
    const minutes = Math.round(seconds / 60);
    if (minutes < 60) return t('vaultMinutesAgo', { n: String(minutes) });
    const hours = Math.round(minutes / 60);
    if (hours < 24) return t('vaultHoursAgo', { n: String(hours) });
    return t('vaultDaysAgo', { n: String(Math.round(hours / 24)) });
}

function SyncLine({ status }: { status: SyncStatus | null }) {
    const failed = status?.state === 'error';
    const text = status?.state === 'syncing' ? t('vaultSyncing')
        : failed ? t('vaultSyncFailed')
        : status?.lastSuccessAt ? t('vaultSyncedAt', { time: relativeTime(status.lastSuccessAt) }) : t('vaultNotSyncedYet');
    return <p title={failed ? status?.error ?? undefined : undefined} className={cx('flex-1 min-w-0 px-2 text-[12px] truncate', failed ? 'text-t-alert' : 'text-t-dim')}>{text}</p>;
}
