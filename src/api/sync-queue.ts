import { getEncryptedItems, setSyncCursor, mutateEncryptedItems } from '../utils/storage';
import { getEncryptedIdentities, mutateEncryptedIdentities } from '../utils/identity-storage';
import { pushChanges, pullChanges } from '../api/sync';
import type { EncryptedVaultItem } from '../types';
import { localStore } from '../platform/store';
import { getKeychain } from '../crypto/keychain';
import { isSignedByThisAccount } from '../crypto/envelope';
import { fromBase64 } from '../crypto/pqc';

const QUEUE_KEY = 'vw_sync_queue';
const LAST_SYNC_KEY = 'vw_last_sync_at';
/** The signing key every stored item has already been checked against. */
export const VERIFIED_KEY = 'vw_items_verified_for';

/**
 * What still has to reach the server.
 *
 * A `delete` entry is the only record of a deletion (the item itself is gone
 * from storage), so it must survive until the server has it. `create` and
 * `update` entries only say "there is something to send": the envelope that
 * travels is whatever is in storage when the sync runs.
 */
interface QueueEntry {
    id: string;
    operation: 'create' | 'update' | 'delete';
    itemId: string;
    createdAt: string;
}

let queueLock: Promise<unknown> = Promise.resolve();

async function getQueue(): Promise<QueueEntry[]> {
    const result = await localStore.get(QUEUE_KEY);
    return (result[QUEUE_KEY] as QueueEntry[]) ?? [];
}

/** One change to the queue at a time, so two saves cannot erase each other's entry. */
function mutateQueue(change: (queue: QueueEntry[]) => QueueEntry[]): Promise<void> {
    const run = queueLock.then(async () => {
        await localStore.set({ [QUEUE_KEY]: change(await getQueue()) });
    });
    queueLock = run.catch(() => undefined);
    return run;
}

/**
 * Drops everything waiting to be pushed.
 *
 * For device reset: queued work belongs to a keypair that is about to stop
 * existing.
 */
export async function clearQueue(): Promise<void> {
    await mutateQueue(() => []);
}

function enqueue(operation: QueueEntry['operation'], itemId: string, notBefore = 0): Promise<void> {
    const entry: QueueEntry = { id: crypto.randomUUID(), operation, itemId, createdAt: new Date(Math.max(Date.now(), notBefore)).toISOString() };
    // The latest thing done to an item is the one that counts.
    return mutateQueue(queue => [...queue.filter(q => q.itemId !== itemId), entry]);
}

export const enqueueCreate = (item: EncryptedVaultItem): Promise<void> => enqueue('create', item.id);
export const enqueueUpdate = (item: EncryptedVaultItem): Promise<void> => enqueue('update', item.id);
/**
 * `lastEdit` is the item's `updatedAt` as it was on screen. Another device's
 * clock may run ahead of this one, and deleting what you can see has to count
 * as later than the edit you are looking at.
 */
export const enqueueDelete = (itemId: string, lastEdit?: string): Promise<void> => enqueue('delete', itemId, time(lastEdit) + 1);

/** A deletion on its way to the server: an id and a time, no envelope. */
export interface SyncTombstone {
    id: string;
    envelope: null;
    deletedAt: string;
}

export interface SyncResult {
    pushed: number;
    pulled: number;
    foreign: number;
    ok: boolean;
    error?: string;
}

export const SYNC_PUSH_BATCH_SIZE = 200;

export function chunkEntries<T>(items: T[], size: number = SYNC_PUSH_BATCH_SIZE): T[][] {
    if (size < 1) throw new Error('Batch size must be at least 1');
    const batches: T[][] = [];
    for (let i = 0; i < items.length; i += size) {
        batches.push(items.slice(i, i + size));
    }
    return batches;
}

const time = (iso: string | null | undefined): number => (iso ? new Date(iso).getTime() : 0);

/** Envelopes already found not to be ours; checking one costs milliseconds. */
const knownForeign = new Set<string>();

let running: Promise<SyncResult> | null = null;

