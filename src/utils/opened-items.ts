import type { EncryptedVaultItem, VaultItem } from '../types';
import { decrypt, encrypt } from '../crypto/symmetric';
import { fromBase64, toBase64 } from '../crypto/pqc';
import { localStore } from '../platform/store';

/**
 * Items that were already verified and opened.
 *
 * Checking a post-quantum signature takes a few milliseconds per item. The
 * browser stops the background after 30 seconds idle, so a large vault made
 * the popup wait seconds almost every time. The opened items are therefore
 * kept as one block sealed (AES-256-GCM) under the master key, which protects
 * them exactly as the keychain is protected: nothing is readable while locked.
 *
 * An entry only counts for the signature it was opened from.
 */
const KEY = 'vw_opened_items';
const SAVE_DELAY_MS = 1500;

/** The signature's leading hash: enough to tell two versions of an item apart. */
const versionOf = (enc: EncryptedVaultItem) => enc.envelope.signature.slice(0, 64);

type Entry = { version: string; item: VaultItem };

export class OpenedItems {
    private entries = new Map<string, Entry>();
    private loading: Promise<void> | null = null;
    private loadEpoch = 0;
    private saving: ReturnType<typeof setTimeout> | null = null;

    /** `masterKey` answers null while the vault is locked. */
    constructor(private masterKey: () => Promise<Uint8Array | null>) {}

    /** Brings back what an earlier run opened. Cheap once done. */
    load(): Promise<void> {
        if (this.loading) return this.loading;
        const epoch = ++this.loadEpoch;
        this.loading = (async () => {
            const key = await this.masterKey();
            if (!key || this.loadEpoch !== epoch) {
                if (this.loadEpoch === epoch) this.loading = null;
                return;
            }
            const stored = (await localStore.get(KEY))[KEY] as { ciphertext: string; nonce: string } | undefined;
            if (!stored || this.loadEpoch !== epoch) return;
            const currentKey = await this.masterKey();
            if (!currentKey || this.loadEpoch !== epoch) return;
            let plain: Uint8Array | null = null;
            try {
                plain = decrypt(fromBase64(stored.ciphertext), fromBase64(stored.nonce), currentKey);
                if (this.loadEpoch !== epoch) return;
                for (const [id, entry] of Object.entries(JSON.parse(new TextDecoder().decode(plain)) as Record<string, Entry>)) {
                    if (!this.entries.has(id)) this.entries.set(id, entry);
                }
            } catch {
                // Sealed under an earlier master key: every item is opened anew.
            } finally {
                plain?.fill(0);
            }
        })();
        return this.loading;
    }

    get(enc: EncryptedVaultItem): VaultItem | null {
        const entry = this.entries.get(enc.id);
        if (!entry || entry.version !== versionOf(enc)) return null;
        // deletedAt lives outside the signed envelope.
        return entry.item.deletedAt === enc.deletedAt ? entry.item : { ...entry.item, deletedAt: enc.deletedAt };
    }

    set(enc: EncryptedVaultItem, item: VaultItem): void {
        this.entries.set(enc.id, { version: versionOf(enc), item });
        this.saveSoon();
    }

    private saveSoon(): void {
        this.saving ??= setTimeout(() => { this.saving = null; void this.save(); }, SAVE_DELAY_MS);
    }

    /** Forgets items that are no longer in the vault. */
    keepOnly(ids: Set<string>): void {
        const gone = [...this.entries.keys()].filter(id => !ids.has(id));
        for (const id of gone) this.entries.delete(id);
        if (gone.length > 0) this.saveSoon();
    }

    async save(): Promise<void> {
        const key = await this.masterKey();
        if (!key) return;
        const { ciphertext, nonce } = encrypt(new TextEncoder().encode(JSON.stringify(Object.fromEntries(this.entries))), key);
        await localStore.set({ [KEY]: { ciphertext: toBase64(ciphertext), nonce: toBase64(nonce) } });
    }

    /** On lock: nothing opened stays in memory. The sealed block stays on disk. */
    clear(): void {
        this.loadEpoch += 1;
        this.entries.clear();
        this.loading = null;
        if (this.saving) { clearTimeout(this.saving); this.saving = null; }
    }

    async erase(): Promise<void> {
        this.clear();
        await localStore.remove([KEY]);
    }
}
