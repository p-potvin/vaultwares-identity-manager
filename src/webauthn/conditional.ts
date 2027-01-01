/**
 * The sign-in a page is holding open for a passkey picked in the field
 * (`mediation: 'conditional'`).
 *
 * Two of our scripts share it: the bridge, which has the request, and the page
 * agent, which draws the menu. They are separate bundles in one isolated world,
 * so it sits on that world's global, which the page cannot see.
 */

import type { ConsentAccount } from './consent';

export interface ConditionalRequest {
    accounts: ConsentAccount[];
    locked: boolean;
    /** Asks again after an unlock; the accounts were unreadable before it. */
    refresh: () => Promise<void>;
    choose: (credentialId: string) => void;
}

interface Slot {
    request: ConditionalRequest | null;
    onOffer?: () => void;
}

const world = globalThis as typeof globalThis & { vwConditionalPasskey?: Slot };
const slot: Slot = (world.vwConditionalPasskey ??= { request: null });

export const conditionalRequest = (): ConditionalRequest | null => slot.request;

export function offerConditional(request: ConditionalRequest): void {
    slot.request = request;
    slot.onOffer?.();
}

export function withdrawConditional(request: ConditionalRequest): void {
    if (slot.request === request) slot.request = null;
}

/** For a page whose field already has the focus when its request arrives. */
export function onConditionalOffer(listener: () => void): void {
    slot.onOffer = listener;
}
