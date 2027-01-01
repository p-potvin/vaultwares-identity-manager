import { initKeychain, wrapAndStoreMasterKey, clearWrappedMasterKey, unwrapMasterKey, setCachedMasterKey, getCachedMasterKey, setLockDeadline, onMasterKeyCleared, setDeviceId, getKeychain, isInitialized, getKemPublicKey, getSigKeyPair, getKemSecretKey, clearKeychain } from '../crypto/keychain';
import { OpenedItems } from '../utils/opened-items';
import { createEnvelope, openEnvelope, createVaultItem } from '../crypto/envelope';
import { generateRecoveryKit, downloadRecoveryKit, parseRecoveryKit, restoreFromRecoveryKit } from '../crypto/recovery';
import { getEncryptedItems, saveEncryptedItems, saveEncryptedItem, mutateEncryptedItems, replaceAllEncryptedItems, getSettings, saveSettings, setSyncCursor } from '../utils/storage';
// Static on purpose. A dynamic import() here compiles to webpack's <script>-tag
// chunk loader, and an MV3 service worker has no `document`: on Chrome every
// handler that used one failed with "document is not defined" (page matches)
// or never answered (save prompt).
import { siteStrength } from '../utils/items';
import { matchStrength, MATCH_NONE, MATCH_EXACT, normalizeDomain, getFullDomain, getRegistrableDomain, normalizeStoredUrl } from '../utils/domain';
import { withFolder } from '../utils/items';
import { getEncryptedIdentities, saveEncryptedIdentity, deleteEncryptedIdentity, replaceAllEncryptedIdentities, encryptIdentity, decryptIdentity } from '../utils/identity-storage';
import { register as apiRegister } from '../api/auth';
import { enqueueCreate, enqueueUpdate, enqueueDelete, fullSync, startAutoSync, syncSoon, syncIfStale, clearQueue, VERIFIED_KEY } from '../api/sync-queue';
import { generateIdentity as generateIdentityApi } from '../api/generation';
import { fetchAccountKey, putAccountKey, getIdentityVaultId, fetchSealedKeychain, putSealedKeychain, fetchWhoami, fetchDevices } from '../api/warden';
import { buildEnrollment, validateMasterPassword, type EnrollmentState } from '../crypto/enrollment';
import { openAccountKeyBlob, openPortableKeychain, fromPortableKeychain } from '../crypto/account-key';
import { prepareCeremony, performCreate, performGet, isRelatedRpId, WebAuthnError, type PasskeyRecord, type VaultAccess } from '../webauthn/service';
import { isRpIdAllowed } from '../webauthn/authenticator';
import type { SerializedCreationOptions, SerializedRequestOptions } from '../webauthn/types';
import { localStore, sessionStore } from '../platform/store';
import { t } from '../i18n/strings';
import { PASSWORD_HISTORY_LIMIT } from '../types';
import type { VaultItem, EncryptedVaultItem, ItemType, VaultItemData, VaultItemMetadata, VaultSettings, RecoveryKit, Identity, GeneratedIdentityData, PasskeyItem, LoginItem } from '../types';

export type MessageType =
    | 'INIT_CHECK'
    | 'SETUP_ACCOUNT'
    | 'UNLOCK'
    | 'LOCK'
    | 'GET_UNLOCKED'
    | 'GET_ITEMS'
    | 'GET_ITEM_SUMMARY'
    | 'GET_IDENTIFIER_SUGGESTIONS'
    | 'CREATE_ITEM'
    | 'UPDATE_ITEM'
    | 'CREATE_ITEMS'
    | 'DELETE_ITEMS'
    | 'TRASH_ITEMS'
    | 'RESTORE_ITEMS'
    | 'MOVE_ITEMS'
    | 'PIN_ITEM'
    | 'EXCLUDE_SITE'
    | 'GET_GENERATED_PASSWORDS'
    | 'REMEMBER_GENERATED_PASSWORD'
    | 'GET_SETTINGS'
    | 'SAVE_SETTINGS'
    | 'GENERATE_RECOVERY_KIT'
    | 'DOWNLOAD_RECOVERY_KIT'
    | 'RESTORE_FROM_KIT'
    | 'SYNC'
    | 'GET_PAGE_MATCHES'
    | 'GET_ACTIVE_TAB'
    | 'OPEN_POPUP_CREATE'
    | 'GET_IDENTITIES'
    | 'CREATE_IDENTITY'
    | 'UPDATE_IDENTITY'
    | 'DELETE_IDENTITY'
    | 'GENERATE_IDENTITY'
    | 'ASSIGN_ITEM_TO_IDENTITY'
    | 'UNASSIGN_ITEM_FROM_IDENTITY'
    | 'UPDATE_ITEM_LAST_USED'
    | 'WEBAUTHN_PREPARE'
    | 'WEBAUTHN_CREATE'
    | 'WEBAUTHN_GET'
    | 'OPEN_VAULT_UNLOCK'
    | 'OPEN_VAULT'
    | 'GET_SYNC_STATUS'
    | 'GET_PAGE_IDENTITIES'
    | 'TOUCH_IDENTITY'
    | 'NOTE_IDENTIFIER'
    | 'QUEUE_SAVE_PROMPT'
    | 'GET_PENDING_SAVE'
    | 'CLEAR_PENDING_SAVE'
    | 'SAVE_LOGIN_FROM_PAGE'
    | 'GET_ENROLLMENT_STATE'
    | 'ENROLL_MASTER_PASSWORD'
    | 'BOOTSTRAP_FROM_MASTER_PASSWORD'
    | 'RESET_DEVICE'
    | 'TEST_SYNC_CONNECTION'
    | 'GET_DEVICES';

export interface Message {
    type: MessageType;
    payload?: any;
}

export interface MessageResponse {
    success: boolean;
    data?: any;
    error?: string;
    /** Set for WebAuthn failures so the page can throw the right DOMException. */
    errorName?: string;
    /** False when vault-warden could not be reached for this answer. */
    reachable?: boolean;
    /**
     * The vault was locked, so `data` is empty because nothing could be
     * decrypted — not because there is nothing stored.
     *
     * Without this the UI cannot tell those two apart and renders its empty
     * state, which looks exactly like the vault has been wiped.
     */
    locked?: boolean;
}

let lockTimer: ReturnType<typeof setTimeout> | null = null;

/* ------------------------------------------------- decrypted-item cache */

/**
 * Opened items, keyed by id and validated against the envelope signature.
 *
 * Opening an envelope is an ML-DSA-65 verify plus an ML-KEM-768 decapsulation,
 * ~4ms per item in the service worker. Every page load asks for matches and
 * every popup open asked for the whole list, so a 1,000-item vault re-did ~4s
 * of PQC work each time. A re-encrypted item always carries a fresh signature,
 * so a signature mismatch is a reliable "changed since cached" signal, including
 * for items replaced by sync.
 *
 * Holds plaintext only while unlocked — the same exposure as the master key
 * already cached in this worker — and is dropped on lock.
 */
const openedItems = new OpenedItems(getCachedMasterKey);
const DRAFT_SESSION_KEY = 'vw_draft';

onMasterKeyCleared(() => {
    openedItems.clear();
    void sessionStore.remove([DRAFT_SESSION_KEY, GENERATED_KEY, PENDING_SAVE_KEY, NOTED_IDENTIFIER_KEY]).catch(() => {});
});

/**
 * When each item was last filled or copied on this device.
 *
 * Kept beside the vault rather than in it: re-sealing, re-signing and
 * rewriting every stored item to note one timestamp made each fill cost as
 * much as an edit.
 */
const LAST_USED_KEY = 'vw_last_used';
let lastUsed: Promise<Record<string, string>> | null = null;

/** One read shared by every caller, so two of them never write from different copies. */
function getLastUsed(): Promise<Record<string, string>> {
    lastUsed ??= localStore.get(LAST_USED_KEY).then(
        stored => (stored[LAST_USED_KEY] as Record<string, string>) ?? {},
        error => { lastUsed = null; throw error; },
    );
    return lastUsed;
}

function withLastUsed(item: VaultItem, used: Record<string, string>): VaultItem {
    const here = used[item.id];
    return here && here > (item.lastUsedAt ?? '') ? { ...item, lastUsedAt: here } : item;
}

/** Tells any open vault page or popup that what it shows is out of date. */
function announceChange(): void {
    chrome.runtime.sendMessage({ type: 'VAULT_CHANGED' }).catch(() => { /* nobody is listening */ });
}

interface VaultKeys {
    kemPublicKey: Uint8Array;
    kemSecretKey: Uint8Array;
    sigPublicKey: Uint8Array;
    sigSecretKey: Uint8Array;
    deviceId: string;
}

/** The key that opens items, once the ones opened before are back in memory. */
async function unlockedKemKey(): Promise<Uint8Array | null> {
    await openedItems.load();
    return getKemSecretKey();
}

/** Every key needed to read and write items. Throws while the vault is locked. */
async function getVaultKeys(): Promise<VaultKeys> {
    const [keychain, kemPublicKey, kemSecretKey, sig] = await Promise.all([
        getKeychain(), getKemPublicKey(), unlockedKemKey(), getSigKeyPair(),
    ]);
    if (!keychain?.deviceId) throw new Error('No device ID');
    if (!kemPublicKey || !kemSecretKey || !sig) throw new Error('The vault is locked');
    return { kemPublicKey, kemSecretKey, sigPublicKey: sig.publicKey, sigSecretKey: sig.secretKey, deviceId: keychain.deviceId };
}

