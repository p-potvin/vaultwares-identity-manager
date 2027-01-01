import { useCallback, useEffect, useRef, useState } from 'react';
import type { Identity, VaultItem, VaultSettings } from '../types';
import type { SyncStatus } from '../background';
import { applyTheme, send } from './bridge';

export type VaultPhase = 'loading' | 'setup' | 'locked' | 'open';

/** The vault as the popup and the vault page both see it, kept current while they are open. */
export function useVault() {
    const [phase, setPhase] = useState<VaultPhase>('loading');
    const [items, setItems] = useState<VaultItem[] | null>(null);
    const [identities, setIdentities] = useState<Identity[]>([]);
    const [settings, setSettings] = useState<VaultSettings | null>(null);
    const [sync, setSync] = useState<SyncStatus | null>(null);
    const [problem, setProblem] = useState('');
    const phaseRef = useRef(phase);
    phaseRef.current = phase;

    const refresh = useCallback(async () => {
        const [itemsReply, identitiesReply, settingsReply, syncReply] = await Promise.all([
            send<VaultItem[]>('GET_ITEMS'),
            send<Identity[]>('GET_IDENTITIES'),
            send<VaultSettings>('GET_SETTINGS'),
            send<SyncStatus>('GET_SYNC_STATUS'),
        ]);
        if (settingsReply.data) { setSettings(settingsReply.data); applyTheme(settingsReply.data.theme); }
        if (syncReply.data) setSync(syncReply.data);
        // A locked vault answers with an empty list. Showing that would look
        // like the vault had been wiped, so go back to the lock screen.
        if (itemsReply.locked) { setItems(null); setPhase('locked'); return; }
        if (!itemsReply.success) { setProblem(itemsReply.error ?? ''); setItems(current => current ?? []); return; }
        setProblem('');
        setItems(itemsReply.data ?? []);
        setIdentities(identitiesReply.data ?? []);
    }, []);

    useEffect(() => {
        void (async () => {
            const [init, unlocked, settingsReply] = await Promise.all([
                send<{ initialized: boolean }>('INIT_CHECK'),
                send<{ unlocked: boolean }>('GET_UNLOCKED'),
                send<VaultSettings>('GET_SETTINGS'),
            ]);
            if (settingsReply.data) { setSettings(settingsReply.data); applyTheme(settingsReply.data.theme); }
            if (!init.data?.initialized) { setPhase('setup'); return; }
            setPhase(unlocked.data?.unlocked ? 'open' : 'locked');
        })();
    }, []);

    useEffect(() => {
        if (phase !== 'open') return;
        void refresh();
        // Another window, a page or a sync changed something.
        let timer: ReturnType<typeof setTimeout> | undefined;
        const onMessage = (message: { type?: string }) => {
            if (message?.type !== 'VAULT_CHANGED') return;
            clearTimeout(timer);
            timer = setTimeout(() => void refresh(), 80);
        };
        chrome.runtime.onMessage.addListener(onMessage);
        return () => { clearTimeout(timer); chrome.runtime.onMessage.removeListener(onMessage); };
    }, [phase, refresh]);

    const opened = useCallback(() => setPhase('open'), []);
    const lock = useCallback(async () => {
        await send('LOCK');
        setItems(null);
        setPhase('locked');
    }, []);
    const syncNow = useCallback(async () => {
        setSync(current => (current ? { ...current, state: 'syncing' } : current));
        const reply = await send<{ status: SyncStatus }>('SYNC');
        if (reply.data?.status) setSync(reply.data.status);
        return reply.data?.status;
    }, []);
    const saveSettings = useCallback(async (change: Partial<VaultSettings>) => {
        setSettings(current => (current ? { ...current, ...change } : current));
        if (change.theme) applyTheme(change.theme);
        await send('SAVE_SETTINGS', change);
    }, []);

    return { phase, items, identities, settings, sync, problem, refresh, opened, lock, syncNow, saveSettings };
}

export type Vault = ReturnType<typeof useVault>;
