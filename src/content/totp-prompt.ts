/**
 * The 2FA code for the page being signed in to, ready to fill or copy, and the
 * short notice that a code was put on the clipboard.
 */

import { CARD_STYLE, TOKENS, el, mark, onPress, openSurface } from './tokens';
import { generateTotpCode, getTotpRemainingSeconds, type TotpParams } from '../utils/totp';
import { t } from '../i18n/strings';

const HOST_ID = 'vw-totp-prompt';
const NOTICE_ID = 'vw-notice';

export interface TotpPromptOptions {
    accountLabel: string;
    totp: TotpParams;
    onFill: (code: string) => void;
    onDismiss?: () => void;
}

let timer: ReturnType<typeof setInterval> | undefined;

const CSS = `
    ${CARD_STYLE}
    .title small { display: block; font-size: 12px; font-weight: 400; color: ${TOKENS.dim}; }
    .code {
        display: flex; align-items: center; justify-content: center; gap: 12px; width: 100%;
        padding: 12px; border-radius: ${TOKENS.radiusMd}; background: ${TOKENS.surface}; border: 1px solid ${TOKENS.line};
        font-family: ${TOKENS.fontMono}; font-size: 26px; letter-spacing: 2px; color: ${TOKENS.ink};
    }
    .code:hover { background: ${TOKENS.raised}; }
    .bar { height: 3px; margin: 10px 4px 14px; border-radius: 2px; background: ${TOKENS.raised}; overflow: hidden; }
    .bar i { display: block; height: 100%; background: ${TOKENS.online}; transition: width 1s linear; }
    .bar i.soon { background: ${TOKENS.alert}; }
    .actions { display: flex; gap: 8px; }
    .actions > * { flex: 1; }
`;

export const spaced = (code: string): string => (code.length === 6 ? `${code.slice(0, 3)} ${code.slice(3)}` : code);

export function dismissTotpPrompt(): void {
    clearInterval(timer);
    document.getElementById(HOST_ID)?.remove();
}

export function isTotpPromptOpen(): boolean {
    return !!document.getElementById(HOST_ID);
}

export function showTotpPrompt({ accountLabel, totp, onFill, onDismiss }: TotpPromptOptions): void {
    dismissTotpPrompt();
    const { host, root } = openSurface(HOST_ID, CSS);

    const card = el('div', 'card');
    card.setAttribute('role', 'dialog');
    card.setAttribute('aria-label', t('fieldTotpCode'));

    const title = el('div', 'title', t('fieldTotpCode'));
    title.appendChild(el('small', '', accountLabel));
    const close = el('button', 'close', '×');
    close.setAttribute('aria-label', t('savePromptDismiss'));
    const head = el('div', 'head');
    head.append(mark(24), title, close);

    const code = el('button', 'code');
    code.title = t('codeCopy');
    const bar = el('div', 'bar');
    const left = el('i');
    bar.appendChild(left);

    const fill = el('button', 'primary', t('codeFill'));
    const copy = el('button', 'secondary', t('codeCopy'));
    const actions = el('div', 'actions');
    actions.append(copy, fill);
    card.append(head, code, bar, actions);
    root.appendChild(card);

    // Worked out at the moment of use, so a code about to expire is never the one filled.
    const current = () => generateTotpCode(totp.secret, totp);
    const draw = () => {
        const seconds = getTotpRemainingSeconds(totp.period);
        code.textContent = spaced(current());
        left.style.width = `${(seconds / totp.period) * 100}%`;
        left.className = seconds <= 5 ? 'soon' : '';
    };
    draw();
    document.documentElement.appendChild(host);
    timer = setInterval(draw, 1000);

    onPress(close, () => { dismissTotpPrompt(); onDismiss?.(); });
    onPress(fill, () => { const value = current(); dismissTotpPrompt(); onFill(value); });
    const copyCode = () => void copyWithNotice(current(), t('codeCopied'));
    onPress(copy, copyCode);
    onPress(code, copyCode);
}

/** Copies, then says so in the corner. Silent when the page does not allow copying. */
export async function copyWithNotice(value: string, message: string): Promise<void> {
    try {
        // Absent on pages served without https.
        await navigator.clipboard.writeText(value);
    } catch {
        return;
    }
    const { host, root } = openSurface(NOTICE_ID, `
        .notice {
            position: fixed; right: 16px; bottom: 16px; display: flex; align-items: center; gap: 8px;
            padding: 10px 16px; border-radius: 999px; font-size: 13px;
            background: ${TOKENS.panel}; color: ${TOKENS.ink}; border: 1px solid ${TOKENS.line}; box-shadow: ${TOKENS.shadow};
        }`);
    const notice = el('div', 'notice');
    notice.setAttribute('role', 'status');
    notice.append(mark(18), el('span', '', message));
    root.appendChild(notice);
    document.documentElement.appendChild(host);
    setTimeout(() => host.remove(), 2500);
}
