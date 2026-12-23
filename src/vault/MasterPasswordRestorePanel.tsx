import React, { useState } from 'react';
import { KeyRound, Loader2, Check, Eye, EyeOff } from 'lucide-react';
import { t } from '../i18n/strings';

/**
 * Bootstraps this browser from the master password enrolled on vault-warden.
 *
 * Pulls the wrapped account key and sealed keychain, sets an optional local PIN
 * for quick unlock, and immediately syncs items down.
 */
export function MasterPasswordRestorePanel({
    variant = 'console',
    onRestored,
}: {
    variant?: 'console' | 'warm';
    onRestored: () => void;
}) {
    const [password, setPassword] = useState('');
    const [pin, setPin] = useState('');
    const [reveal, setReveal] = useState(false);
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState('');
    const [doneMessage, setDoneMessage] = useState('');

    const warm = variant === 'warm';
    const labelClass = warm
        ? 'block text-xs font-medium text-[#161320]/70 mb-1.5'
        : 'block text-xs font-medium text-vw-console-text-secondary mb-1.5';
    const inputClass = warm
        ? 'w-full px-3 py-2 bg-white border border-[#161320]/10 rounded-lg text-sm text-[#161320] focus:outline-none focus:border-vw-gold'
        : 'w-full px-3 py-2 bg-vw-console-surface border border-vw-console-border rounded-lg text-sm text-white focus:outline-none focus:border-vw-gold';

    const submit = async () => {
        setBusy(true);
        setError('');
        const resp = await chrome.runtime.sendMessage({
            type: 'BOOTSTRAP_FROM_MASTER_PASSWORD',
            payload: { password, pin: pin.trim() || undefined },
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
            <p className={`flex items-center gap-2 text-sm ${warm ? 'text-[#161320]' : 'text-white'}`}>
                <Check className="w-4 h-4 text-vw-signal-online flex-shrink-0" />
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
                        className={`px-3 rounded-lg border ${
                            warm
                                ? 'bg-white border-[#161320]/10 text-[#161320]/70 hover:text-[#161320]'
                                : 'bg-vw-console-surface border-vw-console-border text-vw-console-text-secondary hover:text-white'
                        }`}
                    >
                        {reveal ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                    </button>
                </div>
            </div>
            <div>
                <label className={labelClass}>{t('mpRestorePinOptionalLabel')}</label>
                <input
                    type="password"
                    value={pin}
                    onChange={(e) => { setPin(e.target.value); setError(''); }}
                    onKeyDown={(e) => e.key === 'Enter' && password && submit()}
                    placeholder="••••"
                    className={inputClass}
                />
            </div>
            {error && (
                <p className={`text-xs ${warm ? 'text-red-600' : 'text-vw-signal-alert'}`}>{error}</p>
            )}
            <button
                type="button"
                onClick={submit}
                disabled={busy || !password}
                className="w-full py-2.5 bg-vw-gold text-white rounded-lg text-sm font-medium hover:bg-[#C69431] disabled:opacity-50 flex items-center justify-center gap-2"
            >
                {busy ? <Loader2 className="w-4 h-4 animate-spin" /> : <KeyRound className="w-4 h-4" />}
                {t('mpRestoreAction')}
            </button>
        </div>
    );
}
