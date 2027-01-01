import type { EncryptedVaultItem, VaultSettings } from '../types';
import { DEFAULT_SETTINGS } from '../types';
import { localStore } from '../platform/store';

const VAULT_ITEMS_KEY = 'vw_vault_items';
const SETTINGS_KEY = 'vw_settings';
const SYNC_CURSOR_KEY = 'vw_sync_cursor';

/** The loopback default shipped before vault-warden moved to greencloud. */
const RETIRED_SYNC_URLS = ['http://127.0.0.1:9444/v1', 'http://localhost:9444/v1'];

/**
 * The vault blob is one storage key holding every envelope — tens of MB at a
 * few thousand items — and every read deserializes all of it. The background
 * reads it several times per navigation (badge, matches, save prompts), so the
 * deserialized array is kept and swapped in only after a write succeeds: a
 * failed write must not leave the cache describing storage that never happened.
 * Cleartext-at-rest data, same as storage.local already holds; a suspended
 * event page simply re-reads on wake.
 */
let itemsCache: EncryptedVaultItem[] | null = null;

export async function getEncryptedItems(): Promise<EncryptedVaultItem[]> {
    if (itemsCache) return itemsCache;
    const result = await localStore.get(VAULT_ITEMS_KEY);
    itemsCache = (result[VAULT_ITEMS_KEY] as EncryptedVaultItem[]) ?? [];
    return itemsCache;
}

/**
 * Every change to the stored items goes through here, one at a time.
 *
 * Items live in one array, so a change is read, modify, write. Two of those
 * overlapping — a save landing while sync merges, or two saves in a row — used
 * to end with the second write erasing the first.
 */
let itemsLock: Promise<unknown> = Promise.resolve();

export function mutateEncryptedItems(
    change: (items: readonly EncryptedVaultItem[]) => EncryptedVaultItem[] | null,
): Promise<void> {
    const run = itemsLock.then(async () => {
        const next = change(await getEncryptedItems());
        if (!next) return;
        await localStore.set({ [VAULT_ITEMS_KEY]: next });
        itemsCache = next;
    });
    itemsLock = run.catch(() => undefined);
    return run;
}

export function saveEncryptedItems(changed: EncryptedVaultItem[]): Promise<void> {
    const byId = new Map(changed.map(item => [item.id, item]));
    return mutateEncryptedItems(items => {
        const next = items.map(item => {
            const replacement = byId.get(item.id);
            byId.delete(item.id);
            return replacement ?? item;
        });
        return [...next, ...byId.values()];
    });
}

export function saveEncryptedItem(item: EncryptedVaultItem): Promise<void> {
    return saveEncryptedItems([item]);
}

export function deleteEncryptedItem(id: string): Promise<void> {
    return mutateEncryptedItems(items => items.filter(i => i.id !== id));
}

export async function getSettings(): Promise<VaultSettings> {
    const result = await localStore.get(SETTINGS_KEY);
    const stored = result[SETTINGS_KEY] as (Partial<VaultSettings> & { migratedRetiredSyncUrl?: boolean }) | undefined;
    // Merged rather than returned as-is: a settings blob written by an older
    // version has no key for a newly added setting, and a missing boolean would
    // read as `false` and silently disable the feature it gates.
    const settings = { ...DEFAULT_SETTINGS, ...(stored ?? {}) };

    // Migrate the old loopback default once for pre-greencloud stored blobs,
    // without clobbering a loopback URL that a self-hosted user saves later.
    if (stored && !stored.migratedRetiredSyncUrl && RETIRED_SYNC_URLS.includes(settings.syncServerUrl)) {
        settings.syncServerUrl = DEFAULT_SETTINGS.syncServerUrl;
        await localStore.set({ [SETTINGS_KEY]: { ...settings, migratedRetiredSyncUrl: true } });
    }
    return settings;
}

export async function saveSettings(settings: VaultSettings): Promise<void> {
    await localStore.set({ [SETTINGS_KEY]: { ...settings, migratedRetiredSyncUrl: true } });
}

export async function getSyncCursor(): Promise<string | null> {
    const result = await localStore.get(SYNC_CURSOR_KEY);
    return (result[SYNC_CURSOR_KEY] as string) ?? null;
}

export async function setSyncCursor(cursor: string): Promise<void> {
    await localStore.set({ [SYNC_CURSOR_KEY]: cursor });
}

export function replaceAllEncryptedItems(items: EncryptedVaultItem[]): Promise<void> {
    return mutateEncryptedItems(() => items);
}