/** Seals items, stores them and sends them on their way. */
async function storeItems(items: VaultItem[], keys: VaultKeys, isNew = false): Promise<void> {
    const sealed = items.map(item => createEnvelope(item, keys.kemPublicKey, keys.sigSecretKey, keys.deviceId));
    await saveEncryptedItems(sealed);
    for (const item of sealed) await (isNew ? enqueueCreate(item) : enqueueUpdate(item));
    syncSoon();
    announceChange();
}

/** Applies `change` to stored items by id and saves them with a new date. */
async function changeItems(ids: string[], change: (item: VaultItem) => VaultItem): Promise<VaultItem[]> {
    const keys = await getVaultKeys();
    const wanted = new Set(ids);
    const now = new Date().toISOString();
    const changed = (await getEncryptedItems())
        .filter(enc => wanted.has(enc.id) && !enc.deletedAt)
        .map(enc => ({ ...change(openItem(enc, keys.kemSecretKey, keys.sigPublicKey)), updatedAt: now }));
    if (changed.length === 0) throw new Error('Item not found');
    await storeItems(changed, keys);
    return changed;
}

/** Runs a handler and turns whatever it throws into a failed response. */
async function respond(run: () => Promise<unknown>): Promise<MessageResponse> {
    try {
        return { success: true, data: await run() };
    } catch (e) {
        return { success: false, error: (e as Error).message };
    }
}

function openItem(enc: EncryptedVaultItem, kemSecretKey: Uint8Array, sigPublicKey: Uint8Array): VaultItem {
    const hit = openedItems.get(enc);
    if (hit) return hit;
    const item = openEnvelope(enc, kemSecretKey, sigPublicKey);
    openedItems.set(enc, item);
    return item;
}

/* --------------------------------------------------------- vault tab */

/**
 * Opens the vault, reusing the tab if one is already open.
 *
 * Every entry point used to call `chrome.tabs.create`, so following a few
 * "create item for this site" links left a row of identical vault tabs, each
 * with its own unlock state and stale item list.
 */
async function openVaultTab(query = ''): Promise<void> {
    const url = chrome.runtime.getURL(`vault.html${query}`);
    const existing = await chrome.tabs.query({ url: chrome.runtime.getURL('vault.html') + '*' });

    const tab = existing[0];
    if (tab?.id !== undefined) {
        await chrome.tabs.update(tab.id, { url, active: true });
        if (tab.windowId !== undefined) {
            await chrome.windows.update(tab.windowId, { focused: true });
        }
        return;
    }
    await chrome.tabs.create({ url });
}

/** The page that sent the user here to unlock, so they land back on it. */
const RETURN_TAB_KEY = 'vw_return_tab';
const RETURN_TAB_TTL_MS = 5 * 60 * 1000;

async function returnToWaitingTab(): Promise<void> {
    const waiting = (await chrome.storage.session.get(RETURN_TAB_KEY))[RETURN_TAB_KEY] as { tabId: number; at: number } | undefined;
    if (!waiting) return;
    await chrome.storage.session.remove(RETURN_TAB_KEY);
    if (Date.now() - waiting.at > RETURN_TAB_TTL_MS) return;
    const tab = await chrome.tabs.update(waiting.tabId, { active: true }).catch(() => undefined);
    if (tab?.windowId !== undefined) await chrome.windows.update(tab.windowId, { focused: true });
}

/* ------------------------------------------------------- toolbar cue */

let badgeTimer: ReturnType<typeof setTimeout> | null = null;

/**
 * Marks a successful save on the toolbar icon.
 *
 * Deliberately a small dot rather than a count or a word: it should read as
 * "that worked" at a glance and not demand attention. It lingers well past a
 * toast because the user is usually still on the page, mid-flow, and looks up
 * only after finishing what they were doing.
 */
function flashSavedBadge(): void {
    if (badgeTimer) clearTimeout(badgeTimer);

    void chrome.action.setBadgeText({ text: '•' });
    void chrome.action.setBadgeBackgroundColor({ color: '#D6A441' });
    if (chrome.action.setBadgeTextColor) {
        void chrome.action.setBadgeTextColor({ color: '#0b0813' });
    }

    badgeTimer = setTimeout(() => {
        void chrome.action.setBadgeText({ text: '' });
        badgeTimer = null;
    }, 20_000);
}

/**
 * Shows how many vault items match the tab's domain, so the user knows the
 * vault has something for the page before clicking the icon. Cleared on
 * chrome:// and extension pages, where "matches" means nothing.
 */
async function updateTabBadge(tabId?: number, url?: string): Promise<void> {
    try {
        let targetTabId = tabId;
        let targetUrl = url;

        if (targetTabId === undefined) {
            const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
            if (!tab?.id) return;
            targetTabId = tab.id;
            targetUrl = tab.url;
        } else if (!targetUrl) {
            try {
                const tab = await chrome.tabs.get(targetTabId);
                targetUrl = tab.url;
            } catch {
                return;
            }
        }

        if (!targetUrl || /^(about|chrome|moz-extension|edge|chrome-extension):/.test(targetUrl)) {
            await chrome.action.setBadgeText({ text: '', tabId: targetTabId });
            return;
        }

        const matches = await handleGetPageMatches({ url: targetUrl });
        const count = matches.success ? (matches.data as unknown[] | undefined)?.length ?? 0 : 0;

        if (count > 0) {
            await chrome.action.setBadgeText({ text: String(count), tabId: targetTabId });
            await chrome.action.setBadgeBackgroundColor({ color: '#D6A441', tabId: targetTabId });
            if (chrome.action.setBadgeTextColor) {
                await chrome.action.setBadgeTextColor({ color: '#0b0813', tabId: targetTabId });
            }
        } else {
            await chrome.action.setBadgeText({ text: '', tabId: targetTabId });
        }
    } catch {
        // Tab may have closed or be unavailable; a badge is never worth an error.
    }
}

chrome.tabs.onActivated.addListener(info => { void updateTabBadge(info.tabId); });
chrome.tabs.onUpdated.addListener((tabId, changeInfo, tab) => {
    if (changeInfo.status === 'complete' || changeInfo.url) {
        void updateTabBadge(tabId, changeInfo.url || tab?.url);
    }
});

/**
 * Pushes the auto-lock back by the configured idle time.
 *
 * The timer only locks promptly while this worker happens to be alive; the
 * deadline persisted by `setLockDeadline` is what actually enforces the lock
 * after the worker has been evicted (see keychain.ts).
 */
async function resetLockTimer(): Promise<void> {
    if (lockTimer) clearTimeout(lockTimer);
    lockTimer = null;
    const settings = await getSettings();
    if (settings.autoLockMinutes > 0) {
        const ms = settings.autoLockMinutes * 60 * 1000;
        await setLockDeadline(Date.now() + ms);
        lockTimer = setTimeout(() => { void setCachedMasterKey(null); }, ms);
    } else {
        await setLockDeadline(null);
    }
}

/** Messages that mean someone is using the vault, so the idle lock restarts. */
const ACTIVITY_MESSAGES = new Set<string>([
    'GET_ITEMS', 'GET_ITEM_SUMMARY', 'CREATE_ITEM', 'CREATE_ITEMS', 'UPDATE_ITEM', 'DELETE_ITEMS', 'TRASH_ITEMS', 'RESTORE_ITEMS', 'MOVE_ITEMS', 'PIN_ITEM',
    'GET_IDENTITIES', 'CREATE_IDENTITY', 'UPDATE_IDENTITY', 'DELETE_IDENTITY', 'UPDATE_ITEM_LAST_USED',
    'SAVE_LOGIN_FROM_PAGE', 'WEBAUTHN_CREATE', 'WEBAUTHN_GET',
]);

async function handleSetupAccount(payload: { email: string; pin: string }): Promise<MessageResponse> {
    try {
        const { kemPublicKey, sigPublicKey, masterKey } = await initKeychain();
        await wrapAndStoreMasterKey(masterKey, payload.pin);

        // Vault sync is local (see api/sync.ts), so account registration with the
        // cloud is optional. Try it for the AI-generation account, but fall back
        // to a locally-generated device id so the extension works fully offline.
        let deviceId: string;
        let deviceRole = 'master';
        try {
            const resp = await apiRegister({
                email: payload.email,
                kemPublicKey,
                sigPublicKey,
                deviceName: navigator.userAgent.includes('Firefox') ? 'Firefox Browser' : 'Chrome Browser',
                deviceClass: 'browser',
                platform: navigator.platform,
            });
            deviceId = resp.deviceId;
            deviceRole = resp.deviceRole;
        } catch (e) {
            console.warn('Cloud registration unavailable, continuing local-only:', (e as Error).message);
            deviceId = crypto.randomUUID();
        }

        await setDeviceId(deviceId);
        await setCachedMasterKey(masterKey);
        await resetLockTimer();

        return { success: true, data: { deviceId, deviceRole } };
    } catch (e) {
        return { success: false, error: (e as Error).message };
    }
}

async function handleUnlock(payload: { pin: string }): Promise<MessageResponse> {
    // The auto-unlocker and an Enter press can request the same PIN within the
    // same second; one derivation serves both instead of two 64 MiB Argon2id
    // passes racing in one worker. Different PINs serialize for the same
    // reason — memory, not just CPU.
    if (inFlightUnlock?.pin === payload.pin) return inFlightUnlock.promise;
    const promise = unlockChain.then(async (): Promise<MessageResponse> => {
        try {
            const masterKey = await unwrapMasterKey(payload.pin);
            if (!masterKey) {
                return { success: false, error: 'Invalid PIN' };
            }
            await setCachedMasterKey(masterKey);
            await resetLockTimer();
            void returnToWaitingTab();
            void updateTabBadge();
            // Someone is about to look at the vault: make sure it is current.
            void syncIfStale(30_000);
            return { success: true };
        } catch (e) {
            return { success: false, error: (e as Error).message };
        }
    });
    inFlightUnlock = { pin: payload.pin, promise };
    unlockChain = promise.then(() => {
        if (inFlightUnlock?.promise === promise) inFlightUnlock = null;
    });
    return promise;
}

