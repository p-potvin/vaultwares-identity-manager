import { argon2id as argon2idWasm } from 'hash-wasm';
import { argon2id } from '@noble/hashes/argon2';
import { randomBytes } from '@noble/hashes/utils';

const SALT_SIZE = 16;
const KEY_SIZE = 32;

export function generateSalt(): Uint8Array {
    return randomBytes(SALT_SIZE);
}

export function deriveKeyFromPin(pin: string, salt: Uint8Array): Uint8Array {
    const params = {
        t: 3,
        m: 65536,
        p: 1,
        dkLen: KEY_SIZE,
    };
    const pinBytes = new TextEncoder().encode(pin);
    try {
        return argon2id(pinBytes, salt, params);
    } finally {
        pinBytes.fill(0);
    }
}

/**
 * The same derivation in WebAssembly, about ten times faster, which is the
 * difference between an unlock that is felt and one that is not. Anything that
 * keeps it from running (a page without `wasm-unsafe-eval`, an old engine)
 * falls back to the script version: same key, just slower.
 */
export async function deriveKeyFromPinFast(pin: string, salt: Uint8Array): Promise<Uint8Array> {
    const pinBytes = new TextEncoder().encode(pin);
    try {
        return await argon2idWasm({
            password: pinBytes, salt,
            iterations: 3, memorySize: 65536, parallelism: 1, hashLength: KEY_SIZE, outputType: 'binary',
        });
    } catch {
        return deriveKeyFromPin(pin, salt);
    } finally {
        pinBytes.fill(0);
    }
}

export function saltToBase64(salt: Uint8Array): string {
    return btoa(String.fromCharCode(...salt));
}

export function saltFromBase64(saltB64: string): Uint8Array {
    return Uint8Array.from(atob(saltB64), c => c.charCodeAt(0));
}
