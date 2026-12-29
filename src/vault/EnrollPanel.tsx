import React, { useCallback, useEffect, useState } from 'react';
import { Smartphone, AlertCircle, Check, Loader2, Lock, Eye, EyeOff } from 'lucide-react';
import { describeEnrollment, type EnrollmentState } from '../crypto/enrollment';
import { MIN_MASTER_PASSWORD_LENGTH } from '../crypto/account-key';
import { MasterPasswordRestorePanel } from './MasterPasswordRestorePanel';
import { t } from '../i18n/strings';

/**
 * Setting a master password so other devices can open this vault.
 *
 * The distinction this screen has to land is why there are now two secrets. The
 * PIN never leaves the browser and stays as the quick unlock. The master
 * password wraps the copy of the key that vault-warden holds, which is the only
 * thing a phone can start from — and because that copy is reachable by anything
 * on the tailnet, it has to survive offline attack in a way a four-digit PIN
 * cannot.
 */
export function EnrollPanel({ unlocked }: { unlocked: boolean }) {
    const [state, setState] = useState<EnrollmentState | null>(null);
    const [reachable, setReachable] = useState(true);
    const [password, setPassword] = useState('');
    const [confirmation, setConfirmation] = useState('');
    const [reveal, setReveal] = useState(false);
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState('');
    const [done, setDone] = useState(false);
    const [showReplace, setShowReplace] = useState(false);

    const load = useCallback(async () => {
        const response = await chrome.runtime.sendMessage({ type: 'GET_ENROLLMENT_STATE' }) as
            { success: boolean; data?: EnrollmentState; reachable?: boolean };
        if (response?.success && response.data) {
            setState(response.data);
            setReachable(response.reachable !== false);
        }
    }, []);

    useEffect(() => { void load(); }, [load]);

    const enroll = async () => {
        setError('');
        setBusy(true);
        const response = await chrome.runtime.sendMessage({
            type: 'ENROLL_MASTER_PASSWORD',
            payload: { password, confirmation },
        }) as { success: boolean; error?: string };
        setBusy(false);

        if (!response?.success) {
            setError(response?.error ?? 'Enrollment failed');
            return;
        }
        setPassword('');
        setConfirmation('');
        setDone(true);
        await load();
    };

    if (!state) {
        return (
            <div className="vw-card p-5 flex items-center gap-2 text-xs text-t-dim">
                <Loader2 className="w-4 h-4 animate-spin" /> Checking device status…
            </div>
        );
    }

    const tooShort = password.length > 0 && password.length < MIN_MASTER_PASSWORD_LENGTH;
    const mismatch = confirmation.length > 0 && password !== confirmation;

    const enrollmentForm = !unlocked ? (
        <div className="flex items-center gap-2 px-3 py-2 rounded-xl border border-t-line bg-t-surface text-xs text-t-dim">
            <Lock className="w-4 h-4 flex-shrink-0" />
            <span>Unlock the vault first — the key being wrapped only exists while it is open.</span>
        </div>
    ) : (
        <div className="space-y-3">
            <div>
                <label className="block text-xs font-medium text-t-dim mb-1.5">
                    Master password
                </label>
                <div className="flex gap-2">
                    <input
                        type={reveal ? 'text' : 'password'}
                        value={password}
                        onChange={(e) => { setPassword(e.target.value); setError(''); }}
                        placeholder={`At least ${MIN_MASTER_PASSWORD_LENGTH} characters`}
                        className="w-full px-3 py-2 bg-t-surface border border-t-line rounded-xl text-sm text-t-ink focus:outline-none focus:border-t-accent"
                    />
                    <button
                        onClick={() => setReveal(!reveal)}
                        className="px-3 bg-t-surface border border-t-line rounded-xl text-t-dim hover:text-t-ink"
                    >
                        {reveal ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                    </button>
                </div>
                {tooShort && (
                    <p className="text-[12px] text-t-warning mt-1">
                        {password.length}/{MIN_MASTER_PASSWORD_LENGTH} characters
                    </p>
                )}
            </div>

            <div>
                <label className="block text-xs font-medium text-t-dim mb-1.5">
                    Confirm
                </label>
                <input
                    type={reveal ? 'text' : 'password'}
                    value={confirmation}
                    onChange={(e) => { setConfirmation(e.target.value); setError(''); }}
                    className="w-full px-3 py-2 bg-t-surface border border-t-line rounded-xl text-sm text-t-ink focus:outline-none focus:border-t-accent"
                />
                {mismatch && (
                    <p className="text-[12px] text-t-warning mt-1">The two entries do not match.</p>
                )}
            </div>

            <p className="text-[12px] text-t-dim leading-relaxed">
                Your items are not re-encrypted — this wraps the existing key, so
                nothing in the vault changes and a later password change will not
                touch them either. There is no recovery if you forget it.
            </p>

            {error && (
                <div className="flex items-start gap-2 px-3 py-2 rounded-xl border border-t-line bg-t-raised text-xs text-t-alert">
                    <AlertCircle className="w-4 h-4 flex-shrink-0 mt-px" />
                    <span>{error}</span>
                </div>
            )}

            <button
                onClick={enroll}
                disabled={busy || password.length < MIN_MASTER_PASSWORD_LENGTH || password !== confirmation}
                className="w-full py-2.5 bg-t-accent-fill text-t-on-accent rounded-xl text-sm font-medium hover:brightness-105 disabled:opacity-50 flex items-center justify-center gap-2"
            >
                {busy
                    ? <><Loader2 className="w-4 h-4 animate-spin" /> Enrolling…</>
                    : 'Set master password'}
            </button>
        </div>
    );

    return (
        <div className="vw-card p-5">
            <div className="flex items-center gap-2 mb-1">
                <Smartphone className="w-4 h-4 text-t-accent" />
                <h3 className="text-sm font-semibold text-t-ink">Other devices</h3>
            </div>
            <p className="text-xs text-t-dim mb-4">{describeEnrollment(state)}</p>

            {!reachable && (
                <div className="flex items-start gap-2 mb-4 px-3 py-2 rounded-xl border border-t-line bg-t-surface text-xs text-t-warning">
                    <AlertCircle className="w-4 h-4 flex-shrink-0 mt-px" />
                    <span>
                        vault-warden is unreachable, so this shows local state only. Check the
                        sync server address in Settings and that the host is on your tailnet.
                    </span>
                </div>
            )}

            {state.status === 'enrolled' && (
                <div className="flex items-start gap-2 px-3 py-2 rounded-xl border border-t-line bg-t-raised text-xs text-t-online">
                    <Check className="w-4 h-4 flex-shrink-0 mt-px" />
                    <span>
                        On another device, open the vault and choose “I already have a master
                        password”. Your PIN stays local to this browser.
                    </span>
                </div>
            )}

            {state.status === 'local-only' && enrollmentForm}

            {state.status === 'remote-available' && (
                <div className="space-y-4">
                    <div className="p-3.5 rounded-xl border border-t-line bg-t-surface">
                        <p className="text-xs font-medium text-t-ink mb-2">{t('mpRestoreTitle')}</p>
                        <MasterPasswordRestorePanel onRestored={() => window.location.reload()} />
                    </div>

                    <div className="pt-2 border-t border-t-line">
                        <button
                            type="button"
                            onClick={() => setShowReplace(!showReplace)}
                            className="text-xs text-t-accent hover:underline"
                        >
                            {t('enrollReplaceToggle')}
                        </button>
                        {showReplace && (
                            <div className="mt-3 space-y-3">
                                <p className="text-[12px] text-t-dim leading-relaxed">
                                    {t('enrollReplaceWarning')}
                                </p>
                                {enrollmentForm}
                            </div>
                        )}
                    </div>
                </div>
            )}

            {done && state.status === 'enrolled' && (
                <p className="text-[12px] text-t-online mt-3">Master password set.</p>
            )}
        </div>
    );
}