let unlockChain: Promise<unknown> = Promise.resolve();
let inFlightUnlock: { pin: string; promise: Promise<MessageResponse> } | null = null;

async function handleLock(): Promise<MessageResponse> {
    await setCachedMasterKey(null);
    if (lockTimer) clearTimeout(lockTimer);
    void updateTabBadge();
    return { success: true };
}

async function handleGetUnlocked(): Promise<MessageResponse> {
    const key = await getCachedMasterKey();
    return { success: true, data: { unlocked: key !== null } };
}

/**
 * Destroys every key this device holds, so onboarding starts from nothing.
 *
 * This is key *rotation*, which the vault otherwise had no way to do: the KEM
 * and signing keypairs are generated once at onboarding and there was no path
 * to replace them. A leaked recovery kit — which carries both secret keys under
 * the master key, plus the master key under a four-character PIN — cannot be
 * answered any other way, because every item is sealed to that KEM public key.
 *
 * Deliberately local-only and deliberately destructive. Items on the server are
 * left alone: they are sealed to the old keypair and unreadable after this, so
 * deleting them is a separate decision made with the vault still open, not a
 * side effect of resetting a device. `confirm` must be the literal string
 * below, because a mis-sent message must not be able to erase a vault.
 */
async function handleResetDevice(payload: { confirm?: string } | undefined): Promise<MessageResponse> {
    if (payload?.confirm !== 'RESET') {
        return { success: false, error: 'reset requires an explicit confirmation' };
    }
    try {
        await clearKeychain();
        await openedItems.erase();
        lastUsed = null;
        await localStore.remove([ENROLLED_AT_KEY, LAST_USED_KEY, VERIFIED_KEY]);
        await sessionStore.remove([DRAFT_SESSION_KEY, GENERATED_KEY, PENDING_SAVE_KEY, NOTED_IDENTIFIER_KEY]).catch(() => {});
        await replaceAllEncryptedItems([]);
        await replaceAllEncryptedIdentities([]);
        await clearQueue();
        await setSyncCursor('');
        if (lockTimer) clearTimeout(lockTimer);
        announceChange();
        return { success: true };
    } catch (e) {
        return { success: false, error: (e as Error).message };
    }
}

async function handleGetItems(): Promise<MessageResponse> {
    try {
        const encryptedItems = await getEncryptedItems();
        const kemSecretKey = await unlockedKemKey();
        const sigKp = await getSigKeyPair();

        if (!kemSecretKey || !sigKp) {
            return { success: false, error: 'Keychain not initialized' };
        }

        const masterKey = await getCachedMasterKey();
        if (!masterKey) {
            return { success: false, error: 'Vault is locked', locked: true };
        }

        const used = await getLastUsed();
        openedItems.keepOnly(new Set(encryptedItems.filter(enc => !enc.deletedAt).map(enc => enc.id)));
        const items: VaultItem[] = [];
        for (const enc of encryptedItems) {
            if (enc.deletedAt) continue;
            try {
                items.push(withLastUsed(openItem(enc, kemSecretKey, sigKp.publicKey), used));
            } catch (e) {
                console.error('Failed to decrypt item:', enc.id, e);
            }
        }

        return { success: true, data: items };
    } catch (e) {
        return { success: false, error: (e as Error).message };
    }
}

/**
 * Keeps the stored URL in cleartext metadata on every login write, so page
 * matching can rank from the envelope alone. Older items only carry the
 * registrable domain in metadata and still match at that level; decrypting
 * every login to peek at its URL cost seconds per badge update on a
 * 1,650-item vault, and gigabytes of garbage with it.
 */
function withNormalizedLoginUrl(itemType: ItemType, data: VaultItemData, metadata: VaultItemMetadata): VaultItemMetadata {
    if (itemType !== 'login') return metadata;
    const { url, urls } = data as LoginItem;
    const next: VaultItemMetadata = { ...metadata };
    delete next.url;
    delete next.urls;
    delete next.domain;
    if (url) {
        next.url = normalizeStoredUrl(url);
        next.domain = normalizeDomain(url);
    } else if (metadata.domain) {
        // Old imports recorded the site here and left the address empty.
        next.domain = metadata.domain;
    }
    const others = (urls ?? []).map(normalizeStoredUrl).filter(Boolean);
    if (others.length > 0) next.urls = others;
    return next;
}

/**
 * Counts for the popup, read from envelope metadata without decrypting.
 *
 * The popup used to call GET_ITEMS — decrypting and shipping every password in
 * the vault over runtime messaging — only to display `items.length`.
 */
async function handleGetItemSummary(): Promise<MessageResponse> {
    const masterKey = await getCachedMasterKey();
    if (!masterKey) return { success: true, data: { count: 0 }, locked: true };
    const count = (await getEncryptedItems()).filter(enc => !enc.deletedAt && !enc.envelope.metadata.trashedAt).length;
    return { success: true, data: { count } };
}

type NewItem = { itemType: ItemType; data: VaultItemData; metadata: VaultItemMetadata };

function handleCreateItems(payload: { items: NewItem[] }): Promise<MessageResponse> {
    return respond(async () => {
        const keys = await getVaultKeys();
        const items = payload.items.map(({ itemType, data, metadata }) =>
            createVaultItem(itemType, data, withNormalizedLoginUrl(itemType, data, metadata), keys.deviceId));
        await storeItems(items, keys, true);
        flashSavedBadge();
        return items;
    });
}

async function handleCreateItem(payload: NewItem): Promise<MessageResponse> {
    const response = await handleCreateItems({ items: [payload] });
    return response.success ? { ...response, data: response.data[0] } : response;
}

/** Keeps the password being replaced, so a bad change can be undone. */
function withPasswordHistory(before: VaultItem, data: VaultItemData, now: string): VaultItemData {
    if (before.itemType !== 'login') return data;
    const old = (before.data as LoginItem).password;
    const next = data as LoginItem;
    if (!old || old === next.password) return data;
    return {
        ...next,
        passwordHistory: [{ password: old, changedAt: now }, ...(next.passwordHistory ?? [])].slice(0, PASSWORD_HISTORY_LIMIT),
    };
}

function handleUpdateItem(payload: { id: string; itemType?: ItemType; data: VaultItemData; metadata: VaultItemMetadata }): Promise<MessageResponse> {
    return respond(async () => {
        const [updated] = await changeItems([payload.id], item => ({
            ...item,
            // The one change of type there is: a note an older version kept in a login.
            itemType: item.itemType === 'login' && payload.itemType === 'note' ? 'note' : item.itemType,
            data: withPasswordHistory(item, payload.data, new Date().toISOString()),
            metadata: withNormalizedLoginUrl(item.itemType, payload.data, payload.metadata),
        }));
        flashSavedBadge();
        return updated;
    });
}

function handleTrashItems(payload: { ids: string[] }, trashed: boolean): Promise<MessageResponse> {
    return respond(() => changeItems(payload.ids, item => {
        const metadata = { ...item.metadata };
        if (trashed) metadata.trashedAt = new Date().toISOString();
        else delete metadata.trashedAt;
        return { ...item, metadata };
    }));
}

function handleMoveItems(payload: { ids: string[]; folder: string }): Promise<MessageResponse> {
    return respond(() => changeItems(payload.ids, item => {
        return { ...item, metadata: withFolder(item.metadata, payload.folder) };
    }));
}

function handlePinItem(payload: { id: string; pinned: boolean }): Promise<MessageResponse> {
    return respond(() => changeItems([payload.id], item => ({
        ...item, metadata: { ...item.metadata, favorite: payload.pinned },
    })));
}

/** Deletes for good, on every device. The UI only offers it for items already in the trash. */
function handleDeleteItems(payload: { ids: string[] }): Promise<MessageResponse> {
    return respond(async () => {
        const gone = new Set(payload.ids);
        // Queued before the item goes: stopping between the two then leaves an
        // item that gets deleted at the next sync, not one that comes back.
        for (const { id, envelope } of (await getEncryptedItems()).filter(item => gone.has(item.id))) await enqueueDelete(id, envelope.updatedAt);
        await mutateEncryptedItems(items => items.filter(item => !gone.has(item.id)));
        syncSoon();
        announceChange();
    });
}

/**
 * The last passwords the generator handed out, for when a site swallowed one
 * before it was saved. Memory-backed: gone when the browser closes.
 */
const GENERATED_KEY = 'vw_generated_passwords';
const GENERATED_LIMIT = 20;

function handleGetGeneratedPasswords(): Promise<MessageResponse> {
    return respond(async () => {
        if (!await getCachedMasterKey()) throw new Error('The vault is locked');
        return (await sessionStore.get(GENERATED_KEY))[GENERATED_KEY] ?? [];
    });
}

function handleRememberGeneratedPassword(payload: { password: string }): Promise<MessageResponse> {
    return respond(async () => {
        const stored = ((await sessionStore.get(GENERATED_KEY))[GENERATED_KEY] as { password: string; at: string }[]) ?? [];
        if (!payload.password || stored[0]?.password === payload.password) return;
        const next = [{ password: payload.password, at: new Date().toISOString() }, ...stored];
        await sessionStore.set({ [GENERATED_KEY]: next.slice(0, GENERATED_LIMIT) });
    });
}

