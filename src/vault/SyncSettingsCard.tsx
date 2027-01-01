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
        <div className="vw-card p-5">
            <div className="flex items-center gap-2 mb-1">
                <Server className="w-4 h-4 text-t-accent" />
                <h3 className="text-sm font-semibold text-t-ink">{t('syncSettingsTitle')}</h3>
            </div>
            <p className="text-xs text-t-dim mb-4">{t('syncSettingsSubtitle')}</p>

            <div className="space-y-3">
                <div>
                    <div className="flex items-center justify-between mb-1.5">
                        <label className="block text-xs font-medium text-t-dim">
                            {t('syncServerUrlLabel')}
                        </label>
                        {url !== DEFAULT_SETTINGS.syncServerUrl && (
                            <button
                                type="button"
                                onClick={() => setUrl(DEFAULT_SETTINGS.syncServerUrl)}
                                className="text-[12px] text-t-accent hover:underline"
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
                        className="w-full px-3 py-2 bg-t-surface border border-t-line rounded-xl text-sm text-t-ink font-mono focus:outline-none focus:border-t-accent"
                    />
                    <p className="text-[12px] text-t-dim mt-1">
                        {t('syncServerUrlHint', { url: DEFAULT_SETTINGS.syncServerUrl })}
                    </p>
                </div>

                {hasPermission === false && originPattern && (
                    <div className="flex items-center justify-between gap-3 px-3 py-2 rounded-xl border border-t-line bg-t-raised text-xs text-t-warning">
                        <span>{t('syncPermissionMissing', { origin: originPattern })}</span>
                        <button
                            type="button"
                            onClick={grantPermission}
                            className="flex-shrink-0 px-2.5 py-1 bg-t-accent-fill text-t-on-accent rounded font-medium hover:brightness-105 flex items-center gap-1"
                        >
                            <ShieldCheck className="w-3.5 h-3.5" />
                            {t('syncGrantPermission')}
                        </button>
                    </div>
                )}

                {connResult && (
                    <div className={`flex items-start gap-2 px-3 py-2 rounded-xl border text-xs ${
                        connResult.ok
                            ? 'border-t-line bg-t-raised text-t-online'
                            : 'border-t-line bg-t-raised text-t-alert'
                    }`}>
                        {connResult.ok
                            ? <Check className="w-4 h-4 flex-shrink-0 mt-px" />
                            : <AlertCircle className="w-4 h-4 flex-shrink-0 mt-px" />}
                        <span>{connResult.text}</span>
                    </div>
                )}

                {syncStatus && (syncStatus.state === 'ok' || syncStatus.state === 'error') && (
                    <p className={`text-[12px] ${syncStatus.state === 'error' ? 'text-t-alert' : 'text-t-dim'}`}>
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
                        className="flex-1 py-2 px-3 bg-t-accent-fill text-t-on-accent rounded-xl text-xs font-medium hover:brightness-105 disabled:opacity-50 flex items-center justify-center gap-1.5"
                    >
                        {testing && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                        {t('syncSaveAndTest')}
                    </button>
                    <button
                        type="button"
                        onClick={onSync}
                        disabled={syncing}
                        className="py-2 px-3 bg-t-surface border border-t-line rounded-xl text-xs text-t-ink hover:border-t-accent disabled:opacity-50 flex items-center justify-center gap-1.5"
                    >
                        <RefreshCw className={`w-3.5 h-3.5 ${syncing ? 'animate-spin' : ''}`} />
                        {t('syncNowAction')}
                    </button>
                </div>
            </div>
        </div>
    );
}
