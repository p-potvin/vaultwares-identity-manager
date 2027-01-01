/**
 * The rules shared by the popup, the vault page and the page script: reading
 * items, searching, ordering, folders, password checks, 2FA keys and the
 * generator. Run with: node test/items.mjs
 */
import { pathToFileURL } from 'node:url';
import { join } from 'node:path';
import { compile, checker } from './_compile.mjs';

const { outDir, clean } = compile(['src/utils/items.ts', 'src/utils/opened-items.ts', 'src/crypto/kdf.ts', 'src/crypto/keychain.ts'], '.vw-items-build');
const { check, finish } = checker();
const load = path => import(pathToFileURL(join(outDir, path)));
const disk = new Map();
globalThis.chrome = { runtime: {}, storage: { local: {
    get: async keys => Object.fromEntries([].concat(keys).filter(k => disk.has(k)).map(k => [k, structuredClone(disk.get(k))])),
    set: async values => { for (const [k, v] of Object.entries(values)) disk.set(k, structuredClone(v)); },
    remove: async keys => { for (const k of [].concat(keys)) disk.delete(k); },
} } };

try {
    const items = await load('utils/items.js');
    const { readTotp, generateTotpCode } = await load('utils/totp.js');
    const generator = await load('utils/password-generator.js');
    const kdf = await load('crypto/kdf.js');

    let n = 0;
    const make = (label, data, extra = {}) => ({
        id: `i${++n}`, itemType: 'login', identityId: null, lastUsedAt: null, deletedAt: null,
        createdAt: '2026-01-01T00:00:00.000Z', updatedAt: '2026-01-01T00:00:00.000Z', authorDeviceId: 'd',
        ...extra,
        data: { url: '', username: '', password: '', ...data },
        metadata: { label, tags: [], favorite: false, ...extra.metadata },
    });

    /* reading */
    const oldNote = make('Codes', { notes: 'abc' });
    check('a login holding only notes reads as a note', items.kindOf(oldNote) === 'note');
    check('a login with a site and notes stays a login', items.kindOf(make('x', { url: 'a.ca', notes: 'abc' })) === 'login');
    check('the imported domain stands in for a missing address',
        items.sitesOf(make('x', {}, { metadata: { domain: 'old.example' } })).join() === 'old.example');

    /* folders */
    const tagged = { label: 'x', favorite: false, tags: ['imported', 'vault:Travail'] };
    check('a Proton vault is a folder', items.folderOf({ metadata: tagged }) === 'Travail');
    check('moving keeps the other tags', items.withFolder(tagged, 'Maison').tags.join() === 'imported,vault:Maison');
    check('no folder removes it', items.withFolder(tagged, ' ').tags.join() === 'imported');

    /* search */
    const vault = [make('Hydro-Québec', { url: 'hydroquebec.com', email: 'marie@example.com', password: 'secretword' }), make('Quebecor', { username: 'marc' }), make('Autre', { notes: 'chalet au Québec' })];
    const found = query => items.searchItems(vault, query).map(item => item.metadata.label).join('|');
    check('search ignores accents and case, best first', found('quebec') === 'Quebecor|Hydro-Québec|Autre', found('quebec'));
    check('every word has to match', found('hydro marie') === 'Hydro-Québec', found('hydro marie'));
    check('passwords are not searched', found('secretword') === '');

    /* which site an item is for */
    const login = url => make(url, { url }, { metadata: { domain: 'vaultwares.ca' } });
    const saved = ['vaultwares.ca', 'example.vaultwares.ca', 'subdomain.vaultwares.ca'].map(login);
    const offered = page => saved.map(item => [item, items.siteStrength(item, page)]).filter(([, s]) => s > 0)
        .sort((a, b) => b[1] - a[1]).map(([item]) => item.metadata.label ?? item.data.url).join();
    check('a subdomain gets its own first, then the main domain', offered('https://example.vaultwares.ca/x') === 'example.vaultwares.ca,vaultwares.ca', offered('https://example.vaultwares.ca/x'));
    check('its sibling does not see it', offered('https://subdomain.vaultwares.ca') === 'subdomain.vaultwares.ca,vaultwares.ca');
    check('the main domain gets its own only', offered('https://www.vaultwares.ca') === 'vaultwares.ca');

    /* order */
    const now = new Date(2026, 5, 15, 12);
    const at = days => new Date(now.getTime() - days * 86_400_000).toISOString();
    const dated = [make('old', {}, { updatedAt: at(90) }), make('pin', {}, { updatedAt: at(200), metadata: { favorite: true } }), make('now', {}, { updatedAt: at(90), lastUsedAt: at(0) }), make('week', {}, { updatedAt: at(3) })];
    const groups = items.groupItems(dated, 'recent', now).map(group => `${group.key}:${group.items.map(i => i.metadata.label)}`).join(' ');
    check('groups by use, pinned first', groups === 'pinned:pin today:now week:week older:old', groups);
    check('letters for the name order', items.groupItems([make('élan', {}), make('9gag', {})], 'name').map(g => g.key).join() === '#,E');

    /* password check */
    const same = 'Correct-Horse-Battery-9';
    const report = items.checkHealth([
        make('A', { url: 'a.ca', password: same }), make('B', { url: 'github.com', password: same }), make('C', { url: 'c.ca', password: 'soleil1' }),
        make('Gone', { url: 'reddit.com', password: 'soleil1' }, { metadata: { trashedAt: at(1) } }),
        make('D', { url: 'dropbox.com', password: 'xk2!Vq9#tL0p', totpSecret: 'JBSWY3DPEHPK3PXP' }),
    ]);
    check('weak passwords', report.weak.map(i => i.metadata.label).join() === 'C');
    check('reused passwords, trash left out', report.reused.length === 1 && report.reused[0].length === 2);
    check('2FA missing only where it is offered and not set', report.missingTotp.map(i => i.metadata.label).join() === 'B');

    /* 2FA keys */
    const bare = generateTotpCode('JBSWY3DPEHPK3PXP');
    const read = readTotp('jbsw y3dp-ehpk 3pxp');
    check('spaces, dashes and small letters in a key', !!read && generateTotpCode(read.secret, read) === bare);
    const uri = readTotp('otpauth://totp/A:b?secret=JBSWY3DPEHPK3PXP&digits=8&period=60&algorithm=SHA256');
    check('an address keeps its length, period and algorithm', uri?.digits === 8 && uri.period === 60 && uri.algorithm === 'SHA256', JSON.stringify(uri));
    check('nonsense gives nothing', readTotp('not a key!') === null && readTotp('') === null && readTotp(undefined) === null);

    /* generator */
    const all = { length: 8, uppercase: true, lowercase: true, numbers: true, symbols: true, standardSymbolsOnly: true };
    const made = Array.from({ length: 400 }, () => generator.generatePassword(all));
    check('every kind asked for is present', made.every(p => p.length === 8 && /[A-Z]/.test(p) && /[a-z]/.test(p) && /\d/.test(p) && /[^A-Za-z0-9]/.test(p)));
    check('one word is weak, a passphrase is not',
        generator.measurePasswordStrength('Montreal2024!') < 2 && generator.measurePasswordStrength('correct-Horse-9-battery') >= 3);
    check('a repeated letter is not strong', generator.measurePasswordStrength('a'.repeat(40)) < 2);

    /* opened items kept between two runs of the background */
    const { OpenedItems } = await load('utils/opened-items.js');
    const sealed = signature => ({ id: 'a', envelope: { signature: signature.repeat(64) }, deletedAt: null });
    let master = new Uint8Array(32).fill(1);
    const first = new OpenedItems(async () => master);
    await first.load();
    first.set(sealed('x'), make('Kept', { password: 'plain-secret' }));
    await first.save();
    first.clear();
    check('nothing opened stays in memory after a lock', first.get(sealed('x')) === null);
    check('what is kept on disk is not readable', !JSON.stringify([...disk]).includes('plain-secret') && !JSON.stringify([...disk]).includes('Kept'));
    const second = new OpenedItems(async () => master);
    await second.load();
    check('a restarted background has it back', second.get(sealed('x'))?.data.password === 'plain-secret');
    check('a changed item is opened anew', second.get(sealed('y')) === null);
    second.keepOnly(new Set());
    await second.save();
    second.clear();
    await second.load();
    check('a deleted item leaves the disk too', second.get(sealed('x')) === null);
    await first.load();
    first.set(sealed('x'), make('Kept', {}));
    await first.save();
    first.clear();
    master = new Uint8Array(32).fill(2);
    const other = new OpenedItems(async () => master);
    await other.load();
    check('another key opens nothing', other.get(sealed('x')) === null);
    master = null;
    const lockedItems = new OpenedItems(async () => master);
    await lockedItems.load();
    check('locked opens nothing', lockedItems.get(sealed('x')) === null);

    // Lock racing with an in-flight load() must never populate plaintext entries.
    master = new Uint8Array(32).fill(1);
    const seedRace = new OpenedItems(async () => master);
    seedRace.set(sealed('r'), make('RaceSecret', { password: 'race-password' }));
    await seedRace.save();
    seedRace.clear();
    const racing = new OpenedItems(async () => master);
    const loadPromise = racing.load();
    master = null;
    racing.clear();
    await loadPromise;
    check('locking while OpenedItems.load() is in flight leaves memory empty', racing.get(sealed('r')) === null);

    /* a lock wipes the key, but never under work that is still using it */
    const keychain = await load('crypto/keychain.js');
    const unwrapped = new Uint8Array(32).fill(7);
    await keychain.setCachedMasterKey(unwrapped);
    const inUse = await keychain.getCachedMasterKey();
    await keychain.setCachedMasterKey(null);
    check('a lock leaves the key of work in progress intact', inUse.every(b => b === 7) && unwrapped.every(b => b === 7));
    check('and the vault is locked', await keychain.getCachedMasterKey() === null);

    /* key derivation: a different answer here would lock people out */
    const salt = new Uint8Array(16).map((_, i) => i * 7);
    const [fast, slow] = [await kdf.deriveKeyFromPinFast('4821é', salt), kdf.deriveKeyFromPin('4821é', salt)];
    check('the fast key derivation gives the same key', Buffer.from(fast).equals(Buffer.from(slow)));
    other.clear();
    lockedItems.clear();
    first.clear();
    second.clear();
} finally {
    clean();
}
finish();
