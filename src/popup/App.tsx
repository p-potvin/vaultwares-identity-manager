import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { ArrowLeft, AppWindow, ChevronDown, Folder, Lock, MoreHorizontal, RefreshCw, Settings, ShieldCheck, Trash2, Wand2 } from 'lucide-react';
import type { AddressItem, CardItem, ItemType, LoginItem, VaultItem } from '../types';
import { loginIdentifier } from '../types';
import { t } from '../i18n/strings';
import { getHost, getRegistrableDomain, matchStrength, MATCH_NONE } from '../utils/domain';
import { foldersOf, isTrashed, sitesOf, totpOf } from '../utils/items';
import { generateTotpCode } from '../utils/totp';
import { send } from '../ui/bridge';
import { useVault } from '../ui/useVault';
import { Browser, type Scope } from '../ui/Browser';
import { Generator } from '../ui/Generator';
import { Health } from '../ui/Health';
import { Logo, Opening, Unlock } from '../ui/Unlock';
import { IconButton, MenuButton, PrimaryButton, ToastHost, TYPE_ICON, TYPE_PLURAL, useToast } from '../ui/parts';

interface PageTab { id: number; url: string }

export default function App() {
    return <div className="vw-app h-full overflow-hidden"><ToastHost><Popup /></ToastHost></div>;
}

function Popup() {
    const vault = useVault();
    const toast = useToast();
    const [tab, setTab] = useState<PageTab | null>(null);
    const [pageItems, setPageItems] = useState<VaultItem[]>([]);
    const [scope, setScope] = useState<Scope>({});
    const [screen, setScreen] = useState<'items' | 'generator' | 'health'>('items');
    const [request, setRequest] = useState<{ open: string; nonce: number } | null>(null);

    useEffect(() => { void send<PageTab | null>('GET_ACTIVE_TAB').then(reply => { if (reply.data?.url?.startsWith('http')) setTab(reply.data); }); }, []);
    // Ranked by the background; joined to the list here so both show the same objects.
    useEffect(() => {
        if (!tab || !vault.items) return;
        void send<VaultItem[]>('GET_PAGE_MATCHES', { url: tab.url }).then(reply => {
            const byId = new Map(vault.items!.map(item => [item.id, item]));
            setPageItems((reply.data ?? []).map(item => byId.get(item.id)).filter((item): item is VaultItem => !!item));
        });
    }, [tab, vault.items]);

    const openVault = (query = '') => { void send('OPEN_VAULT', { query }); window.close(); };

    const autofill = useCallback(async (item: VaultItem) => {
        if (!tab) return;
        const error = await fillPage(tab, item);
        if (error) { toast(error, { bad: true }); return; }
        void send('UPDATE_ITEM_LAST_USED', { itemId: item.id });
        window.close();
    }, [tab, toast]);

    const syncNow = async () => {
        toast(t('vaultSyncing'));
        const status = await vault.syncNow();
        toast(status?.state === 'ok' ? t('syncedNow') : status?.error ?? t('vaultSyncFailed'), { bad: status?.state !== 'ok' });
    };

    const live = useMemo(() => (vault.items ?? []).filter(item => !isTrashed(item)), [vault.items]);
    const folders = useMemo(() => foldersOf(live), [live]);

    if (vault.phase === 'loading') return <Opening />;
    if (vault.phase === 'setup') {
        return (
            <div className="h-full flex flex-col items-center justify-center text-center px-10">
                <Logo />
                <h1 className="mt-4 text-[20px] font-semibold">{t('popupWelcomeTitle')}</h1>
                <p className="mt-1 text-[13px] leading-relaxed text-t-dim max-w-[300px]">{t('popupWelcomeBody')}</p>
                <PrimaryButton className="mt-6" onClick={() => { void chrome.tabs.create({ url: chrome.runtime.getURL('onboarding.html') }); window.close(); }}>{t('popupStartSetup')}</PrimaryButton>
            </div>
        );
    }
    if (vault.phase === 'locked') return <div className="h-full flex items-center px-8"><Unlock onUnlocked={vault.opened} /></div>;

    if (screen !== 'items') {
        return (
            <div className="h-full flex flex-col">
                <div className="flex items-center gap-2 px-3 h-14 flex-shrink-0">
                    <IconButton label={t('actionBack')} onClick={() => setScreen('items')}><ArrowLeft className="w-5 h-5" /></IconButton>
                    {screen === 'generator' && <h1 className="text-[16px] font-semibold">{t('vaultNavGenerator')}</h1>}
                </div>
                <div className="flex-1 min-h-0 overflow-y-auto">
                    {screen === 'generator'
                        ? <div className="mx-auto max-w-[440px] px-4 pb-6"><Generator settings={vault.settings} onSettings={vault.saveSettings} history /></div>
                        : <Health items={vault.items ?? []} onOpen={item => { setScope({}); setScreen('items'); setRequest({ open: item.id, nonce: Date.now() }); }} />}
                </div>
            </div>
        );
    }

    const types: (ItemType | undefined)[] = [undefined, 'login', 'passkey', 'card', 'note', 'address', 'totp'];
    const scopeName = scope.trash ? t('trash') : scope.folder ?? (scope.type ? TYPE_PLURAL(scope.type) : t('allItems'));
    return (
        <Browser
            vault={vault}
            scope={scope}
            listWidth={296}
            pageItems={pageItems}
            pageHost={tab ? getHost(tab.url) : undefined}
            pageUrl={tab?.url}
            request={request}
            onAutofill={tab ? item => void autofill(item) : undefined}
            onGenerator={() => setScreen('generator')}
            filters={
                <MenuButton align="left" label={t('showOnly')} trigger={() => (
                    <button className="flex items-center gap-1 min-h-[30px] max-w-[210px] px-2 -ml-1 rounded-full text-[13px] text-t-dim hover:text-t-ink hover:bg-t-hover"><span className="truncate">{scopeName}</span><ChevronDown className="w-3.5 h-3.5 flex-shrink-0" /></button>
                )} entries={[
                    ...types.map(type => {
                        const Glyph = type ? TYPE_ICON[type] : AppWindow;
                        return { label: type ? TYPE_PLURAL(type) : t('allItems'), icon: <Glyph />, checked: scope.type === type && !scope.folder && !scope.trash, onSelect: () => setScope(type ? { type } : {}) };
                    }),
                    ...(folders.length > 0 ? [{ heading: true, label: t('folders') }] : []),
                    ...folders.map(folder => ({ label: folder.name, icon: <Folder />, detail: String(folder.count), checked: scope.folder === folder.name, onSelect: () => setScope({ folder: folder.name }) })),
                    { heading: true, label: '' },
                    { label: t('trash'), icon: <Trash2 />, checked: scope.trash, onSelect: () => setScope({ trash: true }) },
                ]} />
            }
            toolbar={
                <MenuButton label={t('moreActions')} trigger={() => <IconButton label={t('moreActions')}><MoreHorizontal className="w-5 h-5" /></IconButton>} entries={[
                    { label: t('popupOpenVault'), icon: <AppWindow />, onSelect: () => openVault() },
                    { label: t('vaultNavGenerator'), icon: <Wand2 />, onSelect: () => setScreen('generator') },
                    { label: t('healthTitle'), icon: <ShieldCheck />, onSelect: () => setScreen('health') },
                    { label: t('syncNowAction'), icon: <RefreshCw />, onSelect: () => void syncNow() },
                    { label: t('vaultNavSettings'), icon: <Settings />, onSelect: () => openVault('?tab=settings') },
                    { label: t('vaultLockVault'), icon: <Lock />, onSelect: () => void vault.lock() },
                ]} />
            }
        />
    );
}

