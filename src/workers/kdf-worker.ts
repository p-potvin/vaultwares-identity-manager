import { deriveKeyFromPinFast } from '../crypto/kdf';

/**
 * Argon2id off the main thread.
 *
 * A derivation is a noticeable stretch of hashing. Run inline in the background
 * document, it blocks that document's event loop — and every message the
 * popup, vault, or badge sends during those seconds queues behind it, which
 * reads as "the extension is broken". Here the event page stays responsive
 * and answers immediately; only the derivation itself waits.
 */

interface DeriveRequest { id: number; pin: string; salt: Uint8Array }
interface DeriveOk { id: number; key: Uint8Array }
interface DeriveErr { id: number; error: string }

const scope = self as unknown as {
    onmessage: ((e: MessageEvent<DeriveRequest>) => void) | null;
    postMessage: (msg: DeriveOk | DeriveErr, transfer?: Transferable[]) => void;
};

scope.onmessage = async (e) => {
    const { id, pin, salt } = e.data;
    try {
        const raw = await deriveKeyFromPinFast(pin, salt);
        const key = new Uint8Array(raw);
        raw.fill(0);
        scope.postMessage({ id, key }, [key.buffer]);
    } catch (err) {
        scope.postMessage({ id, error: (err as Error).message });
    }
};
