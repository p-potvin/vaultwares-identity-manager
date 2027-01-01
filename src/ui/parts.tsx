/** The small pieces every screen is made of. */
import React, { createContext, useCallback, useContext, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { Check, CreditCard, Fingerprint, Key, Loader2, MapPin, Clock, FileText } from 'lucide-react';
import type { ItemType, VaultItem } from '../types';
import { t } from '../i18n/strings';
import { generateTotpCode, getTotpRemainingSeconds, type TotpParams } from '../utils/totp';
import { getHost } from '../utils/domain';
import { kindOf, sitesOf } from '../utils/items';
import { useSiteIcon } from './favicon';

export const cx = (...names: (string | false | null | undefined)[]): string => names.filter(Boolean).join(' ');

/* ------------------------------------------------------------- toasts */

type Toast = { id: number; text: string; undo?: () => void; bad?: boolean };
const ToastContext = createContext<(text: string, options?: { undo?: () => void; bad?: boolean }) => void>(() => undefined);
export const useToast = () => useContext(ToastContext);

export function ToastHost({ children }: { children: React.ReactNode }) {
    const [toast, setToast] = useState<Toast | null>(null);
    const show = useCallback((text: string, options?: { undo?: () => void; bad?: boolean }) => setToast({ id: Date.now(), text, ...options }), []);
    useEffect(() => {
        if (!toast) return;
        const timer = setTimeout(() => setToast(null), toast.undo || toast.bad ? 6000 : 1800);
        return () => clearTimeout(timer);
    }, [toast]);
    return (
        <ToastContext.Provider value={show}>
            {children}
            <div role="status" className="fixed inset-x-0 bottom-4 z-[60] flex justify-center pointer-events-none px-4">
                {toast && (
                    <div className="pointer-events-auto flex items-center gap-3 max-w-full rounded-full bg-t-ink text-t-canvas text-[13px] font-medium pl-4 pr-4 py-2 shadow-[var(--vw-shadow)]">
                        <span className="truncate">{toast.text}</span>
                        {toast.undo && (
                            <button className="underline underline-offset-2 font-semibold flex-shrink-0" onClick={() => { toast.undo!(); setToast(null); }}>
                                {t('actionUndo')}
                            </button>
                        )}
                    </div>
                )}
            </div>
        </ToastContext.Provider>
    );
}

/** Copies, says so, and notes the item as used. */
export function useCopy(item?: VaultItem | null) {
    const toast = useToast();
    return useCallback((value: string, label: string) => {
        navigator.clipboard.writeText(value).then(
            () => toast(t('copiedField', { field: label })),
            () => toast(t('copyFailed'), { bad: true }),
        );
        if (item) void chrome.runtime.sendMessage({ type: 'UPDATE_ITEM_LAST_USED', payload: { itemId: item.id } });
    }, [item, toast]);
}

/* ------------------------------------------------------------- icons */

export const TYPE_ICON: Record<ItemType, React.ComponentType<{ className?: string }>> = {
    login: Key, card: CreditCard, address: MapPin, note: FileText, totp: Clock, passkey: Fingerprint,
};

export const TYPE_NAME = (type: ItemType): string => t(({
    login: 'typeLogin', card: 'typeCard', address: 'typeAddress', note: 'typeNote', totp: 'typeTotp', passkey: 'typePasskey',
} as const)[type]);

/** The same, for the name of a list. */
export const TYPE_PLURAL = (type: ItemType): string => t(({
    login: 'typeLogins', card: 'typeCards', address: 'typeAddresses', note: 'typeNotes', totp: 'typeTotps', passkey: 'typePasskeys',
} as const)[type]);

const TONES = ['violet', 'relay', 'online', 'warning', 'alert'] as const;
const TYPE_TONE: Record<ItemType, typeof TONES[number]> = {
    login: 'violet', card: 'online', address: 'relay', note: 'warning', totp: 'violet', passkey: 'relay',
};

function toneFor(text: string): typeof TONES[number] {
    let hash = 0;
    for (const char of text) hash = (hash * 31 + char.codePointAt(0)!) >>> 0;
    return TONES[hash % TONES.length];
}

export function ItemIcon({ item, size = 36 }: { item: VaultItem; size?: number }) {
    const kind = kindOf(item);
    const host = getHost(sitesOf(item)[0] ?? '');
    const icon = useSiteIcon(kind === 'login' ? host : '');
    const Glyph = TYPE_ICON[kind];
    const letter = kind === 'login' ? (item.metadata.label.trim() || host)[0]?.toUpperCase() : '';
    const tone = letter ? toneFor(host || item.metadata.label) : TYPE_TONE[kind];
    return (
        <span
            aria-hidden
            className="flex items-center justify-center flex-shrink-0 font-semibold select-none"
            style={{
                width: size, height: size, borderRadius: size * 0.3, fontSize: size * 0.42,
                color: `var(--vw-${tone})`,
                background: icon ? 'var(--vw-raised)' : `color-mix(in srgb, var(--vw-${tone}) 16%, transparent)`,
            }}
        >
            {icon ? <img src={icon} alt="" style={{ width: size * 0.56, height: size * 0.56 }} />
                : letter || <Glyph className={size > 40 ? 'w-6 h-6' : 'w-[18px] h-[18px]'} />}
        </span>
    );
}

/* ------------------------------------------------------------- buttons */

type ButtonProps = React.ButtonHTMLAttributes<HTMLButtonElement> & { busy?: boolean };

export function PrimaryButton({ busy, children, className, disabled, ...rest }: ButtonProps) {
    return (
        <button
            {...rest}
            disabled={disabled || busy}
            className={cx('inline-flex items-center justify-center gap-2 min-h-[36px] px-4 rounded-full bg-t-accent-fill text-t-on-accent text-[13px] font-semibold hover:brightness-105 active:brightness-95 disabled:opacity-45 disabled:pointer-events-none', className)}
        >
            {busy && <Loader2 className="w-4 h-4 animate-spin" />}
            {children}
        </button>
    );
}

export function SoftButton({ className, ...rest }: ButtonProps) {
    return <button {...rest} className={cx('inline-flex items-center justify-center gap-2 min-h-[36px] px-4 rounded-full bg-t-raised text-t-ink text-[13px] font-medium hover:brightness-110 disabled:opacity-45', className)} />;
}

export function IconButton({ label, active, className, children, ...rest }: ButtonProps & { label: string; active?: boolean }) {
    return (
        <button
            {...rest}
            aria-label={label}
            title={label}
            className={cx('inline-flex items-center justify-center w-9 h-9 rounded-full flex-shrink-0 hover:bg-t-hover disabled:opacity-40', active ? 'text-t-accent' : 'text-t-dim hover:text-t-ink', className)}
        >
            {children}
        </button>
    );
}

/* ------------------------------------------------------------- menus */

export interface MenuEntry {
    label: string;
    icon?: React.ReactNode;
    onSelect?: () => void;
    checked?: boolean;
    danger?: boolean;
    detail?: string;
    heading?: boolean;
}

export function MenuButton({ entries, trigger, align = 'right', label }: {
    entries: MenuEntry[];
    trigger: (open: boolean) => React.ReactElement;
    align?: 'left' | 'right';
    label: string;
}) {
    const [open, setOpen] = useState(false);
    const root = useRef<HTMLDivElement>(null);
    const list = useRef<HTMLDivElement>(null);

    useEffect(() => {
        if (!open) return;
        const away = (event: MouseEvent) => { if (!root.current?.contains(event.target as Node)) setOpen(false); };
        document.addEventListener('mousedown', away);
        return () => document.removeEventListener('mousedown', away);
    }, [open]);
    useLayoutEffect(() => { if (open) list.current?.querySelector<HTMLElement>('button')?.focus(); }, [open]);

    const onKeyDown = (event: React.KeyboardEvent) => {
        if (!open) return;
        if (event.key === 'Tab') { setOpen(false); return; }
        if (event.key === 'Escape') { event.stopPropagation(); event.preventDefault(); setOpen(false); root.current?.querySelector<HTMLElement>('button')?.focus(); return; }
        const step = event.key === 'ArrowDown' ? 1 : event.key === 'ArrowUp' ? -1 : 0;
        if (!step) return;
        event.preventDefault();
        event.stopPropagation();
        const buttons = [...list.current?.querySelectorAll<HTMLElement>('button') ?? []];
        const at = buttons.indexOf(document.activeElement as HTMLElement);
        buttons[(at + step + buttons.length) % buttons.length]?.focus();
    };

    const button = trigger(open);
    return (
        <div ref={root} className="relative" onKeyDown={onKeyDown}>
            {React.cloneElement(button, { 'aria-haspopup': 'menu', 'aria-expanded': open, onClick: () => setOpen(!open) })}
            {open && (
                <div ref={list} role="menu" aria-label={label} className={cx('absolute z-40 mt-1 min-w-[200px] max-w-[300px] max-h-[360px] overflow-y-auto rounded-2xl bg-t-panel border border-t-line p-1.5 shadow-[var(--vw-shadow)]', align === 'right' ? 'right-0' : 'left-0')}>
                    {entries.map((entry, index) => entry.heading ? (
                        <div key={index} className="px-3 pt-2 pb-1 text-[12px] text-t-dim">{entry.label}</div>
                    ) : (
                        <button
                            key={index}
                            role="menuitem"
                            onClick={() => { setOpen(false); entry.onSelect?.(); }}
                            className={cx('w-full flex items-center gap-3 px-3 py-2 rounded-xl text-left text-[13px] hover:bg-t-hover focus:bg-t-hover', entry.danger ? 'text-t-alert' : 'text-t-ink')}
                        >
                            {entry.icon && <span className="w-4 h-4 flex-shrink-0 [&>svg]:w-4 [&>svg]:h-4">{entry.icon}</span>}
                            <span className="flex-1 min-w-0 truncate">{entry.label}</span>
                            {entry.detail && <span className="text-[12px] text-t-dim">{entry.detail}</span>}
                            {entry.checked && <Check className="w-4 h-4 text-t-accent" />}
                        </button>
                    ))}
                </div>
            )}
        </div>
    );
}

/* ------------------------------------------------------------- dialog */

export function Dialog({ title, body, confirm, danger, onConfirm, onCancel }: {
    title: string; body: string; confirm: string; danger?: boolean; onConfirm: () => void; onCancel: () => void;
}) {
    const cancel = useRef<HTMLButtonElement>(null);
    useEffect(() => { cancel.current?.focus(); }, []);
    return (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-5 bg-black/50" onMouseDown={onCancel}
            onKeyDown={event => { if (event.key === 'Escape') { event.stopPropagation(); onCancel(); } }}>
            <div role="alertdialog" aria-modal aria-label={title} onMouseDown={event => event.stopPropagation()}
                className="w-full max-w-[360px] rounded-3xl bg-t-panel border border-t-line p-6 shadow-[var(--vw-shadow)]">
                <h2 className="text-[16px] font-semibold text-t-ink">{title}</h2>
                <p className="mt-2 text-[13px] leading-relaxed text-t-dim">{body}</p>
                <div className="mt-5 flex flex-wrap justify-end gap-2">
                    <button ref={cancel} onClick={onCancel} className="min-h-[36px] px-4 rounded-full bg-t-raised text-t-ink text-[13px] font-medium">{t('actionCancel')}</button>
                    <button onClick={onConfirm} className={cx('min-h-[36px] px-4 rounded-full text-[13px] font-semibold', danger ? 'bg-t-alert text-t-canvas' : 'bg-t-accent-fill text-t-on-accent')}>{confirm}</button>
                </div>
            </div>
        </div>
    );
}

/* ------------------------------------------------------------- values */

/** Letters plain, digits and symbols coloured, so O and 0 or l and | can be told apart. */
export function SecretText({ text, className }: { text: string; className?: string }) {
    return (
        <span className={cx('font-mono break-all', className)}>
            {[...text].map((char, index) => (
                <span key={index} className={/[0-9]/.test(char) ? 'text-t-relay' : /[^\p{L}\s]/u.test(char) ? 'text-t-accent' : undefined}>{char}</span>
            ))}
        </span>
    );
}

export function useTotpCode(params: TotpParams | null): { code: string; left: number; period: number } | null {
    const [, tick] = useState(0);
    const secret = params?.secret;
    useEffect(() => {
        if (!secret) return;
        const timer = setInterval(() => tick(n => n + 1), 500);
        return () => clearInterval(timer);
    }, [secret]);
    if (!params) return null;
    try {
        const code = generateTotpCode(params.secret, params);
        const left = getTotpRemainingSeconds(params.period);
        return { code, left, period: params.period };
    } catch {
        return null;
    }
}

export const spacedCode = (code: string): string =>
    code.length === 6 ? `${code.slice(0, 3)} ${code.slice(3)}` : code.replace(/(.{4})(?=.)/g, '$1 ');

export function CountdownRing({ left, period }: { left: number; period: number }) {
    const radius = 10;
    const around = 2 * Math.PI * radius;
    const tone = left <= 5 ? 'var(--vw-alert)' : left <= 10 ? 'var(--vw-warning)' : 'var(--vw-online)';
    return (
        <span className="relative inline-flex items-center justify-center w-7 h-7 flex-shrink-0" aria-label={t('secondsLeft', { n: String(left) })}>
            <svg viewBox="0 0 24 24" className="absolute inset-0 -rotate-90">
                <circle cx="12" cy="12" r={radius} fill="none" stroke="var(--vw-line)" strokeWidth="2" />
                <circle cx="12" cy="12" r={radius} fill="none" stroke={tone} strokeWidth="2" strokeLinecap="round"
                    strokeDasharray={around} strokeDashoffset={around * (1 - left / period)} style={{ transition: 'stroke-dashoffset 0.5s linear' }} />
            </svg>
            <span className="text-[10px] font-medium text-t-dim tabular-nums">{left}</span>
        </span>
    );
}

export function Empty({ icon, title, body, children }: { icon: React.ReactNode; title: string; body?: string; children?: React.ReactNode }) {
    return (
        <div className="h-full flex flex-col items-center justify-center text-center px-8 py-10 gap-1">
            <span className="mb-3 text-t-dim [&>svg]:w-9 [&>svg]:h-9 [&>svg]:stroke-[1.4]">{icon}</span>
            <p className="text-[14px] font-semibold text-t-ink">{title}</p>
            {body && <p className="text-[13px] leading-relaxed text-t-dim max-w-[280px]">{body}</p>}
            {children && <div className="mt-4 flex flex-wrap justify-center gap-2">{children}</div>}
        </div>
    );
}
