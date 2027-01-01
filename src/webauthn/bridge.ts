/**
 * Content-script half of the WebAuthn bridge (isolated world, document_start).
 *
 * Sits between the page script, which can be hostile, and the background, which
 * holds the keys. Its job is to refuse to be a straight pipe: the user approves
 * every ceremony here before the background is asked to sign anything.
 */

import { PAGE_SOURCE, CONTENT_SOURCE, type PageRequest, type PageReply } from './protocol';
import { requestConsent, dismissConsent, type ConsentAccount } from './consent';
import { offerConditional, withdrawConditional, type ConditionalRequest } from './conditional';
import type {
    CeremonySummary,
    SerializedAssertionResponse,
    SerializedAttestationResponse,
    SerializedCreationOptions,
    SerializedRequestOptions,
    WebAuthnFailure,
} from './types';

const DEFAULT_TIMEOUT_MS = 60_000;
const MIN_TIMEOUT_MS = 15_000;
const MAX_TIMEOUT_MS = 300_000;
const UNLOCK_POLL_MS = 700;

interface PrepareResult {
    enabled: boolean;
    locked: boolean;
    hasPasskey: boolean;
    summary: CeremonySummary;
    accounts: ConsentAccount[];
}

interface BackgroundResponse<T> {
    success: boolean;
    data?: T;
    error?: string;
    errorName?: WebAuthnFailure['errorName'];
}

function sendToBackground<T>(type: string, payload: unknown): Promise<BackgroundResponse<T>> {
    return new Promise(resolve => {
        chrome.runtime.sendMessage({ type, payload }, (response: BackgroundResponse<T>) => {
            if (chrome.runtime.lastError) {
                resolve({ success: false, error: chrome.runtime.lastError.message });
                return;
            }
            resolve(response ?? { success: false, error: 'No response from VaultWares' });
        });
    });
}

function reply(message: PageReply): void {
    window.postMessage(message, window.location.origin);
}

function fail(requestId: string, errorName: WebAuthnFailure['errorName'], message: string): void {
    reply({ source: CONTENT_SOURCE, requestId, status: 'error', error: { errorName, message } });
}

/** Hands the request to the browser, which then asks the way it always has. */
function stepAside(requestId: string): void {
    reply({ source: CONTENT_SOURCE, requestId, status: 'fallback' });
}

function clampTimeout(requested?: number): number {
    if (!requested || Number.isNaN(requested)) return DEFAULT_TIMEOUT_MS;
    return Math.min(Math.max(requested, MIN_TIMEOUT_MS), MAX_TIMEOUT_MS);
}

/* --------------------------------------------------------------- unlocking */

/**
 * Polls the background until the vault reports unlocked. The PIN is entered in
 * the extension's own UI; this side only ever learns the boolean.
 */
function waitForUnlock(deadline: number): Promise<boolean> {
    return new Promise(resolve => {
        const tick = async () => {
            if (Date.now() > deadline) {
                resolve(false);
                return;
            }
            const response = await sendToBackground<{ unlocked: boolean }>('GET_UNLOCKED', {});
            if (response.success && response.data?.unlocked) {
                resolve(true);
                return;
            }
            setTimeout(() => void tick(), UNLOCK_POLL_MS);
        };
        setTimeout(() => void tick(), UNLOCK_POLL_MS);
    });
}

/* --------------------------------------------------------------- ceremonies */

/** Requests the page is still waiting on, with what to undo if it stops. */
const inFlight = new Map<string, () => void>();

/** True only when this frame and every ancestor up to `window.top` share one origin (WebAuthn §5.1.3). */
function sameOriginWithAncestors(): boolean {
    try {
        let current: Window = window;
        while (current !== window.top && current.parent && current.parent !== current) {
            if (current.parent.location.origin !== window.location.origin) return false;
            current = current.parent;
        }
        return window.top!.location.origin === window.location.origin;
    } catch {
        return false;
    }
}

/** A frame from another site may only do this where the page around it allows it. */
function frameMayAsk(kind: 'create' | 'get'): boolean {
    if (sameOriginWithAncestors()) return true;
    const doc = document as Document & {
        permissionsPolicy?: { allowsFeature(name: string): boolean };
        featurePolicy?: { allowsFeature(name: string): boolean };
    };
    const policy = doc.permissionsPolicy ?? doc.featurePolicy;
    return policy?.allowsFeature(`publickey-credentials-${kind}`) ?? false;
}

