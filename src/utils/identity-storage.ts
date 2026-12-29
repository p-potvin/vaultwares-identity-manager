import type { Identity, EncryptedVaultItem } from '../types';
import { encrypt, decrypt } from '../crypto/symmetric';
import { encapsulate, decapsulate, sign, verify, toBase64, fromBase64, canonicalJSON } from '../crypto/pqc';
import { localStore } from '../platform/store';

const IDENTITIES_KEY = 'vw_identities';
const ENVELOPE_VERSION = 2;

function identitySignaturePayload(env: {
    version: number;
    itemType: string;
    encapsulatedKey: string;
    ciphertext: string;
    nonce: string;
    metadata: unknown;
}): Uint8Array {
    return new TextEncoder().encode(
        [env.version, env.itemType, env.encapsulatedKey, env.ciphertext, env.nonce, canonicalJSON(env.metadata)].join('|'),
    );
}

export async function getEncryptedIdentities(): Promise<EncryptedVaultItem[]> {
    const result = await localStore.get(IDENTITIES_KEY) as Record<string, any>;
    return (result[IDENTITIES_KEY] as EncryptedVaultItem[]) ?? [];
}

/** One change at a time, for the same reason as `mutateEncryptedItems`. */
let identitiesLock: Promise<unknown> = Promise.resolve();

export function mutateEncryptedIdentities(
    change: (items: readonly EncryptedVaultItem[]) => EncryptedVaultItem[] | null,
): Promise<void> {
    const run = identitiesLock.then(async () => {
        const next = change(await getEncryptedIdentities());
        if (next) await localStore.set({ [IDENTITIES_KEY]: next });
    });
    identitiesLock = run.catch(() => undefined);
    return run;
}

export function saveEncryptedIdentity(enc: EncryptedVaultItem): Promise<void> {
    return mutateEncryptedIdentities(items =>
        items.some(i => i.id === enc.id) ? items.map(i => (i.id === enc.id ? enc : i)) : [...items, enc]);
}

export function deleteEncryptedIdentity(id: string): Promise<void> {
    return mutateEncryptedIdentities(items => items.filter(i => i.id !== id));
}

export function replaceAllEncryptedIdentities(items: EncryptedVaultItem[]): Promise<void> {
    return mutateEncryptedIdentities(() => items);
}

export function encryptIdentity(
    identity: Identity,
    kemPublicKey: Uint8Array,
    sigSecretKey: Uint8Array,
    deviceId: string,
): EncryptedVaultItem {
    const plaintext = new TextEncoder().encode(JSON.stringify({
        fullName: identity.fullName,
        gender: identity.gender,
        birthDate: identity.birthDate,
        nationality: identity.nationality,
        bio: identity.bio,
        email: identity.email,
        phone: identity.phone,
        address: identity.address,
        facePhoto: identity.facePhoto,
    }));
    // KEM-DEM: encrypt the identity (incl. any facePhoto) under the KEM shared
    // secret rather than a discarded random key. See envelope.ts for the same fix.
    const { ciphertext: encapsulatedKey, sharedSecret } = encapsulate(kemPublicKey);
    const { ciphertext, nonce } = encrypt(plaintext, sharedSecret);

    const envelope = {
        version: ENVELOPE_VERSION,
        itemType: 'identity',
        ciphertext: toBase64(ciphertext),
        nonce: toBase64(nonce),
        encapsulatedKey: toBase64(encapsulatedKey),
        metadata: { label: identity.fullName, ...identity.metadata },
        signature: '',
        createdAt: identity.createdAt,
        updatedAt: identity.updatedAt,
        authorDeviceId: deviceId,
        lastUsedAt: identity.lastUsedAt,
    };

    envelope.signature = toBase64(sign(identitySignaturePayload(envelope), sigSecretKey));

    return { id: identity.id, envelope, deletedAt: identity.deletedAt };
}

export function decryptIdentity(
    enc: EncryptedVaultItem,
    kemSecretKey: Uint8Array,
    sigPublicKey: Uint8Array,
): Identity {
    const { envelope } = enc;
    if (envelope.version !== ENVELOPE_VERSION) {
        throw new Error(`Unsupported identity envelope version: ${envelope.version}`);
    }
    const signature = fromBase64(envelope.signature);
    if (!verify(identitySignaturePayload(envelope), signature, sigPublicKey)) {
        throw new Error('Identity envelope signature verification failed');
    }

    const encapsulatedKey = fromBase64(envelope.encapsulatedKey);
    const sharedSecret = decapsulate(kemSecretKey, encapsulatedKey);
    const ciphertext = fromBase64(envelope.ciphertext);
    const nonce = fromBase64(envelope.nonce);
    const plaintext = decrypt(ciphertext, nonce, sharedSecret);
    const data = JSON.parse(new TextDecoder().decode(plaintext));

    return {
        id: enc.id,
        fullName: data.fullName,
        gender: data.gender,
        birthDate: data.birthDate,
        nationality: data.nationality,
        bio: data.bio,
        email: data.email,
        phone: data.phone,
        address: data.address,
        facePhoto: data.facePhoto ?? null,
        metadata: envelope.metadata as any,
        createdAt: envelope.createdAt,
        updatedAt: envelope.updatedAt,
        authorDeviceId: envelope.authorDeviceId,
        deletedAt: enc.deletedAt,
        lastUsedAt: envelope.lastUsedAt ?? null,
    };
}