async function handleGetSettings(): Promise<MessageResponse> {
    const settings = await getSettings();
    return { success: true, data: settings };
}

async function handleSaveSettings(payload: Partial<VaultSettings>): Promise<MessageResponse> {
    await saveSettings({ ...await getSettings(), ...payload });
    announceChange();
    return { success: true };
}

function isExcluded(settings: VaultSettings, pageUrl: string): boolean {
    const host = getFullDomain(pageUrl);
    return settings.excludedSites.some(site => site === host);
}

function handleExcludeSite(payload: { url: string }): Promise<MessageResponse> {
    return respond(async () => {
        const settings = await getSettings();
        const host = getFullDomain(payload.url);
        if (!host || settings.excludedSites.includes(host)) return;
        await saveSettings({ ...settings, excludedSites: [...settings.excludedSites, host] });
    });
}

async function handleGenerateRecoveryKit(payload: { pin: string }): Promise<MessageResponse> {
    try {
        const masterKey = await getCachedMasterKey();
        if (!masterKey) return { success: false, error: 'Vault is locked' };

        const kit = await generateRecoveryKit(masterKey, payload.pin);
        return { success: true, data: kit };
    } catch (e) {
        return { success: false, error: (e as Error).message };
    }
}

async function handleDownloadRecoveryKit(payload: { kit: RecoveryKit }): Promise<MessageResponse> {
    try {
        downloadRecoveryKit(payload.kit);
        return { success: true };
    } catch (e) {
        return { success: false, error: (e as Error).message };
    }
}

/**
 * Rebuilds this device's keychain from a recovery kit.
 *
 * The kit carries both secret halves and the master key (PIN-wrapped), so this
 * is the way back onto a device whose keychain lost them — the vault unlocks
 * but can no longer decrypt or create anything. The kit is verified against
 * its own master key before any local state is touched (see
 * restoreFromRecoveryKit), so a wrong PIN or a corrupt file changes nothing.
 */
async function handleRestoreFromKit(payload: { kitEncoded: string; pin: string }): Promise<MessageResponse> {
    try {
        const kit = parseRecoveryKit(payload.kitEncoded);
        // Keep this device's identity where it has one; a fresh device mints its own.
        const deviceId = (await getKeychain())?.deviceId ?? crypto.randomUUID();
        const masterKey = await restoreFromRecoveryKit(kit, payload.pin, deviceId);
        await setCachedMasterKey(masterKey);
        await resetLockTimer();
        void updateTabBadge();
        await setSyncCursor('');
        const syncResp = await handleSync();
        return {
            success: true,
            data: {
                pulled: syncResp.data?.pulled ?? 0,
                foreign: syncResp.data?.foreign ?? 0,
                syncOk: syncResp.data?.ok ?? false,
                syncError: syncResp.data?.status?.error ?? null,
            },
        };
    } catch (e) {
        return { success: false, error: (e as Error).message };
    }
}

export interface SyncStatus {
    state: 'idle' | 'syncing' | 'ok' | 'error';
    lastAttemptAt: string | null;
    lastSuccessAt: string | null;
    pushed: number;
    pulled: number;
    foreign: number;
    error: string | null;
}

/**
 * Sync ran silently every 60s with no way to tell whether it worked. Tracked
 * here so the UI can say so — a vault that claims to sync and gives no feedback
 * is indistinguishable from one that is quietly failing.
 */
let syncStatus: SyncStatus = {
    state: 'idle',
    lastAttemptAt: null,
    lastSuccessAt: null,
    pushed: 0,
    pulled: 0,
    foreign: 0,
    error: null,
};

async function handleSync(): Promise<MessageResponse> {
    syncStatus = { ...syncStatus, state: 'syncing', error: null, lastAttemptAt: new Date().toISOString() };
    // fullSync reports failures as ok:false rather than throwing.
    const result = await fullSync();
    syncStatus = {
        ...syncStatus,
        state: result.ok ? 'ok' : 'error',
        lastSuccessAt: result.ok ? new Date().toISOString() : syncStatus.lastSuccessAt,
        pushed: result.pushed,
        pulled: result.pulled,
        foreign: result.foreign,
        error: result.ok ? null : (result.error ?? 'Could not reach vault-warden'),
    };
    announceChange();
    return { success: true, data: { ...result, status: syncStatus } };
}

function handleGetSyncStatus(): MessageResponse {
    return { success: true, data: syncStatus };
}

async function handleTestSyncConnection(): Promise<MessageResponse> {
    try {
        const whoami = await fetchWhoami();
        return { success: true, data: whoami };
    } catch (e) {
        return { success: false, error: (e as Error).message };
    }
}

async function handleGetDevices(): Promise<MessageResponse> {
    try {
        const devices = await fetchDevices();
        return { success: true, data: devices };
    } catch (e) {
        return { success: false, error: (e as Error).message };
    }
}

async function handleGetPageMatches(payload: { url: string }): Promise<MessageResponse> {
    try {
        const items = await getEncryptedItems();

        const masterKey = await getCachedMasterKey();
        if (!masterKey) return { success: true, data: [], locked: true };

        const kemSecretKey = await unlockedKemKey();
        const sigKp = await getSigKeyPair();
        if (!kemSecretKey || !sigKp) {
            // The vault is unlocked, so this is not a lock state — it is a
            // keychain that cannot produce its keys (older format, or a blob
            // that no longer decrypts). Reporting locked here made the popup
            // bounce back to the PIN screen in a loop no PIN could win.
            return { success: false, error: 'Keychain could not be opened' };
        }

        // Static import, not a dynamic one: webpack serves dynamic imports as
        // JSONP chunks, which need `document` — a service worker has none, so
        // every match request hung there and the badge never showed a count.

        // Ranked, not filtered: a credential saved for this exact subdomain
        // should outrank one saved for a sibling of the same parent domain.
        // Scoring reads only cleartext envelope metadata — metadata sits
        // outside the ciphertext — so a 1,650-item vault scores in
        // milliseconds instead of decrypting every login per badge update.
        const used = await getLastUsed();
        const near: EncryptedVaultItem[] = [];

        for (const enc of items) {
            if (enc.deletedAt) continue;
            const meta = enc.envelope.metadata;
            if (meta.trashedAt) continue;
            const sites = [meta.url || meta.domain, ...(meta.urls ?? [])];
            if (sites.some(site => site && matchStrength(site, payload.url) > MATCH_NONE)) near.push(enc);
        }

        // Only the matches get opened — a handful, not the whole vault.
        const matches: { item: VaultItem; strength: number }[] = [];
        for (const enc of near) {
            try {
                const item = withLastUsed(openItem(enc, kemSecretKey, sigKp.publicKey), used);
                // Items saved before the full address was kept in the clear
                // carry only the main domain there, which would offer them on
                // every sibling subdomain. The item itself knows better.
                const strength = siteStrength(item, payload.url);
                if (strength > MATCH_NONE) matches.push({ item, strength });
            } catch (e) {
                console.error('Failed to decrypt item:', enc.id, e);
            }
        }
        matches.sort((a, b) => b.strength - a.strength || (b.item.lastUsedAt ?? '').localeCompare(a.item.lastUsedAt ?? ''));

        return { success: true, data: matches.map(match => match.item) };
    } catch (e) {
        return { success: false, error: (e as Error).message };
    }
}

export interface IdentifierSuggestion {
    value: string;
    kind: 'email' | 'username';
    /** Logins using it; identities count once each. */
    uses: number;
    lastUsedAt: string | null;
}

/**
 * Emails and usernames the user already signs up with, most used first.
 *
 * Offered on sign-up forms, where there is no saved login to fill yet but the
 * user almost always reuses one of a handful of addresses. Ranked by how many
 * logins use the value, then by recency, so a throwaway used once does not
 * outrank the main address.
 */
async function handleGetIdentifierSuggestions(): Promise<MessageResponse> {
    try {
        const kemSecretKey = await unlockedKemKey();
        const sigKp = await getSigKeyPair();
        if (!kemSecretKey || !sigKp) return { success: true, data: [], locked: true };

        const tally = new Map<string, IdentifierSuggestion>();
        const add = (raw: string | undefined, lastUsedAt: string | null) => {
            const value = (raw ?? '').trim();
            if (!value) return;
            const key = value.toLowerCase();
            const kind = value.includes('@') ? 'email' : 'username';
            const entry = tally.get(key) ?? { value, kind, uses: 0, lastUsedAt: null };
            entry.uses++;
            if (lastUsedAt && (!entry.lastUsedAt || lastUsedAt > entry.lastUsedAt)) entry.lastUsedAt = lastUsedAt;
            tally.set(key, entry);
        };

        for (const enc of await getEncryptedItems()) {
            if (enc.deletedAt || enc.envelope.metadata.trashedAt || enc.envelope.itemType !== 'login') continue;
            try {
                const item = openItem(enc, kemSecretKey, sigKp.publicKey);
                const login = item.data as LoginItem;
                const used = item.lastUsedAt ?? item.updatedAt;
                add(login.email, used);
                if ((login.username ?? '').toLowerCase() !== (login.email ?? '').toLowerCase()) add(login.username, used);
            } catch {
                // unreadable items are reported by GET_ITEMS
            }
        }

        const identities = await handleGetIdentities();
        for (const identity of (identities.data ?? []) as Identity[]) {
            add(identity.email, identity.lastUsedAt ?? identity.updatedAt);
        }

        const ranked = [...tally.values()].sort((a, b) =>
            b.uses - a.uses || (b.lastUsedAt ?? '').localeCompare(a.lastUsedAt ?? ''));
        // Capped per kind, so frequent usernames cannot crowd every email out
        // of the list an email field filters down to.
        const top = (kind: IdentifierSuggestion['kind']) => ranked.filter(s => s.kind === kind).slice(0, 8);
        return { success: true, data: [...top('email'), ...top('username')] };
    } catch (e) {
        return { success: false, error: (e as Error).message };
    }
}

