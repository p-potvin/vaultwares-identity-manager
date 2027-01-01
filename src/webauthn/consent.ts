/**
 * The user-presence prompt for a passkey ceremony.
 *
 * Every WebAuthn ceremony needs a deliberate human act — that is what the User
 * Present flag asserts. This renders that prompt in a closed shadow root so the
 * page cannot read it, restyle it, or synthesise a click on it.
 *
 * It never asks for the PIN. A page-hosted PIN field would be both phishable
 * and readable by a compromised page, so a locked vault sends the user to the
 * extension's own UI and this prompt waits for the unlock.
 */

import { TOKENS, HOST_RESET, baseStyle, mark, mountSurface } from '../content/tokens';
import { t } from '../i18n/strings';
import type { CeremonySummary } from './types';

export type ConsentDecision =
    | { action: 'approve'; credentialId?: string }
    | { action: 'fallback' }
    | { action: 'cancel' };

export interface ConsentAccount {
    credentialId: string;
    userName: string;
    userDisplayName: string;
}

export interface ConsentRequest {
    kind: 'create' | 'get';
    summary: CeremonySummary;
    accounts: ConsentAccount[];
    locked: boolean;
    /** Ceremony deadline in ms; the prompt self-cancels when it passes. */
    timeoutMs: number;
    onUnlockRequested: () => void;
    /** Resolves with what the vault holds once it is unlocked, or null if it was not. */
    waitForUnlock: () => Promise<{ summary: CeremonySummary; accounts: ConsentAccount[] } | null>;
}

const HOST_ID = 'vw-passkey-consent';
let activeConsent: (() => void) | null = null;