/** One sync at a time; whoever asks while one is running gets that one's result. */
export function fullSync(): Promise<SyncResult> {
    running ??= syncOnce().finally(() => { running = null; });
    return running;
}

async function syncOnce(): Promise<SyncResult> {
    try {
        const keychain = await getKeychain();
        if (!keychain?.sigPublicKey) {
            // No account yet, or mid-reset. Syncing here would push whatever
            // happens to be left in storage against an account it may not
            // belong to.
            return { pushed: 0, pulled: 0, foreign: 0, ok: false, error: 'Keychain not initialized' };
        }
        const sigPublicKey = fromBase64(keychain.sigPublicKey);

        /*
         * Envelopes not signed by the current account never go up and never
         * come in. After a key rotation the server still holds items sealed by
         * the retired keychain; accepting them would multiply permanently
         * unopenable items across every device. Checking a signature needs only
         * the public half, so this works while the vault is locked.
         *
         * It is also ~4 ms each, so it is done once per envelope: what is in
         * storage was checked on the way in, and only needs a fresh look when
         * the account's key has changed since.
         */
        const isOurs = (item: EncryptedVaultItem): boolean => {
            const signature = item.envelope?.signature;
            if (!signature || knownForeign.has(signature)) return false;
            const ours = isSignedByThisAccount(item, sigPublicKey);
            if (!ours) knownForeign.add(signature);
            return ours;
        };
        let droppedLocally = 0;
        const verifiedFor = (await localStore.get(VERIFIED_KEY))[VERIFIED_KEY];
        if (verifiedFor !== keychain.sigPublicKey) {
            knownForeign.clear();
            const dropForeign = (items: readonly EncryptedVaultItem[]) => {
                const kept = items.filter(isOurs);
                droppedLocally += items.length - kept.length;
                return kept.length === items.length ? null : kept;
            };
            await mutateEncryptedItems(dropForeign);
            await mutateEncryptedIdentities(dropForeign);
            await localStore.set({ [VERIFIED_KEY]: keychain.sigPublicKey });
        }

        const queueAtStart = await getQueue();

        // Deletions first: they have no envelope to compare, and sending them
        // before reading means the read already reflects them.
        const tombstones: SyncTombstone[] = queueAtStart
            .filter(q => q.operation === 'delete')
            .map(q => ({ id: q.itemId, envelope: null, deletedAt: q.createdAt || new Date().toISOString() }));
        for (const batch of chunkEntries(tombstones)) await pushChanges(batch, null);

        const localBefore = [...await getEncryptedItems(), ...await getEncryptedIdentities()];
        const localById = new Map(localBefore.map(item => [item.id, item]));

        // Always the full list (no cursor), so "missing from the answer" can be
        // read as "the server does not have it".
        const remote = new Map<string, EncryptedVaultItem>();
        let cursor: string | null = null;
        for (;;) {
            const page = await pullChanges(cursor);
            for (const item of page.items ?? []) remote.set(item.id, item);
            if (!page.hasMore || !page.cursor || page.cursor === cursor) { cursor = page.cursor; break; }
            cursor = page.cursor;
        }

        // Up: only what the server lacks or has an older copy of.
        const outgoing = localBefore.filter(item => {
            const theirs = remote.get(item.id);
            if (!theirs) return true;
            const mine = time(item.envelope.updatedAt);
            return mine > time(theirs.envelope?.updatedAt) && mine > time(theirs.deletedAt);
        });
        for (const batch of chunkEntries(outgoing)) await pushChanges(batch, cursor);

        /*
         * Down: merged into what is in storage *now*. Everything above waited on
         * the network, and the user may have saved, edited or deleted something
         * in the meantime; writing back the list read at the start erased it.
         */
        let accepted = 0;
        let foreign = 0;
        const deletedHere = new Map(
            [...queueAtStart, ...await getQueue()].filter(q => q.operation === 'delete').map(q => [q.itemId, time(q.createdAt)]),
        );
        const incoming: EncryptedVaultItem[] = [];
        for (const item of remote.values()) {
            if (item.deletedAt) { incoming.push(item); continue; }
            const mine = localById.get(item.id);
            if (mine && time(mine.envelope.updatedAt) >= time(item.envelope?.updatedAt)) continue;
            if (isOurs(item)) incoming.push(item);
            else foreign += 1;
        }
        const merge = (belongs: (item: EncryptedVaultItem) => boolean) => (current: readonly EncryptedVaultItem[]) => {
            const next = new Map(current.map(item => [item.id, item]));
            let changed = false;
            for (const item of incoming) {
                const mine = next.get(item.id);
                if (item.deletedAt) {
                    // An edit made here after the deletion elsewhere wins, as it does on the server.
                    if (mine && time(mine.envelope.updatedAt) <= time(item.deletedAt)) {
                        next.delete(item.id);
                        changed = true;
                    }
                    continue;
                }
                // Deleted here, unless another device edited it after that.
                if (!belongs(item) || (deletedHere.get(item.id) ?? -1) >= time(item.envelope.updatedAt)) continue;
                // Known at the start and gone now: deleted here while we waited.
                if (!mine && localById.has(item.id)) continue;
                if (mine && time(mine.envelope.updatedAt) >= time(item.envelope.updatedAt)) continue;
                next.set(item.id, item);
                accepted += 1;
                changed = true;
            }
            return changed ? [...next.values()] : null;
        };
        // An identity travels like any other envelope; only its shelf differs.
        const isIdentity = (item: EncryptedVaultItem) => (item.envelope.itemType as string) === 'identity';
        await mutateEncryptedItems(merge(item => !isIdentity(item)));
        await mutateEncryptedIdentities(merge(isIdentity));

        // Only what this run dealt with; anything queued since waits its turn.
        const done = new Set(queueAtStart.map(q => q.id));
        await mutateQueue(queue => queue.filter(q => !done.has(q.id)));
        if (cursor) await setSyncCursor(cursor);
        await localStore.set({ [LAST_SYNC_KEY]: Date.now() });

        return {
            pushed: outgoing.length + tombstones.length,
            pulled: accepted,
            foreign: droppedLocally + foreign,
            ok: true,
        };
    } catch (e) {
        console.warn('Full sync failed:', e);
        return { pushed: 0, pulled: 0, foreign: 0, ok: false, error: (e as Error).message };
    }
}

