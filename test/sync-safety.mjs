/**
 * Sync must never lose what the user does while it is running.
 * Drives the real sync against an in-memory server that answers like
 * vault-warden, with edits landing between its requests.
 * Run with: node test/sync-safety.mjs
 */
import { pathToFileURL } from 'node:url';
import { join } from 'node:path';
import { compile, checker } from './_compile.mjs';

const { outDir, clean } = compile(['src/api/sync-queue.ts', 'src/crypto/envelope.ts', 'src/crypto/pqc.ts'], '.vw-sync-safety-build');
const { check, finish } = checker();

/* ---- storage that copies on the way in and out, like the browser's ---- */
const area = () => {
    const kv = new Map();
    return {
        kv,
        get: async keys => Object.fromEntries([].concat(keys).filter(k => kv.has(k)).map(k => [k, structuredClone(kv.get(k))])),
        set: async values => { for (const [k, v] of Object.entries(values)) kv.set(k, structuredClone(v)); },
        remove: async keys => { for (const k of [].concat(keys)) kv.delete(k); },
    };
};
const local = area();
globalThis.chrome = { storage: { local, session: area() }, runtime: {} };

/* ---- server ---- */
const server = new Map();
let hooks = {};
let requests = [];
globalThis.fetch = async (url, init = {}) => {
    const path = new URL(url).pathname;
    const reply = body => ({ ok: true, status: 200, json: async () => structuredClone(body) });
    if (init.method === 'POST') {
        const { items } = JSON.parse(init.body);
        requests.push({ kind: 'push', items });
        for (const entry of items) {
            const stored = server.get(entry.id);
            if (entry.deletedAt) {
                if (stored) {
                    const storedUpdated = stored.envelope?.updatedAt ? Date.parse(stored.envelope.updatedAt) : 0;
                    const incomingDeleted = Date.parse(entry.deletedAt);
                    if (!Number.isFinite(incomingDeleted) || incomingDeleted > storedUpdated) {
                        stored.deletedAt = entry.deletedAt;
                    }
                }
                continue;
            }
            const newest = [stored?.envelope?.updatedAt, stored?.deletedAt].filter(Boolean).map(d => Date.parse(d));
            if (newest.some(d => d >= Date.parse(entry.envelope.updatedAt))) continue;
            server.set(entry.id, { id: entry.id, envelope: entry.envelope, deletedAt: null });
        }
        await hooks.afterPush?.();
        return reply({ cursor: 'c', conflicts: [] });
    }
    if (path.endsWith('/changes')) {
        requests.push({ kind: 'pull' });
        const snapshot = structuredClone([...server.values()]);
        await hooks.afterPull?.();
        return reply({ items: snapshot, cursor: 'c', hasMore: false });
    }
    throw new Error(`unexpected ${path}`);
};