async function complete(request: PageRequest, credentialId?: string): Promise<void> {
    const { requestId, kind } = request;
    const ancestorCrossOrigin = !sameOriginWithAncestors();
    const result = await sendToBackground<SerializedAttestationResponse | SerializedAssertionResponse>(
        kind === 'create' ? 'WEBAUTHN_CREATE' : 'WEBAUTHN_GET',
        { options: request.options as SerializedCreationOptions & SerializedRequestOptions, credentialId, crossOrigin: ancestorCrossOrigin },
    );
    if (!inFlight.delete(requestId)) return;
    if (!result.success || !result.data) {
        fail(requestId, result.errorName ?? 'NotAllowedError', result.error ?? 'VaultWares could not complete the ceremony');
        return;
    }
    reply({ source: CONTENT_SOURCE, requestId, status: 'ok', result: result.data });
}

/**
 * The vault goes first and the browser second: whatever the vault has no part
 * in (nothing saved for the site, passkeys turned off, a key type it does not
 * make, a request the browser would refuse) is handed over without a word, so
 * the user never dismisses our prompt to reach Windows Hello or a security key.
 */
async function handleCeremony(request: PageRequest): Promise<void> {
    const { requestId, kind, conditional } = request;
    if (kind === 'abort') {
        const undo = inFlight.get(requestId);
        inFlight.delete(requestId);
        undo?.();
        return;
    }
    const { options } = request;
    if (!options || !frameMayAsk(kind)) {
        stepAside(requestId);
        return;
    }

    const timeoutMs = clampTimeout(options.timeout);
    inFlight.set(requestId, () => {});
    // The background signs for the origin the browser reports for this frame,
    // never one named by the page.
    const prepare = async (): Promise<PrepareResult | null> =>
        (await sendToBackground<PrepareResult>('WEBAUTHN_PREPARE', { kind, options, conditional })).data ?? null;
    const giveUp = () => { if (inFlight.delete(requestId)) stepAside(requestId); };

    const prepared = await prepare();
    if (!inFlight.has(requestId)) return;
    if (!prepared?.enabled || (kind === 'get' && !prepared.hasPasskey)) { giveUp(); return; }

    if (kind === 'get' && conditional) {
        const offer: ConditionalRequest = {
            accounts: prepared.accounts,
            locked: prepared.locked,
            refresh: async () => {
                const fresh = await prepare();
                if (!fresh || fresh.locked) return;
                offer.locked = false;
                offer.accounts = fresh.accounts;
                if (!fresh.hasPasskey) { withdrawConditional(offer); giveUp(); }
            },
            choose: credentialId => { withdrawConditional(offer); void complete(request, credentialId).catch(giveUp); },
        };
        inFlight.set(requestId, () => withdrawConditional(offer));
        offerConditional(offer);
        return;
    }
    // A site adding a passkey on its own after a password sign-in is no reason
    // to ask for the PIN.
    if (conditional && prepared.locked) { giveUp(); return; }

    inFlight.set(requestId, dismissConsent);
    const decision = await requestConsent({
        kind,
        summary: prepared.summary,
        accounts: prepared.accounts,
        locked: prepared.locked,
        timeoutMs,
        onUnlockRequested: () => void sendToBackground('OPEN_VAULT_UNLOCK', {}),
        waitForUnlock: async () => ((await waitForUnlock(Date.now() + timeoutMs)) ? prepare() : null),
    });
    if (!inFlight.has(requestId)) return;

    if (decision.action === 'cancel') {
        inFlight.delete(requestId);
        fail(requestId, 'NotAllowedError', 'The passkey request was cancelled.');
    } else if (decision.action === 'fallback') {
        giveUp();
    } else {
        await complete(request, decision.credentialId);
    }
}

window.addEventListener('message', (event: MessageEvent) => {
    if (event.source !== window) return;
    const data = event.data as PageRequest | undefined;
    if (!data || data.source !== PAGE_SOURCE) return;
    if (typeof data.requestId !== 'string') return;

    // After an update this script outlives its extension and can only throw; the
    // browser can still serve the page.
    void handleCeremony(data).catch(() => {
        if (!inFlight.delete(data.requestId)) return;
        dismissConsent();
        stepAside(data.requestId);
    });
});