/**
 * Fills the page, or the embedded frame that holds the form.
 *
 * The page itself is asked first. A login only ever goes to a frame on one of
 * the sites it was saved for: a page can embed anything, and the item must not
 * be handed to all of it. Card forms live in the payment provider's frame as a
 * rule, and there the person has just chosen the card and pressed fill.
 */
function fieldsForAutofill(item: VaultItem): Record<string, string> {
    const totp = totpOf(item);
    const code = totp ? generateTotpCode(totp.secret, totp) : '';
    switch (item.itemType) {
        case 'login': {
            const login = item.data as LoginItem;
            const email = login.email || (login.username?.includes('@') ? login.username : '');
            const username = login.username || loginIdentifier(login);
            return { username, email: email || username, password: login.password || '', totp: code };
        }
        case 'totp':
            return { totp: code };
        case 'card': {
            const card = item.data as CardItem;
            const month = card.expiryMonth ? card.expiryMonth.padStart(2, '0') : '';
            return {
                cardNumber: card.cardNumber || '',
                cardHolder: card.holderName || '',
                cvv: card.cvv || '',
                expiry: month && card.expiryYear ? `${month}/${card.expiryYear.slice(-2)}` : '',
                expiryMonth: month,
                expiryYear: card.expiryYear || '',
            };
        }
        case 'address': {
            const address = item.data as AddressItem;
            return {
                fullName: address.fullName || '',
                street: address.street || '',
                city: address.city || '',
                state: address.state || '',
                zipCode: address.zipCode || '',
                country: address.country || '',
                phone: address.phone || '',
            };
        }
        default:
            return {};
    }
}

async function fillPage(tab: PageTab, item: VaultItem): Promise<string | null> {
    const fields = fieldsForAutofill(item);
    const ask = async (frameId: number): Promise<boolean> => {
        try {
            const reply = await chrome.tabs.sendMessage(
                tab.id,
                { type: 'AUTOFILL', itemType: item.itemType, fields },
                { frameId },
            ) as { success?: boolean } | undefined;
            return !!reply?.success;
        } catch {
            return false;
        }
    };
    const hasPaymentForm = async (frameId: number): Promise<boolean> => {
        try {
            const reply = await chrome.tabs.sendMessage(
                tab.id,
                { type: 'HAS_PAYMENT_FORM' },
                { frameId },
            ) as { hasPayment?: boolean } | undefined;
            return !!reply?.hasPayment;
        } catch {
            return false;
        }
    };
    if (await ask(0)) return null;
    try {
        const tabDomain = getRegistrableDomain(tab.url);
        const frames = await chrome.scripting.executeScript({ target: { tabId: tab.id, allFrames: true }, func: () => location.href });
        for (const frame of frames) {
            if (!frame.frameId) continue;
            const url = String(frame.result ?? '');
            const frameDomain = getRegistrableDomain(url);
            const sameSite = !!tabDomain && frameDomain === tabDomain;
            if (item.itemType === 'card') {
                if (!url.startsWith('https://') && !sameSite) continue;
                if (!sameSite) {
                    if (!await hasPaymentForm(frame.frameId)) continue;
                    const host = getHost(url) || url;
                    if (!window.confirm(t('confirmCardFrameFill', { host }))) continue;
                }
                if (await ask(frame.frameId)) return null;
            } else if (item.itemType === 'address') {
                if (sameSite && await ask(frame.frameId)) return null;
            } else {
                const allowed = sitesOf(item).some(site => matchStrength(site, url) > MATCH_NONE);
                if (allowed && await ask(frame.frameId)) return null;
            }
        }
    } catch {
        // A page extensions may not touch; the message below says enough.
    }
    return t('noFormHere');
}