/**
 * Identities offered for autofill on a page, most relevant first.
 *
 * Identities are not domain-scoped the way logins are — a persona is meant to
 * be reusable across sites. But one that already owns an item on this domain is
 * the one you almost certainly want, so it sorts to the top; the rest follow by
 * recency. Without this the content script never sees identities at all and a
 * saved persona can never fill an address form.
 */
async function handleGetPageIdentities(payload: { url: string }): Promise<MessageResponse> {
    try {
        const identitiesResponse = await handleGetIdentities();
        if (identitiesResponse.locked || !identitiesResponse.success) return identitiesResponse;

        const identities = (identitiesResponse.data ?? []) as Identity[];
        if (identities.length === 0) return { success: true, data: [] };

        const matchesResponse = await handleGetPageMatches(payload);
        const domainItems = (matchesResponse.data ?? []) as VaultItem[];
        const domainIdentityIds = new Set(
            domainItems.map(item => item.identityId).filter((id): id is string => !!id),
        );

        const ranked = [...identities].sort((a, b) => {
            const aLinked = domainIdentityIds.has(a.id);
            const bLinked = domainIdentityIds.has(b.id);
            if (aLinked !== bLinked) return aLinked ? -1 : 1;
            if (a.metadata.favorite !== b.metadata.favorite) return a.metadata.favorite ? -1 : 1;
            return (b.lastUsedAt ?? '').localeCompare(a.lastUsedAt ?? '');
        });

        return {
            success: true,
            data: ranked.map(identity => ({
                identity,
                linkedToDomain: domainIdentityIds.has(identity.id),
            })),
        };
    } catch (e) {
        return { success: false, error: (e as Error).message };
    }
}

/** Records that an identity was used, so it ranks higher next time. */
async function handleTouchIdentity(payload: { id: string }): Promise<MessageResponse> {
    try {
        const response = await handleGetIdentities();
        if (!response.success) return response;

        const identity = (response.data as Identity[]).find(i => i.id === payload.id);
        if (!identity) return { success: false, error: 'Identity not found' };

        return handleUpdateIdentity({
            identity: { ...identity, lastUsedAt: new Date().toISOString() },
        });
    } catch (e) {
        return { success: false, error: (e as Error).message };
    }
}

function createIdentityObject(data: GeneratedIdentityData, deviceId: string): Identity {
    const now = new Date().toISOString();
    return {
        id: crypto.randomUUID(),
        fullName: data.fullName,
        gender: data.gender,
        birthDate: data.birthDate,
        nationality: data.nationality,
        bio: data.bio,
        email: data.email,
        phone: data.phone,
        address: data.address,
        facePhoto: null,
        metadata: { tags: [], favorite: false },
        createdAt: now,
        updatedAt: now,
        authorDeviceId: deviceId,
        deletedAt: null,
        lastUsedAt: null,
    };
}

async function handleGetIdentities(): Promise<MessageResponse> {
    try {
        const encIdentities = await getEncryptedIdentities();

        const masterKey = await getCachedMasterKey();
        if (!masterKey) return { success: true, data: [], locked: true };

        const kemSecretKey = await unlockedKemKey();
        const sigKp = await getSigKeyPair();
        if (!kemSecretKey || !sigKp) {
            // Unlocked vault with an unreadable keychain is an error, not a
            // lock state — see handleGetPageMatches.
            return { success: false, error: 'Keychain could not be opened' };
        }

        const identities: Identity[] = [];
        for (const enc of encIdentities) {
            if (enc.deletedAt) continue;
            try {
                identities.push(decryptIdentity(enc, kemSecretKey, sigKp.publicKey));
            } catch (e) {
                console.error('Failed to decrypt identity:', enc.id, e);
            }
        }
        return { success: true, data: identities };
    } catch (e) {
        return { success: false, error: (e as Error).message };
    }
}

async function handleCreateIdentity(payload: { data: GeneratedIdentityData }): Promise<MessageResponse> {
    try {
        const keychain = await getKeychain();
        if (!keychain?.deviceId) return { success: false, error: 'No device ID' };

        const kemPubKey = await getKemPublicKey();
        const sigKp = await getSigKeyPair();
        if (!kemPubKey || !sigKp) return { success: false, error: 'Keychain not initialized' };

        const identity = createIdentityObject(payload.data, keychain.deviceId);
        const encrypted = encryptIdentity(identity, kemPubKey, sigKp.secretKey, keychain.deviceId);
        await saveEncryptedIdentity(encrypted);
        await enqueueCreate(encrypted);
        syncSoon();
        announceChange();
        flashSavedBadge();

        return { success: true, data: identity };
    } catch (e) {
        return { success: false, error: (e as Error).message };
    }
}

async function handleUpdateIdentity(payload: { identity: Identity }): Promise<MessageResponse> {
    try {
        const keychain = await getKeychain();
        if (!keychain?.deviceId) return { success: false, error: 'No device ID' };

        const kemPubKey = await getKemPublicKey();
        const sigKp = await getSigKeyPair();
        if (!kemPubKey || !sigKp) return { success: false, error: 'Keychain not initialized' };

        const updated: Identity = { ...payload.identity, updatedAt: new Date().toISOString() };
        const encrypted = encryptIdentity(updated, kemPubKey, sigKp.secretKey, keychain.deviceId);
        await saveEncryptedIdentity(encrypted);
        await enqueueUpdate(encrypted);
        syncSoon();
        announceChange();

        return { success: true, data: updated };
    } catch (e) {
        return { success: false, error: (e as Error).message };
    }
}

async function handleDeleteIdentity(payload: { id: string }): Promise<MessageResponse> {
    try {
        const saved = (await getEncryptedIdentities()).find(identity => identity.id === payload.id);
        await deleteEncryptedIdentity(payload.id);
        // The tombstone is what tells other devices to drop their copy.
        await enqueueDelete(payload.id, saved?.envelope.updatedAt);
        syncSoon();
        announceChange();
        return { success: true };
    } catch (e) {
        return { success: false, error: (e as Error).message };
    }
}

async function handleGenerateIdentity(payload?: { options?: any }): Promise<MessageResponse> {
    try {
        const settings = await getSettings();
        const data = await generateIdentityApi(settings.generationEndpointUrl || undefined, payload?.options);
        return { success: true, data };
    } catch (e) {
        return { success: false, error: (e as Error).message };
    }
}

function handleAssignItemToIdentity(payload: { itemId: string; identityId: string | null }): Promise<MessageResponse> {
    return respond(async () => (await changeItems([payload.itemId], item => ({ ...item, identityId: payload.identityId })))[0]);
}

function handleUpdateItemLastUsed(payload: { itemId: string }): Promise<MessageResponse> {
    return respond(async () => {
        const used = await getLastUsed();
        used[payload.itemId] = new Date().toISOString();
        await localStore.set({ [LAST_USED_KEY]: used });
    });
}

/* ------------------------------------------------------------- passkeys */

/**
 * Vault surface handed to the passkey service. Reuses the same envelope path as
 * every other item, so passkeys are encrypted, synced, and locked identically.
 */
/** Live passkeys that could be for this site. Items without a name in the clear stay in. */
async function passkeysNear(rpId: string): Promise<EncryptedVaultItem[]> {
    return (await getEncryptedItems()).filter(({ deletedAt, envelope }) =>
        !deletedAt && !envelope.metadata.trashedAt && envelope.itemType === 'passkey'
        && (!envelope.metadata.domain || isRelatedRpId(rpId, envelope.metadata.domain)));
}

const passkeyVaultAccess: VaultAccess = {
    mayHavePasskey: async (rpId, exact, origin) => (await passkeysNear(rpId))
        .some(({ envelope: { metadata } }) =>
            (!exact || !metadata.domain || metadata.domain.toLowerCase() === rpId.toLowerCase())
            && (!origin || !metadata.domain || isRpIdAllowed(metadata.domain, origin))),

    isUnlocked: async () => (await getCachedMasterKey()) !== null,

    listPasskeys: async (rpId): Promise<PasskeyRecord[]> => {
        const kemSecretKey = await unlockedKemKey();
        const sigKp = await getSigKeyPair();
        if (!kemSecretKey || !sigKp) return [];

        const records: PasskeyRecord[] = [];
        const used = await getLastUsed();
        const near = (await passkeysNear(rpId))
            .sort((a, b) => (used[b.id] ?? b.envelope.lastUsedAt ?? '').localeCompare(used[a.id] ?? a.envelope.lastUsedAt ?? ''));
        for (const enc of near) {
            try {
                const item = openItem(enc, kemSecretKey, sigKp.publicKey);
                records.push({ itemId: item.id, passkey: item.data as PasskeyItem });
            } catch (e) {
                console.error('Failed to decrypt passkey:', enc.id, e);
            }
        }
        return records;
    },

    createItem: async (itemType, data, metadata) => {
        const response = await handleCreateItem({ itemType, data, metadata });
        if (!response.success) throw new Error(response.error ?? 'Could not store the passkey');
        return response.data as VaultItem;
    },

    touchItem: async (itemId: string) => {
        await handleUpdateItemLastUsed({ itemId });
    },
};

