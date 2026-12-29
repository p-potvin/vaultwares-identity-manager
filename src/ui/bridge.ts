import type { VaultSettings } from '../types';

export interface Reply<T> { success: boolean; data?: T; error?: string; locked?: boolean }

export function send<T = unknown>(type: string, payload?: unknown): Promise<Reply<T>> {
    return chrome.runtime.sendMessage({ type, payload });
}

/** Paints the page in the chosen theme and keeps following the system when that is the choice. */
let followSystem: (() => void) | null = null;

export function applyTheme(theme: VaultSettings['theme'] | undefined): void {
    const light = window.matchMedia('(prefers-color-scheme: light)');
    if (followSystem) light.removeEventListener('change', followSystem);
    const paint = () => {
        const wanted = theme === 'light' || theme === 'dark' ? theme : light.matches ? 'light' : 'dark';
        document.documentElement.dataset.theme = wanted;
    };
    followSystem = paint;
    light.addEventListener('change', paint);
    // Read before the settings arrive next time, so the page does not flash.
    localStorage.setItem('vw_theme', theme ?? 'system');
    paint();
}

export function applyRememberedTheme(): void {
    applyTheme((localStorage.getItem('vw_theme') as VaultSettings['theme'] | null) ?? 'system');
}
