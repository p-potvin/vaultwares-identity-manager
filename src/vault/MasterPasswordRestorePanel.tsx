import React, { useEffect, useState } from 'react';
import { KeyRound, Loader2, Check, Eye, EyeOff } from 'lucide-react';
import { t } from '../i18n/strings';
import { DEFAULT_SETTINGS } from '../types';

/**
 * Bootstraps this browser from the master password enrolled on vault-warden.
 *
 * Pulls the wrapped account key and sealed keychain, sets the local PIN that
 * opens the vault from then on, and immediately syncs items down.
 */
function originPatternFromUrl(rawUrl: string): string | null {
    try {
        const parsed = new URL(rawUrl.trim());
        if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') return null;
        return `${parsed.origin}/*`;
    } catch {
        return null;
    }
}

export function MasterPasswordRestorePanel({
    variant = 'console',
    onRestored,
}: {
    variant?: 'console' | 'warm';
    onRestored: () => void;
}) {
    const [password, setPassword] = useState('');
    const [pin, setPin] = useState('');
    // A fresh install has no settings page yet, so the server is chosen here.
    const [server, setServer] = useState(DEFAULT_SETTINGS.syncServerUrl);
    const [reveal, setReveal] = useState(false);
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState('');
    const [doneMessage, setDoneMessage] = useState('');

    useEffect(() => {
        void chrome.runtime.sendMessage({ type: 'GET_SETTINGS' }).then((resp: { data?: { syncServerUrl?: string } }) => {
            if (resp?.data?.syncServerUrl) setServer(resp.data.syncServerUrl);
        });
    }, []);

    const warm = variant === 'warm';
    const labelClass = warm
        ? 'block text-xs font-medium text-t-ink mb-1.5'
        : 'block text-xs font-medium text-t-dim mb-1.5';
    const inputClass = warm
        ? 'w-full px-3 py-2 bg-t-panel border border-t-line rounded-xl text-sm text-t-ink focus:outline-none focus:border-t-accent'
        : 'w-full px-3 py-2 bg-t-surface border border-t-line rounded-xl text-sm text-t-ink focus:outline-none focus:border-t-accent';

    const submit = async () => {
        const cleanPin = pin.trim();
        if (cleanPin.length < 4) {
            setError(t('pinMinLengthError'));
            return;
        }
        setError('');
        const syncServerUrl = server.trim().replace(/\/$/, '') || DEFAULT_SETTINGS.syncServerUrl;
        const pattern = originPatternFromUrl(syncServerUrl);
        // Asked before anything is awaited: Firefox only shows the prompt straight
        // from the click. Access already given is answered without a prompt.
        const access = pattern ? chrome.permissions?.request?.({ origins: [pattern] }) : undefined;
        setBusy(true);
        try {
            await access;
        } catch {
            // Not askable here; the restore below reports what it could not reach.
        }
        await chrome.runtime.sendMessage({ type: 'SAVE_SETTINGS', payload: { syncServerUrl } });
        const resp = await chrome.runtime.sendMessage({
            type: 'BOOTSTRAP_FROM_MASTER_PASSWORD',
            payload: { password, pin: cleanPin },
        }) as {
            success: boolean;
            data?: { pulled?: number; foreign?: number; syncOk?: boolean; syncError?: string | null };
            error?: string;
        };
        setBusy(false);

        if (resp?.success) {
            const pulled = typeof resp.data?.pulled === 'number' ? resp.data.pulled : 0;
            setDoneMessage(
                pulled > 0
                    ? t('kitRestoreSyncedItems', { n: String(pulled) })
                    : t('mpRestoreSuccess'),
            );
            onRestored();
        } else {
            setError(resp?.error ?? t('vaultSyncFailed'));
        }
    };

    if (doneMessage) {
        return (
            <p className={`flex items-center gap-2 text-sm ${warm ? 'text-t-ink' : 'text-t-ink'}`}>
                <Check className="w-4 h-4 text-t-online flex-shrink-0" />
                <span>{doneMessage}</span>
            </p>
        );
    }

    return (
        <div className="space-y-3">
            <div>
                <label className={labelClass}>{t('mpRestorePasswordLabel')}</label>
                <div className="flex gap-2">
                    <input
                        type={reveal ? 'text' : 'password'}
                        value={password}
                        onChange={(e) => { setPassword(e.target.value); setError(''); }}
                        onKeyDown={(e) => e.key === 'Enter' && password && submit()}
                        className={inputClass}
                    />
                    <button
                        type="button"
                        onClick={() => setReveal(!reveal)}
                        className={`px-3 rounded-xl border ${
                            warm
                                ? 'bg-t-panel border-t-line text-t-ink hover:text-t-ink'
                                : 'bg-t-surface border-t-line text-t-dim hover:text-t-ink'
                        }`}
                    >
                        {reveal ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                    </button>
                </div>
            </div>
            <div>
                <label className={labelClass}>{t('mpRestorePinLabel')}</label>
                <input
                    type="password"
                    value={pin}
                    onChange={(e) => { setPin(e.target.value); setError(''); }}
                    onKeyDown={(e) => e.key === 'Enter' && password && pin.trim().length >= 4 && submit()}
                    placeholder="••••"
                    className={inputClass}
                />
            </div>
            <label className="block">
                <span className={labelClass}>{t('syncServerUrlLabel')}</span>
                <input
                    type="url"
                    value={server}
                    onChange={(e) => { setServer(e.target.value); setError(''); }}
                    onKeyDown={(e) => e.key === 'Enter' && password && submit()}
                    className={inputClass}
                />
            </label>
            {error && (
                <p className={`text-xs ${warm ? 'text-t-alert' : 'text-t-alert'}`}>{error}</p>
            )}
            <button
                type="button"
                onClick={submit}
                disabled={busy || !password || pin.trim().length < 4}
                className="w-full py-2.5 bg-t-accent-fill text-t-on-accent rounded-xl text-sm font-medium hover:brightness-105 disabled:opacity-50 flex items-center justify-center gap-2"
            >
                {busy ? <Loader2 className="w-4 h-4 animate-spin" /> : <KeyRound className="w-4 h-4" />}
                {t('mpRestoreAction')}
            </button>
        </div>
    );
}