function styleSheet(): string {
    return `
        ${baseStyle()}
        /*
         * Anchored top-right rather than centred. A centred modal covers the
         * part of the page the user is trying to read — often the very sign-in
         * form the ceremony belongs to. The backdrop stays (it is what makes
         * the prompt modal and blocks click-jacking) but is kept light.
         */
        .backdrop {
            position: fixed;
            inset: 0;
            background: rgba(6, 4, 12, 0.38);
            display: flex;
            align-items: flex-start;
            justify-content: flex-end;
            padding: 16px;
        }
        .card {
            width: 100%;
            max-width: 380px;
            background: ${TOKENS.panel};
            border: 1px solid ${TOKENS.line};
            border-radius: ${TOKENS.radiusLg};
            box-shadow: ${TOKENS.shadow};
            padding: 20px;
            color: ${TOKENS.ink};
        }
        /* Narrow viewports have no room at the side; centre horizontally. */
        @media (max-width: 520px) {
            .backdrop { justify-content: center; }
        }
        .brand {
            display: flex;
            align-items: center;
            gap: 8px;
            font-size: 11px;
            font-weight: 600;
            color: ${TOKENS.accent};
            margin-bottom: 12px;
        }
        h1 { font-size: 17px; font-weight: 600; line-height: 1.3; margin-bottom: 6px; }
        p.body {
            font-size: 13px;
            line-height: 1.5;
            color: ${TOKENS.dim};
            margin-bottom: 14px;
        }
        .rp {
            display: block;
            font-family: ${TOKENS.fontMono};
            font-size: 12px;
            color: ${TOKENS.violet};
            background: ${TOKENS.surface};
            border: 1px solid ${TOKENS.line};
            border-radius: ${TOKENS.radiusSm};
            padding: 8px 10px;
            margin-bottom: 14px;
            overflow-wrap: anywhere;
        }
        .accounts { display: flex; flex-direction: column; gap: 6px; margin-bottom: 14px; }
        .account-label {
            font-size: 12px;
            font-weight: 600;
            color: ${TOKENS.dim};
        }
        /*
         * On a sign-in the account row IS the action — picking the passkey and
         * confirming are the same decision — so it is styled as the primary
         * control rather than sitting above a separate confirm button.
         */
        .account {
            display: flex;
            align-items: center;
            gap: 12px;
            width: 100%;
            text-align: left;
            padding: 12px;
            border-radius: ${TOKENS.radiusMd};
            border: 1px solid ${TOKENS.accent};
            background: ${TOKENS.surface};
            transition: background 0.12s, border-color 0.12s;
        }
        .account:hover, .account[aria-selected="true"] {
            background: ${TOKENS.raised};
            border-color: ${TOKENS.accent};
        }
        .account .avatar {
            width: 34px; height: 34px; flex-shrink: 0;
            border-radius: 8px;
            background: ${TOKENS.raised};
            display: flex; align-items: center; justify-content: center;
            font-size: 14px; font-weight: 700; color: ${TOKENS.accent};
        }
        .account .who {
            min-width: 0;
            display: flex;
            flex-direction: column;
            /* Display name and username were colliding; give them room. */
            gap: 3px;
        }
        .account .name {
            font-size: 14px; font-weight: 600; line-height: 1.2;
            white-space: nowrap; overflow: hidden; text-overflow: ellipsis;
        }
        .account .sub {
            font-size: 12px; line-height: 1.2; color: ${TOKENS.dim};
            white-space: nowrap; overflow: hidden; text-overflow: ellipsis;
        }
        .account .go {
            margin-left: auto;
            flex-shrink: 0;
            color: ${TOKENS.accent};
            font-size: 16px;
        }
        /* Read-only account display shown during registration. */
        .account.static {
            border-color: ${TOKENS.line};
            cursor: default;
        }
        .account.static:hover {
            background: ${TOKENS.surface};
            border-color: ${TOKENS.line};
        }
        .empty {
            font-size: 12px;
            color: ${TOKENS.alert};
            padding: 10px;
            border: 1px solid ${TOKENS.line};
            border-radius: ${TOKENS.radiusSm};
            margin-bottom: 14px;
        }
        .actions { display: flex; flex-direction: column; gap: 8px; }
        .primary {
            width: 100%;
            padding: 11px 14px;
            border-radius: ${TOKENS.radiusMd};
            background: ${TOKENS.accentFill};
            color: ${TOKENS.onAccent};
            font-size: 14px;
            font-weight: 600;
        }
        .primary:disabled { opacity: 0.45; cursor: not-allowed; }
        .secondary {
            width: 100%;
            padding: 9px 14px;
            border-radius: ${TOKENS.radiusMd};
            border: 1px solid ${TOKENS.line};
            color: ${TOKENS.dim};
            font-size: 13px;
        }
        .secondary:hover { background: ${TOKENS.surface}; color: ${TOKENS.ink}; }
        .waiting {
            font-size: 12px;
            color: ${TOKENS.dim};
            text-align: center;
            padding-top: 4px;
        }
    `;
}

function initials(value: string): string {
    const trimmed = value.trim();
    return (trimmed[0] ?? 'V').toUpperCase();
}

/**
 * Shows the prompt and resolves with the user's decision. Resolves `cancel` on
 * Escape, on backdrop click, and when the ceremony timeout elapses.
 */
