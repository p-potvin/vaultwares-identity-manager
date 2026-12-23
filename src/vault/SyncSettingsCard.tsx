import React, { useCallback, useEffect, useState } from 'react';
import { RefreshCw, Check, AlertCircle, Loader2, Server, ShieldCheck } from 'lucide-react';
import { DEFAULT_SETTINGS, type VaultSettings } from '../types';
import type { SyncStatus } from '../background';
import { t } from '../i18n/strings';

function originPatternFromUrl(rawUrl: string): string | null {
    try {
        const parsed = new URL(rawUrl.trim());
        if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') return null;
        return `${parsed.origin}/*`;
    } catch {
        return null;
    }
}

/**
 * Sync server configuration, browser host-permission check, and connection test.
 *
 * Exposes `syncServerUrl` (which previously lived only in storage) and surfaces
 * Firefox MV3's optional host-permission state so silent sync failures are visible.
 */
export function SyncSettingsCard({
    settings,
    syncStatus,
    syncing,
    onSaveSettings,
    onSync,
}: {
    settings: VaultSettings | null;
    syncStatus: SyncStatus | null;
    syncing: boolean;
    onSaveSettings: (s: VaultSettings) => Promise<void>;
    onSync: () => Promise<void>;
}) {
    const [url, setUrl] = useState(settings?.syncServerUrl || DEFAULT_SETTINGS.syncServerUrl);
    const [hasPermission, setHasPermission] = useState<boolean | null>(null);
    const [testing, setTesting] = useState(false);
    const [connResult, setConnResult] = useState<{ ok: boolean; text: string } | null>(null);

    useEffect(() => {
        if (settings?.syncServerUrl) setUrl(settings.syncServerUrl);
    }, [settings?.syncServerUrl]);

    const checkPermission = useCallback(async (targetUrl: string) => {
        const pattern = originPatternFromUrl(targetUrl);
        if (!pattern || !chrome.permissions?.contains) {
            setHasPermission(null);
            return;
        }
        try {
            const granted = await chrome.permissions.contains({ origins: [pattern] });
            setHasPermission(granted);
        } catch {
            setHasPermission(null);
        }
    }, []);

    useEffect(() => {
        void checkPermission(url);
    }, [url, checkPermission]);

    const grantPermission = async () => {
        const pattern = originPatternFromUrl(url);
        if (!pattern || !chrome.permissions?.request) return;
        try {
            const granted = await chrome.permissions.request({ origins: [pattern] });
            setHasPermission(granted);
        } catch {
            setHasPermission(false);
        }
    };

    const saveAndTest = async () => {
        setTesting(true);
        setConnResult(null);
        const trimmed = url.trim().replace(/\/$/, '') || DEFAULT_SETTINGS.syncServerUrl;
        setUrl(trimmed);
        const baseSettings = settings ?? DEFAULT_SETTINGS;
        await onSaveSettings({ ...baseSettings, syncServerUrl: trimmed });

        const resp = await chrome.runtime.sendMessage({ type: 'TEST_SYNC_CONNECTION' }) as {
            success: boolean;
            data?: { login?: string; node?: string };
            error?: string;
        };
        setTesting(false);
        if (resp?.success && resp.data) {
            setConnResult({
                ok: true,
                text: t('syncConnectedAs', {
                    login: resp.data.login || 'local',
                    node: resp.data.node || 'vault-warden',
                }),
            });
        } else {
            setConnResult({
                ok: false,
                text: resp?.error ?? t('vaultSyncFailed'),
            });
        }
    };

    const originPattern = originPatternFromUrl(url);

    return (
        <div className="vw-card p-5 max-w-xl">
            <div className="flex items-center gap-2 mb-1">
                <Server className="w-4 h-4 text-vw-gold" />
                <h3 className="text-sm font-semibold text-white">{t('syncSettingsTitle')}</h3>
            </div>
            <p className="text-xs text-vw-console-text-secondary mb-4">{t('syncSettingsSubtitle')}</p>

            <div className="space-y-3">
                <div>
                    <div className="flex items-center justify-between mb-1.5">
                        <label className="block text-xs font-medium text-vw-console-text-secondary">
                            {t('syncServerUrlLabel')}
                        </label>
                        {url !== DEFAULT_SETTINGS.syncServerUrl && (
                            <button
                                type="button"
                                onClick={() => setUrl(DEFAULT_SETTINGS.syncServerUrl)}
                                className="text-[11px] text-vw-gold hover:underline"
                            >
                                {t('syncResetDefault')}
                            </button>
                        )}
                    </div>
                    <input
                        type="url"
                        value={url}
                        onChange={(e) => { setUrl(e.target.value); setConnResult(null); }}
                        placeholder={DEFAULT_SETTINGS.syncServerUrl}
                        className="w-full px-3 py-2 bg-vw-console-surface border border-vw-console-border rounded-lg text-sm text-white font-mono focus:outline-none focus:border-vw-gold"
                    />
                    <p className="text-[11px] text-vw-console-text-secondary/60 mt-1">
                        {t('syncServerUrlHint', { url: DEFAULT_SETTINGS.syncServerUrl })}
                    </p>
                </div>

                {hasPermission === false && originPattern && (
                    <div className="flex items-center justify-between gap-3 px-3 py-2 rounded-lg border border-vw-signal-warning/40 bg-vw-signal-warning/10 text-xs text-vw-signal-warning">
                        <span>{t('syncPermissionMissing', { origin: originPattern })}</span>
                        <button
                            type="button"
                            onClick={grantPermission}
                            className="flex-shrink-0 px-2.5 py-1 bg-vw-gold text-vw-console-bg rounded font-medium hover:bg-[#C69431] flex items-center gap-1"
                        >
                            <ShieldCheck className="w-3.5 h-3.5" />
                            {t('syncGrantPermission')}
                        </button>
                    </div>
                )}

                {connResult && (
                    <div className={`flex items-start gap-2 px-3 py-2 rounded-lg border text-xs ${
                        connResult.ok
                            ? 'border-vw-signal-online/40 bg-vw-signal-online/10 text-vw-signal-online'
                            : 'border-vw-signal-alert/40 bg-vw-signal-alert/10 text-vw-signal-alert'
                    }`}>
                        {connResult.ok
                            ? <Check className="w-4 h-4 flex-shrink-0 mt-px" />
                            : <AlertCircle className="w-4 h-4 flex-shrink-0 mt-px" />}
                        <span>{connResult.text}</span>
                    </div>
                )}

                {syncStatus && (syncStatus.state === 'ok' || syncStatus.state === 'error') && (
                    <p className={`text-[11px] ${syncStatus.state === 'error' ? 'text-vw-signal-alert' : 'text-vw-console-text-secondary'}`}>
                        {syncStatus.state === 'error'
                            ? syncStatus.error
                            : syncStatus.foreign > 0
                                ? t('syncLastResultWithForeign', {
                                    pushed: String(syncStatus.pushed),
                                    pulled: String(syncStatus.pulled),
                                    foreign: String(syncStatus.foreign),
                                })
                                : t('syncLastResult', {
                                    pushed: String(syncStatus.pushed),
                                    pulled: String(syncStatus.pulled),
                                })}
                    </p>
                )}

                <div className="flex flex-wrap gap-2 pt-1">
                    <button
                        type="button"
                        onClick={saveAndTest}
                        disabled={testing || !url.trim()}
                        className="flex-1 py-2 px-3 bg-vw-gold text-vw-console-bg rounded-lg text-xs font-medium hover:bg-[#C69431] disabled:opacity-50 flex items-center justify-center gap-1.5"
                    >
                        {testing && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                        {t('syncSaveAndTest')}
                    </button>
                    <button
                        type="button"
                        onClick={onSync}
                        disabled={syncing}
                        className="py-2 px-3 bg-vw-console-surface border border-vw-console-border rounded-lg text-xs text-white hover:border-vw-gold/40 disabled:opacity-50 flex items-center justify-center gap-1.5"
                    >
                        <RefreshCw className={`w-3.5 h-3.5 ${syncing ? 'animate-spin' : ''}`} />
                        {t('syncNowAction')}
                    </button>
                </div>
            </div>
        </div>
    );
}