const load = p => import(pathToFileURL(join(outDir, p)).href);
try {
    const sync = await load('api/sync-queue.js');
    const store = await load('utils/storage.js');
    const { createEnvelope, createVaultItem } = await load('crypto/envelope.js');
    const pqc = await load('crypto/pqc.js');

    const kem = pqc.generateKemKeyPair();
    const sig = pqc.generateSigKeyPair();
    await local.set({ vw_keychain: { kemPublicKey: pqc.toBase64(kem.publicKey), sigPublicKey: pqc.toBase64(sig.publicKey), deviceId: 'test' } });

    let clock = Date.parse('2026-01-01T00:00:00.000Z');
    const seal = (id, label, at = (clock += 1000)) => createEnvelope({
        ...createVaultItem('login', { url: 'a.test', username: 'u', password: label }, { label, tags: [], favorite: false }, 'test'),
        id, createdAt: new Date(at).toISOString(), updatedAt: new Date(at).toISOString(),
    }, kem.publicKey, sig.secretKey, 'test');
    const labels = async () => (await store.getEncryptedItems()).map(i => i.envelope.metadata.label).sort();
    const reset = async () => {
        server.clear(); hooks = {}; requests = [];
        await store.replaceAllEncryptedItems([]);
        await sync.clearQueue();
    };
    const add = async item => { await store.saveEncryptedItem(item); await sync.enqueueCreate(item); };

    // 1. Saved while a sync is waiting on the network.
    await reset();
    await add(seal('a', 'A'));
    hooks.afterPull = async () => { hooks = {}; await add(seal('b', 'B')); };
    await sync.processQueue();
    check('an item saved during a sync is kept', (await labels()).join() === 'A,B', await labels());
    await sync.processQueue();
    check('and reaches the server on the next sync', server.has('b'));

    // 2. Edited while a sync is waiting.
    await reset();
    await add(seal('a', 'old'));
    await sync.processQueue();
    hooks.afterPull = async () => {
        hooks = {};
        const edited = seal('a', 'new');
        await store.saveEncryptedItem(edited); await sync.enqueueUpdate(edited);
    };
    await sync.processQueue();
    check('an edit made during a sync is kept', (await labels()).join() === 'new', await labels());
    await sync.processQueue();
    check('and the edit reaches the server', server.get('a')?.envelope.metadata.label === 'new');

    // 3. Deleted while a sync is waiting.
    await reset();
    await add(seal('a', 'A'));
    await sync.processQueue();
    hooks.afterPull = async () => { hooks = {}; await store.deleteEncryptedItem('a'); await sync.enqueueDelete('a'); };
    await sync.processQueue();
    check('an item deleted during a sync stays deleted', (await labels()).length === 0, await labels());
    await sync.processQueue();
    check('and the deletion reaches the server', !!server.get('a')?.deletedAt);

    // 4. Several deletions queued before one sync (offline, for example).
    await reset();
    for (const id of ['a', 'b', 'c']) await add(seal(id, id));
    await sync.processQueue();
    for (const id of ['a', 'b', 'c']) { await store.deleteEncryptedItem(id); await sync.enqueueDelete(id); }
    await sync.processQueue();
    check('every queued deletion is sent, not only the last', ['a', 'b', 'c'].every(id => server.get(id)?.deletedAt));
    check('and none of them come back', (await labels()).length === 0, await labels());

    // 5. Two saves at once.
    await reset();
    await Promise.all(['a', 'b', 'c', 'd'].map(id => add(seal(id, id))));
    check('simultaneous saves all land', (await labels()).length === 4, await labels());

    // 6. Only changes travel.
    await sync.processQueue();
    requests = [];
    await sync.processQueue();
    const idlePushed = requests.filter(r => r.kind === 'push').flatMap(r => r.items).length;
    check('a sync with nothing new uploads nothing', idlePushed === 0, `uploaded ${idlePushed}`);
    const edited = seal('b', 'b2');
    await store.saveEncryptedItem(edited); await sync.enqueueUpdate(edited);
    requests = [];
    await sync.processQueue();
    const uploaded = requests.filter(r => r.kind === 'push').flatMap(r => r.items).map(i => i.id);
    check('a single edit uploads a single item', uploaded.join() === 'b', uploaded);

    // 7. Newer copies and deletions made elsewhere still arrive.
    server.set('a', { id: 'a', envelope: seal('a', 'from phone').envelope, deletedAt: null });
    server.get('c').deletedAt = new Date().toISOString();
    await sync.processQueue();
    check('a newer copy from another device replaces ours', (await labels()).includes('from phone'), await labels());
    check('a deletion from another device applies', !(await store.getEncryptedItems()).some(i => i.id === 'c'));

    // 8. Someone else's envelopes never get in.
    const other = pqc.generateSigKeyPair();
    const foreign = createEnvelope({ ...createVaultItem('login', { url: '', username: '', password: '' }, { label: 'x', tags: [], favorite: false }, 't') }, kem.publicKey, other.secretKey, 't');
    server.set(foreign.id, { id: foreign.id, envelope: foreign.envelope, deletedAt: null });
    const result = await sync.fullSync();
    check('an envelope signed by another account is refused', !(await store.getEncryptedItems()).some(i => i.id === foreign.id) && result.foreign === 1);

    // 9. A failed upload keeps the work queued.
    await add(seal('z', 'z'));
    const realFetch = globalThis.fetch;
    globalThis.fetch = async () => { throw new Error('offline'); };
    const failed = await sync.processQueue();
    globalThis.fetch = realFetch;
    check('an offline sync reports the failure', failed.failed > 0);
    await sync.processQueue();
    check('and the item is sent once back online', server.has('z'));

    // 10. An offline deletion carries its actual deletion time, so a newer edit elsewhere wins.
    await reset();
    const tEarly = Date.parse('2026-01-01T10:00:00.000Z');
    await add(seal('lww', 'v1', tEarly));
    await sync.processQueue();
    await store.deleteEncryptedItem('lww');
    await sync.enqueueDelete('lww');
    // Force queued deletion timestamp before the remote edit timestamp.
    const queued = await local.get('vw_sync_queue');
    queued.vw_sync_queue[0].createdAt = '2026-01-01T10:05:00.000Z';
    await local.set(queued);
    // Meanwhile another device updates the item at 10:30.
    server.set('lww', { id: 'lww', envelope: seal('lww', 'newer-from-phone', Date.parse('2026-01-01T10:30:00.000Z')).envelope, deletedAt: null });
    await sync.processQueue();
    check('an older offline deletion does not destroy a newer edit from another device',
        (await labels()).includes('newer-from-phone') && server.get('lww')?.deletedAt === null, await labels());

    // 11. The edit came from a device whose clock is ahead; the deletion still counts.
    await reset();
    const ahead = seal('ahead', 'from-the-future', Date.now() + 3_600_000);
    await add(ahead);
    await sync.processQueue();
    await store.deleteEncryptedItem('ahead');
    await sync.enqueueDelete('ahead', ahead.envelope.updatedAt);
    await sync.processQueue();
    check('deleting an item edited by a device with a fast clock sticks', !!server.get('ahead')?.deletedAt && (await labels()).length === 0);
} finally {
    clean();
}
finish();
process.exit(process.exitCode ?? 0);
