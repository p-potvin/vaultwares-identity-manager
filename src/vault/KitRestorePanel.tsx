import React, { useRef, useState } from 'react';
import { FileUp, Loader2, Check } from 'lucide-react';
import { t } from '../i18n/strings';

/**
 * Restore this device's keychain from a recovery kit file.
 *
 * Renders bare fields — each surface provides its own container and heading:
 * the vault unlock screen (locked out), the vault settings (a keychain that
 * unlocks but can no longer decrypt), and the onboarding restore step. The
 * variant only switches the input/button chrome between the dark console
 * surfaces and the warm onboarding shell; the logic is identical.
 *
 * The kit is verified against its own master key in the background before any
 * local state changes, so a wrong PIN or a corrupt file is a no-op.
 */
export function KitRestorePanel({ variant = 'console', onRestored }: {
    variant?: 'console' | 'warm';
    onRestored: () => void;
}) {
    const [fileName, setFileName] = useState('');
    const [kitEncoded, setKitEncoded] = useState('');
    const [pin, setPin] = useState('');
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState('');
    const [done, setDone] = useState(false);
    const [doneMessage, setDoneMessage] = useState('');
    const fileInput = useRef<HTMLInputElement>(null);

    const warm = variant === 'warm';

    const labelClass = warm
        ? 'block text-xs font-medium text-t-ink mb-1.5'
        : 'block text-xs font-medium text-t-dim mb-1.5';
    const inputClass = warm
        ? 'w-full px-3 py-2 bg-t-panel border border-t-line rounded-xl text-sm text-t-ink focus:outline-none focus:border-t-accent'
        : 'w-full px-3 py-2 bg-t-surface border border-t-line rounded-xl text-sm text-t-ink focus:outline-none focus:border-t-accent';

    const pickFile = async (file: File | undefined) => {
        if (!file) return;
        try {
            setKitEncoded((await file.text()).trim());
            setFileName(file.name);
            setError('');
        } catch {
            setError(t('kitRestoreReadFailed'));
        }
    };

    const restore = async () => {
        setBusy(true);
        setError('');
        const resp = await chrome.runtime.sendMessage({
            type: 'RESTORE_FROM_KIT',
            payload: { kitEncoded, pin },
        });
        setBusy(false);
        if (resp?.success) {
            const pulled = typeof resp.data?.pulled === 'number' ? resp.data.pulled : 0;
            const foreign = typeof resp.data?.foreign === 'number' ? resp.data.foreign : 0;
            const syncOk = resp.data?.syncOk !== false;
            const syncError = resp.data?.syncError as string | null | undefined;
            if (!syncOk && syncError) {
                setDoneMessage(t('kitRestoreSyncWarning', { error: syncError }));
            } else if (pulled > 0) {
                setDoneMessage(t('kitRestoreSyncedItems', { n: String(pulled) }));
            } else if (foreign > 0) {
                setDoneMessage(t('kitRestoreForeignOnly', { foreign: String(foreign) }));
            } else {
                setDoneMessage(t('kitRestoreEmptySync'));
            }
            setDone(true);
            onRestored();
        } else {
            setError(resp?.error ?? t('kitRestoreFailed'));
        }
    };

    if (done) {
        return (
            <p className={`flex items-center gap-2 text-sm ${warm ? 'text-t-ink' : 'text-t-ink'}`}>
                <Check className="w-4 h-4 text-t-online flex-shrink-0" />
                <span>{doneMessage || t('kitRestoreSuccess')}</span>
            </p>
        );
    }

    return (
        <div className="space-y-3">
            <div>
                <label className={labelClass}>{t('kitRestoreFileLabel')}</label>
                <input
                    ref={fileInput}
                    type="file"
                    accept=".vwrecovery,application/octet-stream"
                    onChange={(e) => void pickFile(e.target.files?.[0])}
                    className="hidden"
                />
                <button
                    type="button"
                    onClick={() => fileInput.current?.click()}
                    className={`w-full py-2.5 border border-dashed rounded-xl text-sm flex items-center justify-center gap-2 transition-colors ${
                        warm
                            ? 'border-t-line text-t-ink hover:bg-t-panel'
                            : 'border-t-line text-t-dim hover:bg-t-surface'
                    }`}
                >
                    <FileUp className="w-4 h-4" />
                    {fileName ? t('kitRestoreFileLoaded', { name: fileName }) : t('kitRestoreChooseFile')}
                </button>
            </div>
            <div>
                <label className={labelClass}>{t('kitRestorePinLabel')}</label>
                <input
                    type="password"
                    value={pin}
                    onChange={(e) => { setPin(e.target.value); setError(''); }}
                    onKeyDown={(e) => e.key === 'Enter' && kitEncoded && pin && restore()}
                    placeholder="••••"
                    className={inputClass}
                />
            </div>
            {error && (
                <p className={`text-xs ${warm ? 'text-t-alert' : 'text-t-alert'}`}>{error}</p>
            )}
            <button
                type="button"
                onClick={restore}
                disabled={busy || !kitEncoded || pin.trim().length < 4}
                className="w-full py-2.5 bg-t-accent-fill text-t-on-accent rounded-xl text-sm font-medium hover:brightness-105 disabled:opacity-50 flex items-center justify-center gap-2"
            >
                {busy && <Loader2 className="w-4 h-4 animate-spin" />}
                {t('kitRestoreAction')}
            </button>
        </div>
    );
}
