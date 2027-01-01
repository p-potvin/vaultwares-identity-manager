import React, { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { Pin, Check, Fingerprint } from 'lucide-react';
import type { VaultItem } from '../types';
import { t } from '../i18n/strings';
import { kindOf, subtitleOf } from '../utils/items';
import { cx, ItemIcon } from './parts';

export interface ListSection { key: string; title: string; items: VaultItem[] }

const ROW = 58;
const HEADING = 34;
const OVERSCAN = 6;

type Line = { top: number; height: number } & ({ heading: string; item?: undefined } | { item: VaultItem; heading?: undefined });

/**
 * The item list. Draws only the rows on screen: a vault of a few thousand
 * items otherwise takes visible time to open and to type a search into.
 */
export function ItemList({ sections, selectedId, marked, onSelect, onMark, onEnter, empty }: {
    sections: ListSection[];
    selectedId: string | null;
    marked: ReadonlySet<string>;
    onSelect: (item: VaultItem) => void;
    onMark: (item: VaultItem) => void;
    onEnter?: (item: VaultItem) => void;
    empty: React.ReactNode;
}) {
    const box = useRef<HTMLDivElement>(null);
    const [view, setView] = useState({ top: 0, height: 600 });

    const { lines, total } = useMemo(() => {
        const out: Line[] = [];
        let top = 4;
        for (const section of sections) {
            if (section.items.length === 0) continue;
            if (section.title) { out.push({ heading: section.title, top, height: HEADING }); top += HEADING; }
            for (const item of section.items) { out.push({ item, top, height: ROW }); top += ROW; }
        }
        return { lines: out, total: top + 12 };
    }, [sections]);

    useLayoutEffect(() => {
        const element = box.current;
        if (!element) return;
        const measure = () => setView({ top: element.scrollTop, height: element.clientHeight });
        measure();
        const observer = new ResizeObserver(measure);
        observer.observe(element);
        return () => observer.disconnect();
    }, []);

    // Keep the selected row in sight when the arrow keys move past the edge.
    useEffect(() => {
        const element = box.current;
        const line = lines.find(l => l.item?.id === selectedId);
        if (!element || !line) return;
        if (line.top < element.scrollTop) element.scrollTop = line.top - HEADING;
        else if (line.top + line.height > element.scrollTop + element.clientHeight) element.scrollTop = line.top + line.height - element.clientHeight + 8;
    }, [selectedId]); // eslint-disable-line react-hooks/exhaustive-deps

    const from = view.top - OVERSCAN * ROW;
    const to = view.top + view.height + OVERSCAN * ROW;

    if (lines.length === 0) return <div className="h-full overflow-y-auto">{empty}</div>;
    return (
        <div
            ref={box}
            role="listbox"
            aria-label={t('itemsList')}
            tabIndex={0}
            onScroll={event => setView({ top: event.currentTarget.scrollTop, height: event.currentTarget.clientHeight })}
            className="h-full overflow-y-auto outline-none"
        >
            <div className="relative" style={{ height: total }}>
                {lines.filter(l => l.top + l.height > from && l.top < to).map(line => line.item === undefined ? (
                    <div key={`h:${line.heading}`} className="absolute inset-x-0 px-4 flex items-end pb-1.5 text-[12px] font-medium text-t-dim" style={{ top: line.top, height: line.height }}>
                        {line.heading}
                    </div>
                ) : (
                    <Row key={`${line.item.id}:${line.top}`} item={line.item} top={line.top}
                        selected={line.item.id === selectedId} marked={marked.has(line.item.id)} marking={marked.size > 0}
                        onSelect={onSelect} onMark={onMark} onEnter={onEnter} />
                ))}
            </div>
        </div>
    );
}

const Row = React.memo(function Row({ item, top, selected, marked, marking, onSelect, onMark, onEnter }: {
    item: VaultItem; top: number; selected: boolean; marked: boolean; marking: boolean;
    onSelect: (item: VaultItem) => void; onMark: (item: VaultItem) => void; onEnter?: (item: VaultItem) => void;
}) {
    return (
        <div className="absolute inset-x-0 px-2" style={{ top, height: ROW }}>
            <div
                role="option"
                aria-selected={selected}
                onClick={event => (event.metaKey || event.ctrlKey || marking ? onMark(item) : onSelect(item))}
                onDoubleClick={() => onEnter?.(item)}
                className={cx('h-[54px] flex items-center gap-3 px-2.5 rounded-2xl cursor-pointer', selected || marked ? 'bg-t-selected' : 'hover:bg-t-hover')}
            >
                {marked
                    ? <span className="w-9 h-9 rounded-[11px] bg-t-violet text-t-canvas flex items-center justify-center flex-shrink-0"><Check className="w-5 h-5" /></span>
                    : <ItemIcon item={item} />}
                <span className="flex-1 min-w-0">
                    <span className="block text-[14px] leading-[19px] text-t-ink truncate">{item.metadata.label || t('untitled')}</span>
                    <span className="block text-[12px] leading-[17px] text-t-dim truncate">{subtitleOf(item)}</span>
                </span>
                {kindOf(item) === 'passkey' && <Fingerprint className="w-3.5 h-3.5 text-t-dim flex-shrink-0" />}
                {item.metadata.favorite && <Pin className="w-3.5 h-3.5 text-t-accent flex-shrink-0" aria-label={t('pinned')} />}
            </div>
        </div>
    );
});