function webAuthnFailure(e: unknown): MessageResponse {
    if (e instanceof WebAuthnError) {
        return { success: false, error: e.message, errorName: e.errorName };
    }
    return { success: false, error: (e as Error).message, errorName: 'NotAllowedError' };
}

async function handleWebAuthnPrepare(payload: {
    kind: 'create' | 'get';
    origin: string;
    options: SerializedCreationOptions | SerializedRequestOptions;
    conditional?: boolean;
}): Promise<MessageResponse> {
    try {
        const settings = await getSettings();
        // Offering a passkey in the field needs the menu, so it follows autofill.
        const menuOff = payload.conditional && payload.kind === 'get'
            && (!settings.autoFillEnabled || !settings.autoDetectEnabled || isExcluded(settings, payload.origin));
        const result = await prepareCeremony(
            payload.kind,
            payload.origin,
            payload.options,
            passkeyVaultAccess,
            settings.passkeysEnabled && !menuOff,
        );
        return { success: true, data: result };
    } catch (e) {
        return webAuthnFailure(e);
    }
}

async function handleWebAuthnCreate(payload: {
    origin: string;
    crossOrigin?: boolean;
    options: SerializedCreationOptions;
}): Promise<MessageResponse> {
    try {
        const settings = await getSettings();
        if (!settings.passkeysEnabled) {
            return { success: false, error: 'Passkeys are disabled in VaultWares settings', errorName: 'NotAllowedError' };
        }
        const result = await performCreate(payload.origin, payload.options, passkeyVaultAccess, payload.crossOrigin);
        return { success: true, data: result };
    } catch (e) {
        return webAuthnFailure(e);
    }
}

async function handleWebAuthnGet(payload: {
    origin: string;
    crossOrigin?: boolean;
    options: SerializedRequestOptions;
    credentialId?: string;
}): Promise<MessageResponse> {
    try {
        const settings = await getSettings();
        if (!settings.passkeysEnabled) {
            return { success: false, error: 'Passkeys are disabled in VaultWares settings', errorName: 'NotAllowedError' };
        }
        const result = await performGet(
            payload.origin,
            payload.options,
            passkeyVaultAccess,
            payload.credentialId,
            payload.crossOrigin,
        );
        return { success: true, data: result };
    } catch (e) {
        return webAuthnFailure(e);
    }
}

/* ---------------------------------------------------------- save prompt */

interface PendingSave {
    url: string;
    username: string;
    password: string;
    decision: { status: 'new' | 'existing'; itemId?: string; samePassword?: boolean };
    expiresAt: number;
}

/**
 * Submitted credentials awaiting a save decision, keyed by tab.
 *
 * Kept in `chrome.storage.session`, not a module-level Map. A submit that
 * navigates tears down the content script before the user can answer, so the
 * pending save must survive one page load — and an MV3 service worker is
 * evicted when idle, which would take a Map with it exactly during that gap.
 * Session storage is memory-backed and cleared when the browser closes, so the
 * plaintext password still never reaches disk.
 */
const PENDING_SAVE_KEY = 'vw_pending_saves';
const PENDING_SAVE_TTL_MS = 2 * 60 * 1000;

async function readPendingSaves(): Promise<Record<string, PendingSave>> {
    const stored = await chrome.storage.session.get(PENDING_SAVE_KEY) as Record<string, any>;
    const all = (stored[PENDING_SAVE_KEY] as Record<string, PendingSave>) ?? {};

    const now = Date.now();
    const live: Record<string, PendingSave> = {};
    for (const [tabId, pending] of Object.entries(all)) {
        if (pending.expiresAt > now) live[tabId] = pending;
    }
    return live;
}

async function writePendingSave(tabId: number, pending: PendingSave | null): Promise<void> {
    const all = await readPendingSaves();
    if (pending) all[String(tabId)] = pending;
    else delete all[String(tabId)];
    await chrome.storage.session.set({ [PENDING_SAVE_KEY]: all });
}

chrome.tabs.onRemoved.addListener(tabId => { void writePendingSave(tabId, null); });

/**
 * Reports whether a submitted credential is new, already stored, or a changed
 * password for a known account — so the content script can ask the right
 * question instead of offering to save a duplicate.
 */
async function handleFindLoginForSave(payload: {
    url: string;
    username: string;
    password: string;
}): Promise<MessageResponse> {
    try {
        if (!await passkeyVaultAccess.isUnlocked()) {
            return { success: true, data: { status: 'locked' } };
        }

        const kemSecretKey = await unlockedKemKey();
        const sigKp = await getSigKeyPair();
        if (!kemSecretKey || !sigKp) return { success: true, data: { status: 'locked' } };

        const username = payload.username.trim().toLowerCase();
        let candidateUpdateItem: { id: string } | null = null;

        for (const enc of await getEncryptedItems()) {
            if (enc.deletedAt || enc.envelope.metadata.trashedAt || enc.envelope.itemType !== 'login') continue;
            // Prefilter from cleartext metadata (cheap, no decryption), then an
            // exact host match before an update is offered. Exact only: this
            // answer decides which item an "update password" overwrites, and a
            // form on attacker.example.com must not be able to replace the
            // password saved for example.com.
            const meta = enc.envelope.metadata;
            const sites = [meta.url || meta.domain || '', ...(meta.urls ?? [])];
            if (sites.every(site => matchStrength(site, payload.url) === MATCH_NONE)) continue;

            const item = openItem(enc, kemSecretKey, sigKp.publicKey);
            const login = item.data as LoginItem;
            const strength = siteStrength(item, payload.url);
            if (strength === MATCH_NONE) continue;

            // An empty submitted identifier matches nothing: a password-only
            // form must not be treated as an update of a login with no email.
            const identifiers = [login.username, login.email]
                .map(v => (v ?? '').trim().toLowerCase())
                .filter(Boolean);
            if (!username || !identifiers.includes(username)) continue;

            // Same identifier and same password: already saved, nothing to ask,
            // whether for this host or for the domain above it.
            if (login.password === payload.password) {
                return {
                    success: true,
                    data: {
                        status: 'existing',
                        itemId: item.id,
                        samePassword: true,
                    },
                };
            }

            // Same identifier, new password: candidate for the update prompt.
            if (strength !== MATCH_EXACT) continue;
            candidateUpdateItem = { id: item.id };
        }

        if (candidateUpdateItem) {
            return {
                success: true,
                data: {
                    status: 'existing',
                    itemId: candidateUpdateItem.id,
                    samePassword: false,
                },
            };
        }

        return { success: true, data: { status: 'new' } };
    } catch (e) {
        return { success: false, error: (e as Error).message };
    }
}

/** The name typed on the first page of a two-step sign-in, per tab, in memory only. */
const NOTED_IDENTIFIER_KEY = 'vw_noted_identifiers';
type NotedIdentifiers = Record<string, { site: string; username: string; expiresAt: number }>;

async function readNotedIdentifiers(): Promise<NotedIdentifiers> {
    const all = ((await chrome.storage.session.get(NOTED_IDENTIFIER_KEY))[NOTED_IDENTIFIER_KEY] ?? {}) as NotedIdentifiers;
    return Object.fromEntries(Object.entries(all).filter(([, noted]) => noted.expiresAt > Date.now()));
}

async function handleNoteIdentifier(payload: { url: string; username: string }, tabId: number | undefined): Promise<MessageResponse> {
    if (tabId !== undefined && typeof payload.username === 'string' && payload.username.length < 200) {
        const all = await readNotedIdentifiers();
        all[tabId] = { site: getRegistrableDomain(payload.url), username: payload.username, expiresAt: Date.now() + PENDING_SAVE_TTL_MS };
        await chrome.storage.session.set({ [NOTED_IDENTIFIER_KEY]: all });
    }
    return { success: true };
}

async function notedIdentifier(tabId: number | undefined, url: string): Promise<string> {
    const noted = (await readNotedIdentifiers())[String(tabId)];
    return noted && noted.site === getRegistrableDomain(url) ? noted.username : '';
}

async function handleQueueSavePrompt(
    payload: { url: string; username: string; password: string },
    tabId: number | undefined,
): Promise<MessageResponse> {
    if (isExcluded(await getSettings(), payload.url)) return { success: true, data: { status: 'existing', samePassword: true } };

    if (!payload.username) payload.username = await notedIdentifier(tabId, payload.url);
    const response = await handleFindLoginForSave(payload);
    if (!response.success) return response;

    const decision = response.data as PendingSave['decision'] | { status: 'locked' };

    const actionable = decision.status === 'new'
        || (decision.status === 'existing' && !(decision as PendingSave['decision']).samePassword);

    if (tabId !== undefined && actionable) {
        await writePendingSave(tabId, {
            ...payload,
            decision: decision as PendingSave['decision'],
            expiresAt: Date.now() + PENDING_SAVE_TTL_MS,
        });
    }

    return { success: true, data: decision };
}

async function handleGetPendingSave(tabId: number | undefined): Promise<MessageResponse> {
    if (tabId === undefined) return { success: true, data: null };
    const all = await readPendingSaves();
    return { success: true, data: all[String(tabId)] ?? null };
}

/** What the page needs to ask the question. The password stays here. */
async function handleDescribePendingSave(sender: chrome.runtime.MessageSender): Promise<MessageResponse> {
    // The top document only: every frame asking would show the prompt in every
    // frame, and tell embedded third parties who just signed in.
    if (sender.frameId !== 0) return { success: true, data: null };
    const pending = (await handleGetPendingSave(sender.tab?.id)).data as PendingSave | null;
    if (!pending) return { success: true, data: null };
    return { success: true, data: { url: pending.url, username: pending.username, label: siteTitle(pending.url), decision: pending.decision } };
}