export function requestConsent(request: ConsentRequest): Promise<ConsentDecision> {
    activeConsent?.();

    const host = document.createElement('div');
    host.id = HOST_ID;
    host.setAttribute('style', HOST_RESET);
    const root = host.attachShadow({ mode: 'closed' });

    const style = document.createElement('style');
    style.textContent = styleSheet();
    root.appendChild(style);

    const backdrop = document.createElement('div');
    backdrop.className = 'backdrop';
    const card = document.createElement('div');
    card.className = 'card';
    card.setAttribute('role', 'dialog');
    card.setAttribute('aria-modal', 'true');
    backdrop.appendChild(card);
    root.appendChild(backdrop);

    return new Promise<ConsentDecision>(resolve => {
        let settled = false;
        let selectedCredentialId = request.accounts[0]?.credentialId;

        const cleanup = () => {
            clearTimeout(timeoutHandle);
            activeConsent = null;
            document.removeEventListener('keydown', onKeyDown, true);
            host.remove();
        };

        const settle = (decision: ConsentDecision) => {
            if (settled) return;
            settled = true;
            cleanup();
            resolve(decision);
        };

        const timeoutHandle = setTimeout(() => settle({ action: 'cancel' }), request.timeoutMs);

        const onKeyDown = (event: KeyboardEvent) => {
            if (event.key === 'Escape') {
                event.stopPropagation();
                settle({ action: 'cancel' });
            }
        };
        document.addEventListener('keydown', onKeyDown, true);

        backdrop.addEventListener('mousedown', event => {
            if (event.target === backdrop) settle({ action: 'cancel' });
        });

        const render = (locked: boolean, waiting: boolean) => {
            card.replaceChildren();

            const brand = document.createElement('div');
            brand.className = 'brand';
            brand.append(mark(20), document.createTextNode('VaultWares'));
            card.appendChild(brand);

            const title = document.createElement('h1');
            const body = document.createElement('p');
            body.className = 'body';

            if (locked) {
                title.textContent = t('passkeyLockedTitle');
                body.textContent = t('passkeyLockedBody');
            } else {
                title.textContent = request.kind === 'create'
                    ? t('passkeyCreateTitle')
                    : t('passkeyGetTitle');
                body.textContent = request.kind === 'create'
                    ? t('passkeyCreateBody', { rp: request.summary.rpName })
                    : t('passkeyGetBody', { rp: request.summary.rpName });
            }
            card.append(title, body);

            const rp = document.createElement('code');
            rp.className = 'rp';
            rp.textContent = request.summary.rpId;
            card.appendChild(rp);

            if (locked) {
                const unlockBtn = document.createElement('button');
                unlockBtn.className = 'primary';
                unlockBtn.textContent = t('passkeyOpenVault');
                unlockBtn.disabled = waiting;
                unlockBtn.addEventListener('click', () => {
                    request.onUnlockRequested();
                    render(true, true);
                    void request.waitForUnlock().then(vault => {
                        if (settled) return;
                        if (!vault) { settle({ action: 'cancel' }); return; }
                        request.summary = vault.summary;
                        request.accounts = vault.accounts;
                        selectedCredentialId = vault.accounts[0]?.credentialId;
                        // Locked, only the site was known. Nothing usable: the
                        // browser's turn.
                        if (request.kind === 'get' && vault.accounts.length === 0) settle({ action: 'fallback' });
                        else render(false, false);
                    });
                });

                const cancelBtn = document.createElement('button');
                cancelBtn.className = 'secondary';
                cancelBtn.textContent = t('passkeyCancel');
                cancelBtn.addEventListener('click', () => settle({ action: 'cancel' }));

                const browserBtn = document.createElement('button');
                browserBtn.className = 'secondary';
                browserBtn.textContent = t('passkeyUseBrowser');
                browserBtn.addEventListener('click', () => settle({ action: 'fallback' }));

                const actions = document.createElement('div');
                actions.className = 'actions';
                actions.append(unlockBtn, browserBtn, cancelBtn);
                card.appendChild(actions);

                if (waiting) {
                    const waitingNote = document.createElement('div');
                    waitingNote.className = 'waiting';
                    waitingNote.textContent = t('passkeyWaitingUnlock');
                    card.appendChild(waitingNote);
                }
                unlockBtn.focus();
                return;
            }

            const hasAccounts = request.accounts.length > 0;

            if (request.kind === 'get') {
                if (!hasAccounts) {
                    const empty = document.createElement('div');
                    empty.className = 'empty';
                    empty.textContent = t('passkeyNoneForSite');
                    card.appendChild(empty);
                } else {
                    const wrap = document.createElement('div');
                    wrap.className = 'accounts';
                    const label = document.createElement('div');
                    label.className = 'account-label';
                    label.textContent = request.accounts.length > 1
                        ? t('passkeyChooseAccount')
                        : t('passkeyAccountLabel');
                    wrap.appendChild(label);

                    for (const account of request.accounts) {
                        const button = document.createElement('button');
                        button.className = 'account';
                        button.setAttribute(
                            'aria-selected',
                            String(account.credentialId === selectedCredentialId),
                        );

                        const avatar = document.createElement('span');
                        avatar.className = 'avatar';
                        avatar.textContent = initials(account.userDisplayName || account.userName);

                        const who = document.createElement('span');
                        who.className = 'who';
                        const name = document.createElement('span');
                        name.className = 'name';
                        name.textContent = account.userDisplayName || account.userName;
                        who.appendChild(name);

                        // Only show the username separately when it says
                        // something the display name does not.
                        if (account.userName && account.userName !== account.userDisplayName) {
                            const sub = document.createElement('span');
                            sub.className = 'sub';
                            sub.textContent = account.userName;
                            who.appendChild(sub);
                        }

                        const go = document.createElement('span');
                        go.className = 'go';
                        go.textContent = '→';

                        button.append(avatar, who, go);
                        button.addEventListener('click', event => {
                            if (!event.isTrusted || performance.now() < armedAt) return;
                            selectedCredentialId = account.credentialId;
                            settle({ action: 'approve', credentialId: account.credentialId });
                        });
                        wrap.appendChild(button);
                    }
                    card.appendChild(wrap);
                }
            } else if (request.summary.userName) {
                // Registration: this is the account the site says the passkey is
                // for. It is information, not a choice, so it does not get the
                // clickable treatment.
                const wrap = document.createElement('div');
                wrap.className = 'accounts';
                const label = document.createElement('div');
                label.className = 'account-label';
                label.textContent = t('passkeyAccountLabel');

                const value = document.createElement('div');
                value.className = 'account static';
                const avatar = document.createElement('span');
                avatar.className = 'avatar';
                avatar.textContent = initials(request.summary.userDisplayName || request.summary.userName);

                const who = document.createElement('span');
                who.className = 'who';
                const name = document.createElement('span');
                name.className = 'name';
                name.textContent = request.summary.userDisplayName || request.summary.userName;
                who.appendChild(name);

                if (request.summary.userName !== request.summary.userDisplayName) {
                    const sub = document.createElement('span');
                    sub.className = 'sub';
                    sub.textContent = request.summary.userName;
                    who.appendChild(sub);
                }

                value.append(avatar, who);
                wrap.append(label, value);
                card.appendChild(wrap);
            }

            const actions = document.createElement('div');
            actions.className = 'actions';

            // On a sign-in with accounts listed, the rows already are the
            // confirm step. A separate "Sign in" button would just repeat the
            // choice the user has already been asked to make.
            const needsConfirmButton = request.kind === 'create' || !hasAccounts;
            let approve: HTMLButtonElement | null = null;

            if (needsConfirmButton) {
                approve = document.createElement('button');
                approve.className = 'primary';
                approve.textContent = request.kind === 'create'
                    ? t('passkeyApproveCreate')
                    : t('passkeyApproveGet');
                approve.disabled = request.kind === 'get' && !hasAccounts;
                approve.addEventListener('click', event => {
                    if (!event.isTrusted || performance.now() < armedAt) return;
                    settle({ action: 'approve', credentialId: selectedCredentialId });
                });
                actions.appendChild(approve);
            }

            const fallback = document.createElement('button');
            fallback.className = 'secondary';
            fallback.textContent = t('passkeyUseBrowser');
            fallback.addEventListener('click', () => settle({ action: 'fallback' }));

            const cancel = document.createElement('button');
            cancel.className = 'secondary';
            cancel.textContent = t('passkeyCancel');
            cancel.addEventListener('click', () => settle({ action: 'cancel' }));

            actions.append(fallback, cancel);
            card.appendChild(actions);

            armedAt = performance.now() + 400;
            const firstAccount = card.querySelector<HTMLElement>('.account');
            (approve && !approve.disabled ? approve : firstAccount ?? fallback).focus();
        };

        let armedAt = performance.now() + 400;
        activeConsent = () => settle({ action: 'cancel' });
        // On the page before it is drawn: a button that is not cannot take the focus.
        mountSurface(host);
        render(request.locked, false);
    });
}

/** Takes the prompt down when the page gives up waiting. */
export function dismissConsent(): void {
    activeConsent?.();
}
