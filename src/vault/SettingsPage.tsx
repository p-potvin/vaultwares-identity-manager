import React, { useState } from 'react';
import { X } from 'lucide-react';
import type { VaultSettings } from '../types';
import { t } from '../i18n/strings';
import type { Vault } from '../ui/useVault';
import { Segmented, Switch } from '../ui/Generator';
import { IconButton } from '../ui/parts';
import { EnrollPanel } from './EnrollPanel';
import { ImportPanel } from './ImportPanel';
import { KitRestorePanel } from './KitRestorePanel';
import { SyncSettingsCard } from './SyncSettingsCard';

function Section({ title, children }: { title: string; children: React.ReactNode }) {
    return (
        <section className="flex flex-col gap-2">
            <h2 className="px-1 text-[13px] text-t-dim">{title}</h2>
            <div className="rounded-[18px] bg-t-panel border border-t-line px-4 py-1 divide-y divide-t-line">{children}</div>
        </section>
    );
}

/** Every change applies at once; there is no save button to forget. */
export function SettingsPage({ vault }: { vault: Vault }) {
    const { settings, saveSettings, sync } = vault;
    if (!settings) return null;
    const flag = (key: 'autoFillEnabled' | 'autoDetectEnabled' | 'fieldIconEnabled' | 'savePromptEnabled' | 'autoCopyTotp' | 'passkeysEnabled', label: string, hint?: string) => (
        <Switch key={key} label={label} hint={hint} on={settings[key]} onChange={on => void saveSettings({ [key]: on })} />
    );
    const lockChoices = [...new Set([1, 5, 15, 30, 60, 120, 0, settings.autoLockMinutes])].sort((a, b) => (a || Infinity) - (b || Infinity));

    return (
        <div className="h-full overflow-y-auto">
            <div className="mx-auto max-w-[640px] px-6 py-6 flex flex-col gap-6">
                <h1 className="text-[22px] font-semibold text-t-ink">{t('vaultNavSettings')}</h1>
                <Section title={t('settingsGeneral')}>
                    <div className="py-3 flex flex-wrap items-center gap-3">
                        <span className="flex-1 min-w-[120px] text-[14px] text-t-ink">{t('settingTheme')}</span>
                        <Segmented label={t('settingTheme')} value={settings.theme} onChange={theme => void saveSettings({ theme })} options={[
                            { value: 'system', label: t('themeSystem') }, { value: 'light', label: t('themeLight') }, { value: 'dark', label: t('themeDark') },
                        ]} />
                    </div>
                    <label className="py-3 flex flex-wrap items-center gap-3">
                        <span className="flex-1 min-w-[120px] text-[14px] text-t-ink">{t('settingLockAfter')}</span>
                        <select value={settings.autoLockMinutes} onChange={event => void saveSettings({ autoLockMinutes: Number(event.target.value) })} className="h-9 rounded-xl bg-t-raised text-t-ink text-[13px] px-3">
                            {lockChoices.map(minutes => <option key={minutes} value={minutes}>{minutes === 0 ? t('lockWithBrowser') : t(minutes === 1 ? 'lockOneMinute' : 'lockMinutes', { n: String(minutes) })}</option>)}
                        </select>
                    </label>
                </Section>
                <Section title={t('settingsInPages')}>
                    {flag('autoFillEnabled', t('settingAutoFill'))}
                    {flag('autoDetectEnabled', t('settingAutoDetect'))}
                    {flag('fieldIconEnabled', t('settingFieldIcon'), t('settingFieldIconHint'))}
                    {flag('savePromptEnabled', t('settingSavePrompt'))}
                    {flag('autoCopyTotp', t('settingAutoCopyTotp'), t('settingAutoCopyTotpHint'))}
                    {flag('passkeysEnabled', t('settingPasskeys'), t('settingPasskeysHint'))}
                </Section>
                <Section title={t('settingsExcluded')}>
                    <ExcludedSites sites={settings.excludedSites} onChange={excludedSites => void saveSettings({ excludedSites })} />
                </Section>
                <SyncSettingsCard settings={settings} syncStatus={sync} syncing={sync?.state === 'syncing'}
                    onSaveSettings={async (next: VaultSettings) => { await saveSettings({ syncServerUrl: next.syncServerUrl }); }}
                    onSync={async () => { await vault.syncNow(); await vault.refresh(); }} />
                <ImportPanel existingItems={vault.items ?? []} onImported={vault.refresh} />
                <EnrollPanel unlocked />
                <KitRestoreCard />
                <ResetDevicePanel />
            </div>
        </div>
    );
}

