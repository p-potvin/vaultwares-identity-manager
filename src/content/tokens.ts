/**
 * VaultWares Redesign tokens for UI injected into third-party pages.
 *
 * In-page surfaces cannot import `src/theme/revisited.css` — the page owns the
 * cascade and there is no build step for it there. This module mirrors the
 * `--vw-*` values from that file, dark and light, so injected UI refers to the
 * same names. Keep the values here in step with it.
 */

const DARK = {
    surface: '#13101c', panel: '#1b1629', raised: '#2A2340', line: 'rgba(237, 230, 255, 0.12)',
    ink: '#EDE6FF', dim: 'rgba(237, 230, 255, 0.70)',
    accent: '#D6A441', 'accent-fill': '#D6A441', 'on-accent': '#0b0813', violet: '#B07CFF',
    online: '#6BE675', warning: '#F0B94B', alert: '#FF6B7A', shadow: '0 12px 36px rgba(0, 0, 0, 0.5)',
};

const LIGHT: typeof DARK = {
    surface: '#FCFAF5', panel: '#FFFFFF', raised: '#ECE5D8', line: 'rgba(22, 19, 32, 0.14)',
    ink: '#161320', dim: 'rgba(22, 19, 32, 0.68)',
    accent: '#8A6414', 'accent-fill': '#D6A441', 'on-accent': '#161320', violet: '#7A4FD1',
    online: '#2E8A38', warning: '#9A6A0C', alert: '#C2303F', shadow: '0 12px 36px rgba(22, 19, 32, 0.22)',
};

const token = (name: keyof typeof DARK) => `var(--vw-${name})`;

export const TOKENS = {
    surface: token('surface'),
    panel: token('panel'),
    raised: token('raised'),
    line: token('line'),
    ink: token('ink'),
    dim: token('dim'),
    accent: token('accent'),
    accentFill: token('accent-fill'),
    onAccent: token('on-accent'),
    violet: token('violet'),
    online: token('online'),
    warning: token('warning'),
    alert: token('alert'),
    shadow: token('shadow'),
    fontSans: "'Inter', 'Segoe UI', ui-sans-serif, system-ui, sans-serif",
    fontMono: "'JetBrains Mono', ui-monospace, SFMono-Regular, monospace",
    radiusSm: '10px',
    radiusMd: '14px',
    radiusLg: '20px',
    /** Max signed 32-bit z-index, so page overlays cannot cover our UI. */
    zIndex: '2147483647',
} as const;

let theme: 'system' | 'light' | 'dark' = 'system';

/** The appearance chosen in Settings; "system" follows the browser. */
export function setPageTheme(next: 'system' | 'light' | 'dark' | undefined): void {
    theme = next ?? 'system';
}

/**
 * Injected UI lives in a closed shadow root. The host element still inherits
 * from the page, so it is reset explicitly — a page setting `* { all: unset }`
 * or a transform on a parent would otherwise move or flatten our surface.
 */
export const HOST_RESET = `
    all: initial;
    position: fixed;
    z-index: ${TOKENS.zIndex};
    inset: auto;
`;

export function baseStyle(): string {
    const light = theme === 'light' || (theme === 'system' && window.matchMedia('(prefers-color-scheme: light)').matches);
    const values = Object.entries(light ? LIGHT : DARK).map(([name, value]) => `--vw-${name}: ${value};`).join(' ');
    return `
    :host { all: initial; ${values} color-scheme: ${light ? 'light' : 'dark'}; }
    * { box-sizing: border-box; margin: 0; padding: 0; font-family: ${TOKENS.fontSans}; }
    button { cursor: pointer; border: none; background: none; font: inherit; color: inherit; }
    button:focus-visible { outline: 2px solid ${TOKENS.violet}; outline-offset: 2px; }
`;
}