/** `Mail` for `mail.example.com`, `Example` for `example.com`: a name rather than an address. */
function siteTitle(url: string): string {
    const name = getFullDomain(url).split('.')[0] ?? '';
    return name ? name[0].toUpperCase() + name.slice(1) : '';
}

async function handleSaveLoginFromPage(payload: {
    url: string;
    username: string;
    password: string;
    label?: string;
    itemId?: string;
}): Promise<MessageResponse> {
    if (payload.itemId) {
        return respond(async () => {
            const [updated] = await changeItems([payload.itemId!], item => ({
                ...item,
                data: withPasswordHistory(item, { ...item.data as LoginItem, password: payload.password }, new Date().toISOString()),
            }));
            flashSavedBadge();
            return updated;
        });
    }

    const identifier = payload.username.trim();
    const isEmail = identifier.includes('@');
    return handleCreateItem({
        itemType: 'login',
        data: {
            // The site, not the exact page: sign-in addresses carry one-time
            // parameters that mean nothing later.
            url: getFullDomain(payload.url),
            username: isEmail ? '' : identifier,
            ...(isEmail ? { email: identifier } : {}),
            password: payload.password,
        },
        metadata: { label: payload.label?.trim() || siteTitle(payload.url), tags: [], favorite: false },
    });
}

/* ------------------------------------------------------- enrollment */

const ENROLLED_AT_KEY = 'vw_enrolled_at';

/**
 * What this device can do about multi-device right now.
 *
 * Reported rather than inferred in the UI because three of the four states look
 * identical from the extension's own storage — the difference is whether the
 * server already holds an account key, which only a round trip can answer.
 */
async function handleGetEnrollmentState(): Promise<MessageResponse> {
    if (!await isInitialized()) {
        return { success: true, data: { status: 'uninitialised' } satisfies EnrollmentState };
    }

    const stored = await localStore.get(ENROLLED_AT_KEY);
    const enrolledAt = stored[ENROLLED_AT_KEY] as string | undefined;

    let remoteKey = null;
    let reachable = true;
    try {
        remoteKey = await fetchAccountKey();
    } catch {
        reachable = false;
    }

    if (enrolledAt && remoteKey) {
        return { success: true, data: { status: 'enrolled', enrolledAt } satisfies EnrollmentState, reachable };
    }
    if (remoteKey) {
        return { success: true, data: { status: 'remote-available' } satisfies EnrollmentState, reachable };
    }
    return { success: true, data: { status: 'local-only' } satisfies EnrollmentState, reachable };
}

/**
 * Sets a master password on a vault that currently has only a local PIN.
 *
 * Requires the vault to be unlocked, because the master key it wraps only
 * exists in memory while it is. Items are untouched: the password wraps the
 * master key, and the master key is what items are sealed under.
 */
async function handleEnrollMasterPassword(payload: { password: string; confirmation: string }): Promise<MessageResponse> {
    try {
        const check = validateMasterPassword(payload.password, payload.confirmation);
        if (!check.ok) return { success: false, error: check.reason };

        const masterKey = await getCachedMasterKey();
        if (!masterKey) return { success: false, error: t('enrollLocked'), locked: true };

        const keychain = await getKeychain();
        if (!keychain) return { success: false, error: 'Keychain not initialised' };

        // Throws if the blobs do not round-trip, before anything is uploaded.
        const bundle = buildEnrollment(masterKey, keychain, payload.password);

        const vaultId = await getIdentityVaultId();
        await putAccountKey(bundle.accountKey);
        await putSealedKeychain(vaultId, bundle.sealedKeychain);

        const enrolledAt = new Date().toISOString();
        await localStore.set({ [ENROLLED_AT_KEY]: enrolledAt });
        flashSavedBadge();

        return { success: true, data: { status: 'enrolled', enrolledAt } satisfies EnrollmentState };
    } catch (e) {
        return { success: false, error: (e as Error).message };
    }
}

/**
 * Brings a device online from the master password alone.
 *
 * This is the path a phone takes. Nothing local is written until the keychain
 * has been decrypted and parsed, so a wrong password or an unreachable server
 * leaves the device exactly as it was.
 */
async function handleBootstrapFromMasterPassword(payload: { password: string; pin?: string }): Promise<MessageResponse> {
    try {
        const cleanPin = payload.pin?.trim();
        if (cleanPin && cleanPin.length < 4) {
            return { success: false, error: t('pinMinLengthError') };
        }

        const accountKey = await fetchAccountKey();
        if (!accountKey) return { success: false, error: t('restoreNotEnrolled') };

        const masterKey = openAccountKeyBlob(accountKey, payload.password);
        if (!masterKey) return { success: false, error: t('restoreWrongPassword') };

        const vaultId = await getIdentityVaultId();
        const sealed = await fetchSealedKeychain(vaultId);
        if (!sealed) return { success: false, error: t('restoreNoKeychain') };

        const portable = openPortableKeychain(sealed, masterKey);
        const deviceId = (await getKeychain())?.deviceId ?? crypto.randomUUID();
        const state = fromPortableKeychain(portable, deviceId);

        await localStore.set({ vw_keychain: state });
        await setCachedMasterKey(masterKey);

        if (cleanPin) {
            await wrapAndStoreMasterKey(masterKey, cleanPin);
        } else {
            await clearWrappedMasterKey();
        }
        await localStore.set({ [ENROLLED_AT_KEY]: new Date().toISOString() });
        await resetLockTimer();
        void updateTabBadge();
        await setSyncCursor('');
        const syncResp = await handleSync();

        return {
            success: true,
            data: {
                deviceId,
                pulled: syncResp.data?.pulled ?? 0,
                foreign: syncResp.data?.foreign ?? 0,
                syncOk: syncResp.data?.ok ?? false,
                syncError: syncResp.data?.status?.error ?? null,
            },
        };
    } catch (e) {
        return { success: false, error: (e as Error).message };
    }
}

/**
 * What the scripts running inside web pages may ask for.
 *
 * Every message used to be accepted from anywhere, so the script in any page —
 * and anything that managed to take that script over — could list the whole
 * vault, delete from it or reset the device. Those requests now have to come
 * from the extension's own pages.
 */
const PAGE_MESSAGES = new Set<string>([
    'GET_UNLOCKED', 'GET_SETTINGS', 'GET_PAGE_MATCHES', 'GET_PAGE_IDENTITIES', 'GET_IDENTIFIER_SUGGESTIONS',
    'UPDATE_ITEM_LAST_USED', 'TOUCH_IDENTITY', 'QUEUE_SAVE_PROMPT', 'GET_PENDING_SAVE', 'CLEAR_PENDING_SAVE',
    'NOTE_IDENTIFIER', 'SAVE_LOGIN_FROM_PAGE', 'EXCLUDE_SITE', 'REMEMBER_GENERATED_PASSWORD', 'OPEN_POPUP_CREATE', 'OPEN_VAULT_UNLOCK',
    'WEBAUTHN_PREPARE', 'WEBAUTHN_CREATE', 'WEBAUTHN_GET',
]);

/** Page messages that name a site; the browser's word for it replaces the page's. */
const SITE_MESSAGES = new Set<string>([
    'GET_PAGE_MATCHES', 'GET_PAGE_IDENTITIES', 'NOTE_IDENTIFIER', 'QUEUE_SAVE_PROMPT', 'EXCLUDE_SITE', 'OPEN_POPUP_CREATE',
]);

/** The settings a page script acts on; server addresses and tokens stay here. */
function settingsForPage(settings: VaultSettings, pageUrl: string): Partial<VaultSettings> {
    const off = isExcluded(settings, pageUrl);
    return {
        autoFillEnabled: settings.autoFillEnabled && !off,
        autoDetectEnabled: settings.autoDetectEnabled && !off,
        savePromptEnabled: settings.savePromptEnabled && !off,
        fieldIconEnabled: settings.fieldIconEnabled,
        autoCopyTotp: settings.autoCopyTotp,
        defaultGeneratorPreset: settings.defaultGeneratorPreset,
        generator: settings.generator,
        theme: settings.theme,
    };
}