/** Runs a sync and reports it in terms of queued work. */
export async function processQueue(): Promise<{ processed: number; failed: number }> {
    const waiting = (await getQueue()).length;
    const result = await fullSync();
    return result.ok ? { processed: waiting, failed: 0 } : { processed: 0, failed: waiting };
}

/* ------------------------------------------------------------- scheduling */

const PERIOD_MS = 5 * 60_000;
const SOON_MS = 1_500;

let onAutoSync: () => Promise<unknown> = fullSync;
let periodic: ReturnType<typeof setInterval> | null = null;
let soon: ReturnType<typeof setTimeout> | null = null;

/** Sends a change on its way moments after it is made, rather than at the next tick. */
export function syncSoon(): void {
    if (soon) clearTimeout(soon);
    soon = setTimeout(() => { soon = null; void onAutoSync(); }, SOON_MS);
}

/** Syncs unless one finished recently and nothing is waiting. */
export async function syncIfStale(maxAgeMs: number = PERIOD_MS): Promise<void> {
    const last = (await localStore.get(LAST_SYNC_KEY))[LAST_SYNC_KEY] as number | undefined;
    if ((await getQueue()).length > 0 || !last || Date.now() - last > maxAgeMs) await onAutoSync();
}

/**
 * Called every time the background starts, which for a service worker is many
 * times an hour, so starting is not in itself a reason to download the vault.
 */
export function startAutoSync(run: () => Promise<unknown> = fullSync): void {
    onAutoSync = run;
    if (periodic) clearInterval(periodic);
    void syncIfStale();
    periodic = setInterval(() => { void syncIfStale(PERIOD_MS - 1000); }, PERIOD_MS);
}

export function stopAutoSync(): void {
    if (periodic) clearInterval(periodic);
    if (soon) clearTimeout(soon);
    periodic = null;
    soon = null;
}