/** The look shared by the prompts in the corner of the page. */
export const CARD_STYLE = `
    .close {
        width: 28px; height: 28px; border-radius: 50%; flex-shrink: 0;
        font-size: 18px; line-height: 28px; text-align: center; color: ${TOKENS.dim};
    }
    .close:hover { background: ${TOKENS.raised}; color: ${TOKENS.ink}; }
    .card {
        position: fixed; top: 16px; right: 16px; width: 340px; max-width: calc(100vw - 32px);
        background: ${TOKENS.panel}; color: ${TOKENS.ink};
        border: 1px solid ${TOKENS.line}; border-radius: ${TOKENS.radiusLg}; box-shadow: ${TOKENS.shadow};
        padding: 16px; pointer-events: auto;
        animation: vw-in 0.2s cubic-bezier(0.16, 1, 0.3, 1);
    }
    .head { display: flex; align-items: center; gap: 10px; margin-bottom: 14px; }
    .head .title { flex: 1; min-width: 0; font-size: 15px; font-weight: 600; line-height: 1.35; overflow-wrap: anywhere; }
    .primary, .secondary { min-height: 38px; padding: 8px 16px; border-radius: 999px; font-size: 13px; }
    .primary { background: ${TOKENS.accentFill}; color: ${TOKENS.onAccent}; font-weight: 600; }
    .secondary { background: ${TOKENS.raised}; color: ${TOKENS.ink}; }
    .primary:hover, .secondary:hover { filter: brightness(1.06); }
    @keyframes vw-in { from { opacity: 0; transform: translateX(24px); } }
    @media (prefers-reduced-motion: reduce) { .card { animation: none; } }
`;

/** The VaultWares mark, drawn so no file has to be readable by web pages. */
export function mark(size: number): SVGSVGElement {
    const NS = 'http://www.w3.org/2000/svg';
    const svg = document.createElementNS(NS, 'svg');
    svg.setAttribute('viewBox', '0 0 24 24');
    svg.setAttribute('width', String(size));
    svg.setAttribute('height', String(size));
    svg.setAttribute('aria-hidden', 'true');
    const path = document.createElementNS(NS, 'path');
    path.setAttribute('d', 'M12 2.5 4 5.4v6c0 4.9 3.3 8.6 8 10.1 4.7-1.5 8-5.2 8-10.1v-6L12 2.5Zm0 6.2a2 2 0 0 1 1 3.7l.6 3.3h-3.2l.6-3.3a2 2 0 0 1 1-3.7Z');
    path.setAttribute('fill', '#D6A441');
    path.setAttribute('fill-rule', 'evenodd');
    svg.appendChild(path);
    return svg;
}

/** A closed shadow root on the page, above everything, replacing any earlier one of the same name. */
export function openSurface(id: string, css: string): { host: HTMLElement; root: ShadowRoot } {
    document.getElementById(id)?.remove();
    const host = document.createElement('div');
    host.id = id;
    host.setAttribute('style', `${HOST_RESET} top: 0; left: 0; pointer-events: none;`);
    const root = host.attachShadow({ mode: 'closed' });
    const style = document.createElement('style');
    style.textContent = baseStyle() + css;
    root.appendChild(style);
    return { host, root };
}

/**
 * Puts a surface above everything the page can draw. A site's modal `<dialog>`
 * sits in the browser's top layer and makes the rest of the page unclickable,
 * so inside one is the only place a surface can be seen and used.
 */
export function mountSurface(host: HTMLElement): void {
    const dialogs = document.querySelectorAll('dialog:modal');
    (dialogs[dialogs.length - 1] ?? document.documentElement).appendChild(host);
    if (dialogs.length > 0) {
        host.popover = 'manual';
        host.showPopover();
    }
}

export function el<K extends keyof HTMLElementTagNameMap>(tag: K, className = '', text = ''): HTMLElementTagNameMap[K] {
    const element = document.createElement(tag);
    if (className) element.className = className;
    if (text) element.textContent = text;
    return element;
}

/**
 * A page can call `.click()` on nothing inside a closed root, but it can move
 * or cover our surfaces and dispatch events at the page. Only presses that came
 * from the person count.
 */
export function onPress(button: HTMLElement, action: () => void): void {
    button.addEventListener('click', event => { if (event.isTrusted) action(); });
}
