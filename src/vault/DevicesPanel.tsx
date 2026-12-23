import React, { useCallback, useEffect, useState } from 'react';
import { Monitor, Loader2, RefreshCw, AlertCircle, Shield } from 'lucide-react';
import type { WardenDevicesResponse } from '../api/warden';
import { t } from '../i18n/strings';

function formatLastSeen(iso: string | null): string {
    if (!iso) return '—';
    const date = new Date(iso);
    if (Number.isNaN(date.getTime())) return iso;
    return date.toLocaleString();
}

/**
 * Tailnet devices observed by vault-warden for this Tailscale identity.
 *
 * Devices authenticate via Tailscale whois automatically, so there is no manual
 * device-registration flow — any device on the tailnet running the extension or
 * opening https://warden.vaultwares.ca appears here after its first request.
 */
export function DevicesPanel({ onOpenSettings }: { onOpenSettings: () => void }) {
    const [data, setData] = useState<WardenDevicesResponse | null>(null);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState('');

    const load = useCallback(async () => {
        setLoading(true);
        setError('');
        const resp = await chrome.runtime.sendMessage({ type: 'GET_DEVICES' }) as {
            success: boolean;
            data?: WardenDevicesResponse;
            error?: string;
        };
        setLoading(false);
        if (resp?.success && resp.data) {
            setData(resp.data);
        } else {
            setError(resp?.error ?? t('devicesLoadFailed'));
        }
    }, []);

    useEffect(() => {
        void load();
    }, [load]);

    const devices = data?.devices ?? [];

    return (
        <div className="max-w-xl space-y-5">
            <div className="flex items-center justify-between gap-3">
                <div>
                    <h1 className="text-2xl font-bold text-white">{t('vaultNavDevices')}</h1>
                    {data?.login && (
                        <p className="text-xs text-vw-console-text-secondary mt-1">
                            {t('devicesTailnetSubtitle', { login: data.login })}
                        </p>
                    )}
                </div>
                <button
                    type="button"
                    onClick={load}
                    disabled={loading}
                    className="px-3 py-2 bg-vw-console-surface border border-vw-console-border rounded-lg text-xs text-white hover:border-vw-gold/40 disabled:opacity-50 flex items-center gap-1.5"
                >
                    <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
                    {t('devicesRefresh')}
                </button>
            </div>

            {error && (
                <div className="flex items-start gap-2 px-4 py-3 rounded-lg border border-vw-signal-alert/40 bg-vw-signal-alert/10 text-xs text-vw-signal-alert">
                    <AlertCircle className="w-4 h-4 flex-shrink-0 mt-px" />
                    <span>{error}</span>
                </div>
            )}

            {loading ? (
                <div className="flex items-center gap-2 text-vw-console-text-secondary text-sm">
                    <Loader2 className="w-4 h-4 animate-spin" /> {t('vaultLoadingDevices')}
                </div>
            ) : devices.length === 0 ? (
                <div className="vw-card p-6 text-center">
                    <Monitor className="w-10 h-10 text-vw-console-text-secondary/30 mx-auto mb-2" />
                    <p className="text-sm text-vw-console-text-secondary">{t('vaultNoDevices')}</p>
                </div>
            ) : (
                <div className="space-y-3">
                    {devices.map((dev) => (
                        <div key={dev.node} className="vw-card p-4 flex items-center gap-4">
                            <Monitor className={`w-5 h-5 flex-shrink-0 ${dev.is_current ? 'text-vw-gold' : 'text-vw-console-text-secondary'}`} />
                            <div className="flex-1 min-w-0">
                                <div className="flex items-center gap-2">
                                    <span className="text-sm font-medium text-white truncate">{dev.node}</span>
                                    {dev.is_current && (
                                        <span className="px-2 py-0.5 text-[11px] bg-vw-gold/20 text-vw-gold rounded-full font-medium">
                                            {t('devicesThisDevice')}
                                        </span>
                                    )}
                                </div>
                                <div className="text-xs text-vw-console-text-secondary mt-0.5">
                                    {formatLastSeen(dev.last_seen)} · {t('devicesEventsCount', { n: String(dev.event_count) })}
                                </div>
                            </div>
                            <span className="w-2 h-2 rounded-full vw-led bg-vw-signal-online flex-shrink-0" />
                        </div>
                    ))}
                </div>
            )}

            <div className="vw-card p-5 space-y-2.5">
                <div className="flex items-center gap-2">
                    <Shield className="w-4 h-4 text-vw-gold" />
                    <h2 className="text-sm font-semibold text-white">{t('devicesHowToAddTitle')}</h2>
                </div>
                <p className="text-xs text-vw-console-text-secondary leading-relaxed">
                    {t('devicesHowToAddBody')}
                </p>
                <button
                    type="button"
                    onClick={onOpenSettings}
                    className="text-xs text-vw-gold hover:underline"
                >
                    {t('devicesOpenSettings')}
                </button>
            </div>
        </div>
    );
}
