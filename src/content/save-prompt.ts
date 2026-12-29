/**
 * "Save this login?" prompt, shown after a credential is submitted.
 *
 * Without this, a password generated in the popup and typed into a sign-up form
 * is lost the moment the page navigates — the single most common way to get
 * locked out of an account a password manager just created for you.
 */

import { CARD_STYLE, TOKENS, el, mark, onPress, openSurface } from './tokens';
import { t } from '../i18n/strings';

const HOST_ID = 'vw-save-prompt';

export interface SavePromptOptions {
    mode: 'save' | 'update';
    label: string;
    username: string;
    onConfirm: (edited: { label: string; username: string }) => void;
    onDismiss: () => void;
    onNever: () => void;
}

const CSS = `
    ${CARD_STYLE}
    .field { display: block; padding: 8px 14px; border: 1px solid ${TOKENS.line}; background: ${TOKENS.surface}; }
    .field + .field { border-top: none; }
    .field:first-of-type { border-radius: ${TOKENS.radiusMd} ${TOKENS.radiusMd} 0 0; }
    .field:last-of-type { border-radius: 0 0 ${TOKENS.radiusMd} ${TOKENS.radiusMd}; }
    .field:only-of-type { border-radius: ${TOKENS.radiusMd}; }
    .field:focus-within { background: ${TOKENS.raised}; }
    .field span { display: block; font-size: 12px; line-height: 16px; color: ${TOKENS.dim}; }
    .field input { width: 100%; border: none; outline: none; background: none; color: ${TOKENS.ink}; font-size: 14px; line-height: 20px; }
    .actions { display: flex; gap: 8px; margin-top: 14px; }
    .actions > * { flex: 1; }
    .never { display: block; margin: 12px auto 0; font-size: 12px; color: ${TOKENS.dim}; }
    .never:hover { color: ${TOKENS.ink}; text-decoration: underline; }
`;

export function dismissSavePrompt(): void {
    document.getElementById(HOST_ID)?.remove();
}

export function showSavePrompt(options: SavePromptOptions): void {
    const { host, root } = openSurface(HOST_ID, CSS);
    const update = options.mode === 'update';
    const heading = update ? t('savePromptUpdateTitle') : t('savePromptTitle');

    const card = el('form', 'card');
    card.setAttribute('role', 'dialog');
    card.setAttribute('aria-label', heading);

    const close = el('button', 'close', '×');
    close.type = 'button';
    close.setAttribute('aria-label', t('savePromptDismiss'));
    const head = el('div', 'head');
    head.append(mark(24), el('div', 'title', heading), close);

    const field = (label: string, value: string): [HTMLElement, HTMLInputElement] => {
        const box = el('label', 'field');
        const input = el('input');
        input.value = value;
        input.spellcheck = false;
        input.autocomplete = 'off';
        box.append(el('span', '', label), input);
        return [box, input];
    };
    const [labelBox, label] = field(t('fieldTitle'), options.label);
    const [userBox, username] = field(t('fieldUsername'), options.username);
    // An update changes the password of an item that already has its name.
    if (update) { username.readOnly = true; label.readOnly = true; }

    const save = el('button', 'primary', update ? t('savePromptUpdate') : t('savePromptSave'));
    save.type = 'button';
    const later = el('button', 'secondary', t('savePromptDismiss'));
    later.type = 'button';
    const actions = el('div', 'actions');
    actions.append(later, save);
    const never = el('button', 'never', t('saveNever'));
    never.type = 'button';

    const finish = (then: () => void) => () => { clearTimeout(timer); dismissSavePrompt(); then(); };
    const confirm = finish(() => options.onConfirm({ label: label.value.trim(), username: username.value.trim() }));
    onPress(save, confirm);
    onPress(later, finish(options.onDismiss));
    onPress(close, finish(options.onDismiss));
    onPress(never, finish(options.onNever));
    card.addEventListener('submit', event => event.preventDefault());
    card.addEventListener('keydown', event => {
        // Typing here must not trigger the page's own shortcuts.
        event.stopPropagation();
        if (!event.isTrusted) return;
        if (event.key === 'Enter' && event.target instanceof HTMLInputElement) { event.preventDefault(); confirm(); }
        if (event.key === 'Escape') finish(options.onDismiss)();
    });

    card.append(head, labelBox, userBox, actions);
    if (!update) card.appendChild(never);
    root.appendChild(card);
    document.documentElement.appendChild(host);

    // Gone after a while if ignored, but not while someone is editing it.
    let timer: ReturnType<typeof setTimeout>;
    const wait = () => {
        clearTimeout(timer);
        timer = setTimeout(() => { if (host.isConnected) finish(options.onDismiss)(); }, 45_000);
    };
    card.addEventListener('input', wait);
    wait();
}