function ExcludedSites({ sites, onChange }: { sites: string[]; onChange: (sites: string[]) => void }) {
    if (sites.length === 0) return <p className="py-3 text-[13px] text-t-dim">{t('settingsExcludedNone')}</p>;
    return (
        <>
            {sites.map(site => (
                <div key={site} className="flex items-center min-h-[44px]">
                    <span className="flex-1 min-w-0 truncate text-[14px] text-t-ink">{site}</span>
                    <IconButton label={t('settingsExcludedRemove', { site })} onClick={() => onChange(sites.filter(other => other !== site))}><X className="w-4 h-4" /></IconButton>
                </div>
            ))}
        </>
    );
}

/**
 * The settings-surface mount for the kit restore. A successful restore rewrote
 * the keychain out from under this component tree, so the page reloads and the
 * app re-initializes against the restored keys — the same full-reset approach
 * ResetDevicePanel takes with onboarding.
 */
function KitRestoreCard() {
    return (
        <div className="vw-card p-6">
            <h2 className="text-sm font-semibold text-t-ink">{t('kitRestoreTitle')}</h2>
            <p className="text-[13px] text-t-dim mt-1.5">
                {t('kitRestoreBody')}
            </p>
            <div className="mt-4">
                <KitRestorePanel onRestored={() => window.location.reload()} />
            </div>
        </div>
    );
}

/**
 * Rotating the account keys, which is otherwise impossible.
 *
 * The KEM and signing keypairs are generated once during onboarding and nothing
 * replaces them, so a leaked recovery kit — which carries both secret keys and
 * the master key under a four-character PIN — has no answer except starting
 * over. Every item is sealed to that KEM public key, so "rotate" and "wipe this
 * device" are the same operation.
 *
 * Typing the word is the guard. A confirm() dialog is dismissible by muscle
 * memory and this is not a recoverable action.
 */
function ResetDevicePanel() {
    const [open, setOpen] = useState(false);
    const [typed, setTyped] = useState('');
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState<string | null>(null);

    const reset = async () => {
        setBusy(true);
        setError(null);
        const resp = await chrome.runtime.sendMessage({ type: 'RESET_DEVICE', payload: { confirm: 'RESET' } });
        if (!resp?.success) {
            setError(resp?.error ?? t('vaultResetFailed'));
            setBusy(false);
            return;
        }
        // Straight to onboarding rather than a success message: there is no
        // vault left to return to, and every other view would render its empty
        // state, which looks like a bug.
        window.location.href = chrome.runtime.getURL('onboarding.html');
    };

    return (
        <div className="vw-card p-6 border-t-line">
            <h2 className="text-sm font-semibold text-t-alert">{t('vaultResetTitle')}</h2>
            <p className="text-[13px] text-t-dim mt-1.5">
                {t('vaultResetBody')}
            </p>
            <p className="text-[12px] text-t-dim mt-1.5">
                {t('vaultResetServerNote')}
            </p>

            {!open ? (
                <button
                    onClick={() => setOpen(true)}
                    className="mt-4 px-4 py-2 text-sm border border-t-line text-t-alert rounded-xl hover:bg-t-hover"
                >
                    {t('vaultResetTitle')}
                </button>
            ) : (
                <div className="mt-4 space-y-2">
                    <label className="block text-xs text-t-dim">
                        {t('vaultResetTypeConfirm', { word: 'RESET' })}
                    </label>
                    <input
                        value={typed}
                        onChange={e => setTyped(e.target.value)}
                        autoCapitalize="characters"
                        spellCheck={false}
                        className="px-3 py-2 bg-t-surface border border-t-line rounded-xl text-sm text-t-ink focus:outline-none focus:border-t-alert"
                    />
                    {error && <p className="text-xs text-t-alert">{error}</p>}
                    <div className="flex gap-2">
                        <button
                            disabled={typed !== 'RESET' || busy}
                            onClick={reset}
                            className="px-4 py-2 text-sm bg-t-alert text-t-canvas rounded-xl disabled:opacity-40 hover:brightness-105"
                        >
                            {busy ? t('vaultResetting') : t('vaultEraseAndStartOver')}
                        </button>
                        <button
                            onClick={() => { setOpen(false); setTyped(''); setError(null); }}
                            className="px-4 py-2 text-sm text-t-dim hover:text-t-ink"
                        >
                            {t('actionCancel')}
                        </button>
                    </div>
                </div>
            )}
        </div>
    );
}

