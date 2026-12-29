/**
 * The inline suggestion menu.
 *
 * Rendered into a closed shadow root: the previous version appended a plain
 * div, which inherited the page's CSS (any `div { font-size: 0 }` broke it) and
 * left vault labels readable by page scripts. A shadow root fixes both.
 */

import { TOKENS, el, openSurface } from './tokens';
import { t } from '../i18n/strings';

export interface MenuEntry {
    id: string;
    label: string;
    sublabel: string;
    /** What else the entry brings, in words: "Passkey", "2FA code". */
    badge?: string;
    group?: string;
    /** Drawn in the mono face, for a generated password. */
    secret?: boolean;
    onChoose: () => void;
}

export interface MenuOptions {
    entries: MenuEntry[];
    emptyMessage?: string;
    footerLabel?: string;
    onFooter?: () => void;
    anchor: HTMLElement;
    /**
     * Narrow the entries to those matching what is typed into the anchor. Off
     * for password fields: the value typed there is not a search.
     */
    filterOnInput?: boolean;
}

/** Case- and accent-insensitive "contains", so `jose` finds `José`. */
function fold(value: string | null | undefined): string {
    return (value ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
}

export function entryMatches(entry: Pick<MenuEntry, 'label' | 'sublabel'>, query: string): boolean {
    const q = fold(query.trim());
    return !q || fold(entry.label).includes(q) || fold(entry.sublabel).includes(q);
}

const HOST_ID = 'vw-inline-menu';

const CSS = `
    .menu {
        position: fixed; pointer-events: auto; min-width: 260px; max-width: 380px; max-height: 300px;
        overflow: hidden auto; padding: 6px;
        background: ${TOKENS.panel}; color: ${TOKENS.ink};
        border: 1px solid ${TOKENS.line}; border-radius: ${TOKENS.radiusMd}; box-shadow: ${TOKENS.shadow};
    }
    .group { padding: 8px 10px 4px; font-size: 12px; color: ${TOKENS.dim}; }
    .entry { display: flex; align-items: center; gap: 12px; width: 100%; min-height: 48px; padding: 7px 10px; border-radius: ${TOKENS.radiusSm}; text-align: left; }
    .entry:hover, .entry[data-active="true"] { background: ${TOKENS.raised}; }
    .icon {
        width: 32px; height: 32px; flex-shrink: 0; border-radius: 10px; background: ${TOKENS.raised};
        display: flex; align-items: center; justify-content: center; font-size: 14px; font-weight: 600; color: ${TOKENS.violet};
    }
    .entry:hover .icon, .entry[data-active="true"] .icon { background: ${TOKENS.panel}; }
    .text { flex: 1; min-width: 0; }
    .label, .sublabel { display: block; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
    .label { font-size: 14px; line-height: 19px; }
    .sublabel { font-size: 12px; line-height: 17px; color: ${TOKENS.dim}; }
    .secret { font-family: ${TOKENS.fontMono}; }
    .badge { flex-shrink: 0; max-width: 96px; font-size: 12px; line-height: 15px; color: ${TOKENS.dim}; text-align: right; }
    .empty { padding: 12px; font-size: 13px; line-height: 1.45; text-align: center; color: ${TOKENS.dim}; }
    .footer { display: block; width: 100%; padding: 10px; margin-top: 4px; border-radius: ${TOKENS.radiusSm}; font-size: 13px; text-align: left; color: ${TOKENS.accent}; }
    .footer:hover, .footer[data-active="true"] { background: ${TOKENS.raised}; }
`;

let activeMenu: { anchor: HTMLElement; dispose: () => void } | null = null;

export function closeMenu(): void {
    activeMenu?.dispose();
    activeMenu = null;
}

export function isMenuOpen(): boolean {
    return activeMenu !== null;
}

/** Whether the field the menu belongs to is still on the page and visible. */
export function isAnchorAlive(): boolean {
    const anchor = activeMenu?.anchor;
    return !!anchor?.isConnected && anchor.getClientRects().length > 0;
}

/**
 * Under the field, or above it near the bottom of the window. Viewport
 * coordinates: a page that scrolls inside a container keeps `scrollY` at 0
 * while the field moves.
 */
function position(menu: HTMLElement, anchor: HTMLElement): void {
    const rect = anchor.getBoundingClientRect();
    const height = menu.offsetHeight || 200;
    const above = window.innerHeight - rect.bottom < height + 8 && rect.top > height + 8;
    menu.style.minWidth = `${Math.min(Math.max(rect.width, 260), 380)}px`;
    menu.style.top = `${above ? rect.top - height - 4 : rect.bottom + 4}px`;
    menu.style.left = `${Math.max(8, Math.min(rect.left, window.innerWidth - menu.offsetWidth - 8))}px`;
}

export function showMenu(options: MenuOptions): void {
    closeMenu();
    const { anchor } = options;
    const { host, root } = openSurface(HOST_ID, CSS);
    const menu = el('div', 'menu');
    menu.setAttribute('role', 'listbox');
    // The field keeps the focus, so typing and choosing never fight over it.
    menu.addEventListener('mousedown', event => event.preventDefault());
    root.appendChild(menu);
    const list = el('div');
    menu.appendChild(list);

    let rows: { element: HTMLElement; run: () => void }[] = [];
    const addRow = (element: HTMLElement, action: () => void): void => {
        const run = () => { closeMenu(); action(); };
        // Only real presses: a page can aim its own events at our host.
        element.addEventListener('click', event => { if (event.isTrusted) run(); });
        rows.push({ element, run });
    };

    const render = (query: string): number => {
        list.replaceChildren();
        rows = [];
        const visible = options.entries.filter(entry => entryMatches(entry, query));
        if (options.entries.length === 0 && options.emptyMessage) list.appendChild(el('div', 'empty', options.emptyMessage));
        let group: string | undefined;
        for (const entry of visible) {
            if (entry.group && entry.group !== group) list.appendChild(el('div', 'group', entry.group));
            group = entry.group;
            const row = el('button', 'entry');
            row.type = 'button';
            row.setAttribute('role', 'option');
            const text = el('span', 'text');
            text.append(el('span', 'label', entry.label), el('span', entry.secret ? 'sublabel secret' : 'sublabel', entry.sublabel));
            row.append(el('span', 'icon', entry.secret ? '✱' : (entry.label.trim()[0] ?? 'V').toUpperCase()), text);
            if (entry.badge) row.appendChild(el('span', 'badge', entry.badge));
            addRow(row, entry.onChoose);
            list.appendChild(row);
        }
        if (options.footerLabel && options.onFooter) {
            const footer = el('button', 'footer', options.footerLabel);
            footer.type = 'button';
            addRow(footer, options.onFooter);
            list.appendChild(footer);
        }
        return visible.length;
    };
    // Opens with the whole list: a value the browser prefilled is not a search.
    render('');
    document.documentElement.appendChild(host);

    /*
     * The menu is re-placed when its own box settles (a fallback font swaps
     * out) and when the field moves without any event to say so (a banner or a
     * validation message appears above it).
     */
    const place = () => position(menu, anchor);
    place();
    const resize = new ResizeObserver(place);
    resize.observe(menu);
    const drift = setInterval(place, 250);

    let active = -1;
    const setActive = (index: number) => {
        rows[active]?.element.removeAttribute('data-active');
        active = index;
        rows[active]?.element.setAttribute('data-active', 'true');
        rows[active]?.element.scrollIntoView({ block: 'nearest' });
    };

    const onKeyDown = (event: KeyboardEvent) => {
        if (!event.isTrusted) return;
        if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
            event.preventDefault();
            event.stopPropagation();
            const step = event.key === 'ArrowDown' ? 1 : -1;
            setActive(active < 0 ? (step > 0 ? 0 : rows.length - 1) : (active + step + rows.length) % rows.length);
        } else if (event.key === 'Enter') {
            // Only a highlighted row takes Enter; otherwise it submits the form.
            if (active >= 0) { event.preventDefault(); event.stopPropagation(); rows[active].run(); } else closeMenu();
        } else if (event.key === 'Escape') {
            event.preventDefault();
            event.stopPropagation();
            closeMenu();
        } else if (event.key === 'Tab') {
            closeMenu();
        }
    };

    // Typing means the person is not picking from the list. The menu stays only
    // while it narrows to something not typed out already; otherwise it would
    // sit on top of the next field and the button that signs in.
    const onInput = () => {
        const value = (anchor as HTMLInputElement).value ?? '';
        const typedOut = options.entries.some(entry => fold(entry.sublabel) === fold(value.trim()) || fold(entry.label) === fold(value.trim()));
        if (!options.filterOnInput || typedOut || render(value) === 0) { closeMenu(); return; }
        active = -1;
        place();
    };

    const onPointerDown = (event: Event) => {
        if (event.target !== host && event.target !== anchor) closeMenu();
    };
    // A framework re-render can drop the focus for a moment, so look again.
    const onBlur = () => { setTimeout(() => { if (activeMenu?.anchor === anchor && (anchor.getRootNode() as Document | ShadowRoot).activeElement !== anchor) closeMenu(); }, 200); };

    anchor.addEventListener('keydown', onKeyDown, true);
    anchor.addEventListener('input', onInput);
    anchor.addEventListener('blur', onBlur);
    document.addEventListener('pointerdown', onPointerDown, true);
    window.addEventListener('scroll', place, true);
    window.addEventListener('resize', place);

    activeMenu = {
        anchor,
        dispose: () => {
            anchor.removeEventListener('keydown', onKeyDown, true);
            anchor.removeEventListener('input', onInput);
            anchor.removeEventListener('blur', onBlur);
            document.removeEventListener('pointerdown', onPointerDown, true);
            window.removeEventListener('scroll', place, true);
            window.removeEventListener('resize', place);
            resize.disconnect();
            clearInterval(drift);
            host.remove();
        },
    };
}
