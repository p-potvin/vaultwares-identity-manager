/**
 * The VaultWares button at the end of a sign-in field.
 *
 * One button, moved to whichever field is in use, rather than one per field:
 * a page full of forms would otherwise carry dozens of tracked overlays.
 */
import { TOKENS, el, mark, openSurface } from './tokens';
import { t } from '../i18n/strings';

const HOST_ID = 'vw-field-icon';
const SIZE = 24;

let shown: { field: HTMLInputElement; dispose: () => void } | null = null;

export function hideFieldIcon(field?: HTMLInputElement): void {
    if (field && shown?.field !== field) return;
    shown?.dispose();
    shown = null;
}

export function showFieldIcon(field: HTMLInputElement, onOpen: () => void): void {
    if (shown?.field === field) return;
    hideFieldIcon();

    const { host, root } = openSurface(HOST_ID, `
        button { position: fixed; width: ${SIZE}px; height: ${SIZE}px; border-radius: 7px; pointer-events: auto; display: flex; align-items: center; justify-content: center; }
        button:hover { background: ${TOKENS.raised}; }
    `);
    const button = el('button');
    button.type = 'button';
    button.tabIndex = -1;
    button.title = t('fieldButton');
    button.setAttribute('aria-label', t('fieldButton'));
    button.appendChild(mark(18));
    root.appendChild(button);

    const place = () => {
        const box = field.getBoundingClientRect();
        // Too small for a button, or gone: a one-digit box has no room for it.
        const fits = field.isConnected && box.width >= 90 && box.height >= SIZE;
        button.style.display = fits ? 'flex' : 'none';
        // A field with its own button at the end keeps it: sit to its left.
        const middle = box.top + box.height / 2;
        const inset = Math.min(8, (box.height - SIZE) / 2);
        let left = box.right - SIZE - inset;
        const under = fits ? document.elementsFromPoint(box.right - inset - SIZE / 2, middle).find(other => other !== host && !other.contains(field)) : undefined;
        if (under && under !== field && under.getBoundingClientRect().width < 60) left = under.getBoundingClientRect().left - SIZE - 2;
        button.style.left = `${left}px`;
        button.style.top = `${middle - SIZE / 2}px`;
    };
    // Keep the field focused, so what is chosen goes where the person was typing.
    button.addEventListener('mousedown', event => event.preventDefault());
    button.addEventListener('click', event => { if (event.isTrusted) onOpen(); });

    document.documentElement.appendChild(host);
    place();
    const drift = setInterval(place, 300);
    window.addEventListener('scroll', place, true);
    window.addEventListener('resize', place);
    shown = {
        field,
        dispose: () => {
            clearInterval(drift);
            window.removeEventListener('scroll', place, true);
            window.removeEventListener('resize', place);
            host.remove();
        },
    };
}
