import React, { useCallback, useState } from 'react';
import { Loader2 } from 'lucide-react';
import { t } from '../i18n/strings';
import { useAutoUnlock } from '../utils/use-auto-unlock';
import { send } from './bridge';
import { cx, PrimaryButton } from './parts';

export function Logo({ size = 64 }: { size?: number }) {
    return <img src={chrome.runtime.getURL('icons/icon-drawn128.png')} alt="" width={size} height={size} />;
}

/** The lock screen of the popup and the vault page. Opens as soon as the PIN is right. */
export function Unlock({ onUnlocked, children }: { onUnlocked: () => void; children?: React.ReactNode }) {
    const [pin, setPin] = useState('');
    const [error, setError] = useState('');
    const [busy, setBusy] = useState(false);
    const done = useCallback(() => { setPin(''); setError(''); onUnlocked(); }, [onUnlocked]);
    const { checking } = useAutoUnlock({ enabled: true, pin, onUnlocked: done });

    const submit = async (event: React.FormEvent) => {
        event.preventDefault();
        if (!pin || busy) return;
        setBusy(true);
        const reply = await send('UNLOCK', { pin });
        setBusy(false);
        if (reply.success) { done(); return; }
        setError(reply.error === 'Invalid PIN' ? t('wrongPin') : reply.error ?? t('popupUnlockFailed'));
        setPin('');
    };

    return (
        <form onSubmit={submit} className="w-full max-w-[320px] mx-auto flex flex-col items-center text-center">
            <Logo />
            <h1 className="mt-4 text-[20px] font-semibold text-t-ink">{t('popupUnlockTitle')}</h1>
            <p className="mt-1 text-[13px] text-t-dim">{t('unlockHint')}</p>
            <div className="relative w-full mt-6">
                <input type="password" autoFocus aria-label={t('onboardPinLabel')} aria-invalid={!!error} value={pin} onChange={event => { setPin(event.target.value); setError(''); }}
                    className={cx('w-full h-12 rounded-2xl bg-t-panel border text-center text-[20px] tracking-[6px] text-t-ink outline-none', error ? 'border-t-alert' : 'border-t-line focus:border-t-violet')} />
                {checking && <Loader2 className="absolute right-4 top-1/2 -mt-2 w-4 h-4 animate-spin text-t-dim" />}
            </div>
            <p role="alert" className="min-h-[20px] mt-1.5 text-[12px] text-t-alert">{error}</p>
            <PrimaryButton type="submit" busy={busy} disabled={!pin} className="w-full mt-1 min-h-[44px]">{t('actionUnlock')}</PrimaryButton>
            {children}
        </form>
    );
}

/** Shown only when opening takes a moment, so a quick start does not flicker. */
export function Opening() {
    return (
        <div role="status" className="h-full flex flex-col items-center justify-center gap-4 text-[13px] text-t-dim animate-[vw-appear_.2s_ease-out_.35s_both]">
            <Logo size={48} />
            <span className="flex items-center gap-2"><Loader2 className="w-4 h-4 animate-spin" />{t('vaultOpening')}</span>
        </div>
    );
}