/** Fits a page's request to what that page may ask, or refuses it. */
async function vetPageMessage(message: Message, sender: chrome.runtime.MessageSender): Promise<MessageResponse | null> {
    if (!PAGE_MESSAGES.has(message.type) || !sender.url) {
        return { success: false, error: 'Not available to web pages' };
    }
    const isSubframe = !!sender.frameId && sender.frameId !== 0;
    if (isSubframe && !message.type.startsWith('WEBAUTHN_')) {
        const topUrl = sender.tab?.url ?? '';
        const frameDomain = getRegistrableDomain(sender.url);
        const sameSite = !!topUrl && !!frameDomain && frameDomain === getRegistrableDomain(topUrl);
        if (!sameSite) {
            if (message.type === 'GET_SETTINGS') {
                return {
                    success: true,
                    data: { ...settingsForPage(await getSettings(), sender.url), autoFillEnabled: false, savePromptEnabled: false },
                };
            }
            if (message.type === 'GET_PAGE_MATCHES' || message.type === 'GET_PAGE_IDENTITIES' || message.type === 'GET_IDENTIFIER_SUGGESTIONS') {
                return { success: true, data: [] };
            }
            if (message.type === 'QUEUE_SAVE_PROMPT' || message.type === 'NOTE_IDENTIFIER' || message.type === 'SAVE_LOGIN_FROM_PAGE' || message.type === 'EXCLUDE_SITE') {
                return { success: false, error: 'Cross-origin subframe denied' };
            }
        }
    }
    if (message.type === 'GET_SETTINGS') {
        return { success: true, data: settingsForPage(await getSettings(), sender.url) };
    }
    if (SITE_MESSAGES.has(message.type)) message.payload = { ...message.payload, url: sender.url };
    if (message.type === 'EXCLUDE_SITE') {
        const pending = (await handleGetPendingSave(sender.tab?.id)).data as PendingSave | null;
        if (pending?.url) message.payload = { ...message.payload, url: pending.url };
    }
    if (message.type.startsWith('WEBAUTHN_')) {
        const { origin } = new URL(sender.url);
        const top = sender.frameId ? sender.tab?.url : undefined;
        const topCrossOrigin = !!top && new URL(top).origin !== origin;
        const bridgeCrossOrigin = Boolean(message.payload?.crossOrigin);
        message.payload = { ...message.payload, origin, crossOrigin: topCrossOrigin || bridgeCrossOrigin };
    }
    if (message.type === 'SAVE_LOGIN_FROM_PAGE') {
        // Often answered on the page after the sign-in page, so the site is the
        // one recorded at submit, never one the page names.
        const pending = (await handleGetPendingSave(sender.tab?.id)).data as PendingSave | null;
        if (!pending) return { success: false, error: 'Nothing is waiting to be saved' };
        const { label, username } = message.payload ?? {};
        message.payload = {
            url: pending.url,
            username: typeof username === 'string' ? username : pending.username,
            password: pending.password,
            label: typeof label === 'string' ? label : undefined,
            itemId: pending.decision.itemId,
        };
        await writePendingSave(sender.tab!.id!, null);
    }
    return null;
}

const EXTENSION_ORIGIN = chrome.runtime.getURL('');

chrome.runtime.onMessage.addListener((message: Message, sender, sendResponse) => {
    if (sender.id !== chrome.runtime.id) return false;
    (async () => {
        let response: MessageResponse;

        const fromOwnPage = !!sender.url?.startsWith(EXTENSION_ORIGIN);
        if (!fromOwnPage) {
            const answer = await vetPageMessage(message, sender);
            if (answer) { sendResponse(answer); return; }
        }

        switch (message.type) {
            case 'INIT_CHECK':
                response = { success: true, data: { initialized: await isInitialized() } };
                break;
            case 'SETUP_ACCOUNT':
                response = await handleSetupAccount(message.payload);
                break;
            case 'UNLOCK':
                response = await handleUnlock(message.payload);
                break;
            case 'LOCK':
                response = await handleLock();
                break;
            case 'GET_UNLOCKED':
                response = await handleGetUnlocked();
                break;
            case 'GET_ITEMS':
                response = await handleGetItems();
                break;
            case 'GET_ITEM_SUMMARY':
                response = await handleGetItemSummary();
                break;
            case 'GET_IDENTIFIER_SUGGESTIONS':
                response = await handleGetIdentifierSuggestions();
                break;
            case 'CREATE_ITEM':
                response = await handleCreateItem(message.payload);
                break;
            case 'UPDATE_ITEM':
                response = await handleUpdateItem(message.payload);
                break;
            case 'CREATE_ITEMS':
                response = await handleCreateItems(message.payload);
                break;
            case 'DELETE_ITEMS':
                response = await handleDeleteItems(message.payload);
                break;
            case 'TRASH_ITEMS':
                response = await handleTrashItems(message.payload, true);
                break;
            case 'RESTORE_ITEMS':
                response = await handleTrashItems(message.payload, false);
                break;
            case 'MOVE_ITEMS':
                response = await handleMoveItems(message.payload);
                break;
            case 'PIN_ITEM':
                response = await handlePinItem(message.payload);
                break;
            case 'EXCLUDE_SITE':
                response = await handleExcludeSite(message.payload);
                break;
            case 'GET_GENERATED_PASSWORDS':
                response = await handleGetGeneratedPasswords();
                break;
            case 'REMEMBER_GENERATED_PASSWORD':
                response = await handleRememberGeneratedPassword(message.payload);
                break;
            case 'GET_SETTINGS':
                response = await handleGetSettings();
                break;
            case 'SAVE_SETTINGS':
                response = await handleSaveSettings(message.payload);
                break;
            case 'GENERATE_RECOVERY_KIT':
                response = await handleGenerateRecoveryKit(message.payload);
                break;
            case 'DOWNLOAD_RECOVERY_KIT':
                response = await handleDownloadRecoveryKit(message.payload);
                break;
            case 'RESTORE_FROM_KIT':
                response = await handleRestoreFromKit(message.payload);
                break;
            case 'SYNC':
                response = await handleSync();
                break;
            case 'GET_PAGE_MATCHES':
                response = await handleGetPageMatches(message.payload);
                break;
            case 'GET_ACTIVE_TAB': {
                // Resolved here, avoiding internal extension/blank tabs.
                let tabs = await chrome.tabs.query({ active: true, lastFocusedWindow: true });
                let validTab = tabs.find(t => t.url && !t.url.startsWith('chrome-extension://') && !t.url.startsWith('moz-extension://') && !t.url.startsWith('about:'));
                if (!validTab) {
                    tabs = await chrome.tabs.query({ active: true, currentWindow: true });
                    validTab = tabs.find(t => t.url && !t.url.startsWith('chrome-extension://') && !t.url.startsWith('moz-extension://') && !t.url.startsWith('about:'));
                }
                if (!validTab) {
                    tabs = await chrome.tabs.query({ active: true });
                    validTab = tabs.find(t => t.url && !t.url.startsWith('chrome-extension://') && !t.url.startsWith('moz-extension://') && !t.url.startsWith('about:'));
                }
                response = { success: true, data: validTab?.url ? { id: validTab.id, url: validTab.url } : null };
                break;
            }
            case 'OPEN_POPUP_CREATE':
                await openVaultTab('?action=create&url=' + encodeURIComponent(message.payload?.url || ''));
                response = { success: true };
                break;
            case 'OPEN_VAULT':
                await openVaultTab(message.payload?.query ?? '');
                response = { success: true };
                break;
            case 'GET_IDENTITIES':
                response = await handleGetIdentities();
                break;
            case 'CREATE_IDENTITY':
                response = await handleCreateIdentity(message.payload);
                break;
            case 'UPDATE_IDENTITY':
                response = await handleUpdateIdentity(message.payload);
                break;
            case 'DELETE_IDENTITY':
                response = await handleDeleteIdentity(message.payload);
                break;
            case 'GENERATE_IDENTITY':
                response = await handleGenerateIdentity(message.payload);
                break;
            case 'ASSIGN_ITEM_TO_IDENTITY':
                response = await handleAssignItemToIdentity(message.payload);
                break;
            case 'UNASSIGN_ITEM_FROM_IDENTITY':
                response = await handleAssignItemToIdentity({ itemId: message.payload.itemId, identityId: null });
                break;
            case 'UPDATE_ITEM_LAST_USED':
                response = await handleUpdateItemLastUsed(message.payload);
                break;
            case 'WEBAUTHN_PREPARE':
                response = await handleWebAuthnPrepare(message.payload);
                break;
            case 'WEBAUTHN_CREATE':
                response = await handleWebAuthnCreate(message.payload);
                break;
            case 'WEBAUTHN_GET':
                response = await handleWebAuthnGet(message.payload);
                break;
            case 'OPEN_VAULT_UNLOCK':
                if (!fromOwnPage && sender.tab?.id !== undefined) {
                    await chrome.storage.session.set({ [RETURN_TAB_KEY]: { tabId: sender.tab.id, at: Date.now() } });
                }
                await openVaultTab('?action=unlock');
                response = { success: true };
                break;
            case 'GET_SYNC_STATUS':
                response = handleGetSyncStatus();
                break;
            case 'TEST_SYNC_CONNECTION':
                response = await handleTestSyncConnection();
                break;
            case 'GET_DEVICES':
                response = await handleGetDevices();
                break;
            case 'GET_PAGE_IDENTITIES':
                response = await handleGetPageIdentities(message.payload);
                break;
            case 'TOUCH_IDENTITY':
                response = await handleTouchIdentity(message.payload);
                break;
            case 'NOTE_IDENTIFIER':
                response = await handleNoteIdentifier(message.payload, sender.tab?.id);
                break;
            case 'QUEUE_SAVE_PROMPT':
                response = await handleQueueSavePrompt(message.payload, sender.tab?.id);
                break;
            case 'GET_PENDING_SAVE':
                response = await handleDescribePendingSave(sender);
                break;
            case 'CLEAR_PENDING_SAVE':
                if (sender.tab?.id !== undefined) await writePendingSave(sender.tab.id, null);
                response = { success: true };
                break;
            case 'GET_ENROLLMENT_STATE':
                response = await handleGetEnrollmentState();
                break;
            case 'ENROLL_MASTER_PASSWORD':
                response = await handleEnrollMasterPassword(message.payload);
                break;
            case 'RESET_DEVICE':
                response = await handleResetDevice(message.payload);
                break;
            case 'BOOTSTRAP_FROM_MASTER_PASSWORD':
                response = await handleBootstrapFromMasterPassword(message.payload);
                break;
            case 'SAVE_LOGIN_FROM_PAGE':
                response = await handleSaveLoginFromPage(message.payload);
                break;
            default:
                response = { success: false, error: 'Unknown message type' };
        }

        if (ACTIVITY_MESSAGES.has(message.type) && response.success && !response.locked) {
            void resetLockTimer();
        }

        sendResponse(response);
    })();

    return true;
});

chrome.runtime.onInstalled.addListener(() => {
    console.log('VaultWares Identity Manager installed');
});

startAutoSync(handleSync);
