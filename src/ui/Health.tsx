import React, { useMemo, useState } from 'react';
import { ArrowLeft, ChevronRight, Clock, Copy, ShieldAlert, ShieldCheck } from 'lucide-react';
import type { VaultItem } from '../types';
import { t } from '../i18n/strings';
import { checkHealth, subtitleOf } from '../utils/items';
import { cx, Empty, IconButton, ItemIcon } from './parts';

type Topic = 'weak' | 'reused' | 'missing';

/** Weak and reused passwords and sites without a second step, worked out here on the device. */
export function Health({ items, onOpen }: { items: VaultItem[]; onOpen: (item: VaultItem) => void }) {
    const report = useMemo(() => checkHealth(items), [items]);
    const [topic, setTopic] = useState<Topic | null>(null);
    const reusedCount = report.reused.reduce((sum, group) => sum + group.length, 0);
    const topics: { key: Topic; title: string; body: string; count: number; icon: React.ReactNode }[] = [
        { key: 'weak', title: t('healthWeak'), body: t('healthWeakBody'), count: report.weak.length, icon: <ShieldAlert /> },
        { key: 'reused', title: t('healthReused'), body: t('healthReusedBody'), count: reusedCount, icon: <Copy /> },
        { key: 'missing', title: t('healthMissing'), body: t('healthMissingBody'), count: report.missingTotp.length, icon: <Clock /> },
    ];
    const row = (item: VaultItem) => (
        <button key={item.id} onClick={() => onOpen(item)} className="w-full flex items-center gap-3 px-4 py-2.5 text-left hover:bg-t-hover">
            <ItemIcon item={item} />
            <span className="flex-1 min-w-0"><span className="block text-[14px] text-t-ink truncate">{item.metadata.label}</span><span className="block text-[12px] text-t-dim truncate">{subtitleOf(item)}</span></span>
            <ChevronRight className="w-4 h-4 text-t-dim" />
        </button>
    );
    const group = (list: VaultItem[], key: string) => <div key={key} className="rounded-[18px] bg-t-panel border border-t-line divide-y divide-t-line overflow-hidden">{list.map(row)}</div>;
    const current = topics.find(entry => entry.key === topic);

    return (
        <div className="h-full overflow-y-auto">
            <div className="mx-auto max-w-[640px] px-5 py-6 flex flex-col gap-3">
                {current ? (
                    <>
                        <div className="flex items-center gap-2 -ml-2"><IconButton label={t('actionBack')} onClick={() => setTopic(null)}><ArrowLeft className="w-5 h-5" /></IconButton><h1 className="text-[20px] font-semibold text-t-ink">{current.title}</h1></div>
                        <p className="text-[13px] leading-relaxed text-t-dim pb-1">{current.body}</p>
                        {current.count === 0 ? <Empty icon={<ShieldCheck />} title={t('healthAllGood')} />
                            : topic === 'reused' ? report.reused.map((list, index) => (
                                <div key={index} className="flex flex-col gap-1.5"><h2 className="px-1 pt-2 text-[12px] text-t-dim">{t('sharedBy', { n: String(list.length) })}</h2>{group(list, String(index))}</div>
                            )) : group(topic === 'weak' ? report.weak : report.missingTotp, 'all')}
                    </>
                ) : (
                    <>
                        <h1 className="text-[22px] font-semibold text-t-ink">{t('healthTitle')}</h1>
                        <p className="text-[13px] leading-relaxed text-t-dim pb-2">{t('healthIntro')}</p>
                        {topics.map(entry => (
                            <button key={entry.key} onClick={() => setTopic(entry.key)} className="flex items-center gap-4 rounded-[18px] bg-t-panel border border-t-line px-4 py-4 text-left hover:brightness-105">
                                <span className={cx('[&>svg]:w-6 [&>svg]:h-6', entry.count === 0 ? 'text-t-online' : entry.key === 'missing' ? 'text-t-relay' : 'text-t-warning')}>{entry.count === 0 ? <ShieldCheck /> : entry.icon}</span>
                                <span className="flex-1 min-w-0"><span className="block text-[15px] font-medium text-t-ink">{entry.title}</span><span className="block text-[12px] leading-relaxed text-t-dim">{entry.body}</span></span>
                                <span className="text-[18px] font-semibold tabular-nums text-t-ink">{entry.count}</span>
                                <ChevronRight className="w-4 h-4 text-t-dim" />
                            </button>
                        ))}
                    </>
                )}
            </div>
        </div>
    );
}
