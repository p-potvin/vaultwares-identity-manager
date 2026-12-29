import React, { useCallback, useEffect, useRef, useState } from 'react';
import { ChevronDown, Copy, RefreshCw } from 'lucide-react';
import type { GeneratorOptions, VaultSettings } from '../types';
import { t } from '../i18n/strings';
import { generateWith, generatorOptions, measurePasswordStrength, strengthLabel, strengthTone } from '../utils/password-generator';
import { send } from './bridge';
import { cx, IconButton, PrimaryButton, SecretText, useCopy } from './parts';

export function Switch({ on, onChange, label, hint }: { on: boolean; onChange: (on: boolean) => void; label: string; hint?: string }) {
    return (
        <button type="button" role="switch" aria-checked={on} onClick={() => onChange(!on)} className="w-full flex items-center gap-4 min-h-[44px] py-2 text-left rounded-lg">
            <span className="flex-1 min-w-0">
                <span className="block text-[14px] text-t-ink">{label}</span>
                {hint && <span className="block text-[12px] leading-relaxed text-t-dim">{hint}</span>}
            </span>
            <span aria-hidden className={cx('w-10 h-6 rounded-full p-0.5 flex-shrink-0 transition-colors', on ? 'bg-t-accent-fill' : 'bg-t-raised')}>
                <span className={cx('block w-5 h-5 rounded-full bg-white shadow transition-transform', on && 'translate-x-4')} />
            </span>
        </button>
    );
}

export function Segmented<T extends string>({ value, options, onChange, label }: { value: T; options: { value: T; label: string }[]; onChange: (value: T) => void; label: string }) {
    return (
        <div role="radiogroup" aria-label={label} className="flex rounded-full bg-t-raised p-1">
            {options.map(option => (
                <button key={option.value} type="button" role="radio" aria-checked={value === option.value} onClick={() => onChange(option.value)}
                    className={cx('flex-1 min-h-[30px] px-3 rounded-full text-[13px]', value === option.value ? 'bg-t-panel text-t-ink font-medium shadow-sm' : 'text-t-dim hover:text-t-ink')}>
                    {option.label}
                </button>
            ))}
        </div>
    );
}

function Slider({ label, value, min, max, onChange }: { label: string; value: number; min: number; max: number; onChange: (value: number) => void }) {
    return (
        <label className="flex items-center gap-4 min-h-[44px]">
            <span className="text-[14px] text-t-ink whitespace-nowrap">{label}</span>
            <input type="range" min={min} max={max} value={value} onChange={event => onChange(Number(event.target.value))} className="vw-range flex-1 min-w-0" style={{ '--at': `${((value - min) / (max - min)) * 100}%` } as React.CSSProperties} />
            <output className="w-8 text-right text-[14px] tabular-nums text-t-ink">{value}</output>
        </label>
    );
}

/** The generator, on its own or inside the editor (`onUse`). Remembers how it was last set. */
export function Generator({ settings, onSettings, onUse, history = false }: {
    settings: VaultSettings | null;
    onSettings: (change: Partial<VaultSettings>) => void;
    onUse?: (password: string) => void;
    history?: boolean;
}) {
    const [options, setOptions] = useState<GeneratorOptions>(() => generatorOptions(settings));
    const [password, setPassword] = useState('');
    const [past, setPast] = useState<{ password: string; at: string }[] | null>(null);
    const copy = useCopy();
    const saveTimer = useRef<ReturnType<typeof setTimeout>>();

    const generate = useCallback(async (from: GeneratorOptions) => setPassword(await generateWith(from)), []);
    useEffect(() => { void generate(options); }, []); // eslint-disable-line react-hooks/exhaustive-deps

    const change = (next: GeneratorOptions) => {
        setOptions(next);
        void generate(next);
        clearTimeout(saveTimer.current);
        saveTimer.current = setTimeout(() => onSettings({ generator: next }), 400);
    };
    const random = (part: Partial<GeneratorOptions['random']>) => {
        const next = { ...options.random, ...part };
        // Turning the last kind of character off would leave nothing to draw from.
        if (!next.uppercase && !next.lowercase && !next.numbers && !next.symbols) return;
        change({ ...options, random: next });
    };
    const memorable = (part: Partial<GeneratorOptions['memorable']>) => change({ ...options, memorable: { ...options.memorable, ...part } });

    const take = () => {
        void send('REMEMBER_GENERATED_PASSWORD', { password });
        if (onUse) onUse(password); else copy(password, t('fieldPassword'));
    };
    const togglePast = async () => {
        if (past) { setPast(null); return; }
        setPast((await send<{ password: string; at: string }[]>('GET_GENERATED_PASSWORDS')).data ?? []);
    };

    const score = measurePasswordStrength(password);
    const tone = strengthTone(score);

    return (
        <div className="flex flex-col gap-3">
            <Segmented label={t('genKind')} value={options.mode} onChange={mode => change({ ...options, mode })} options={[
                { value: 'random', label: t('genRandom') }, { value: 'memorable', label: t('genMemorable') }, { value: 'token', label: t('genToken') },
            ]} />
            <div className="rounded-[18px] bg-t-panel border border-t-line p-4">
                <div className="flex items-start gap-2">
                    <p className="flex-1 min-w-0 min-h-[52px] text-[17px] leading-[26px] text-t-ink select-all" aria-live="polite"><SecretText text={password} /></p>
                    <IconButton label={t('popupRegenerate')} onClick={() => void generate(options)}><RefreshCw className="w-[18px] h-[18px]" /></IconButton>
                </div>
                <div className="mt-2 flex items-center gap-3">
                    <span className="flex-1 flex gap-1" aria-hidden>
                        {[0, 1, 2, 3].map(step => <span key={step} className="h-1 flex-1 rounded-full" style={{ background: step < Math.max(score, 1) ? `var(--vw-${tone})` : 'var(--vw-raised)' }} />)}
                    </span>
                    <span className="text-[12px] font-medium" style={{ color: `var(--vw-${tone})` }}>{strengthLabel(score)}</span>
                </div>
            </div>
            <PrimaryButton type="button" onClick={take}>{onUse ? t('usePassword') : <><Copy className="w-4 h-4" />{t('popupCopyPassword')}</>}</PrimaryButton>
            <div className="px-1">
                {options.mode === 'random' && (
                    <>
                        <Slider label={t('genLengthShort')} value={options.random.length} min={8} max={64} onChange={length => random({ length })} />
                        <Switch label={t('genUppercase')} on={options.random.uppercase} onChange={uppercase => random({ uppercase })} />
                        <Switch label={t('genLowercase')} on={options.random.lowercase} onChange={lowercase => random({ lowercase })} />
                        <Switch label={t('genNumbers')} on={options.random.numbers} onChange={numbers => random({ numbers })} />
                        <Switch label={t('genSymbols')} on={options.random.symbols} onChange={symbols => random({ symbols })} />
                        {options.random.symbols && <Switch label={t('genStandardOnly')} on={options.random.standardSymbolsOnly} onChange={standardSymbolsOnly => random({ standardSymbolsOnly })} />}
                    </>
                )}
                {options.mode === 'memorable' && (
                    <>
                        <Slider label={t('genWords')} value={options.memorable.wordCount} min={3} max={10} onChange={wordCount => memorable({ wordCount })} />
                        <Switch label={t('genCapitalize')} on={options.memorable.capitalize} onChange={capitalize => memorable({ capitalize })} />
                        <Switch label={t('genAddNumber')} on={options.memorable.suffixType !== 'none'} onChange={on => memorable(on ? { suffixType: 'numeric', suffixLength: options.memorable.suffixLength || 3 } : { suffixType: 'none' })} />
                        <label className="flex items-center gap-4 min-h-[44px]">
                            <span className="flex-1 text-[14px] text-t-ink">{t('genSeparator')}</span>
                            <select value={options.memorable.delimiter} onChange={event => memorable({ delimiter: event.target.value })} className="h-9 rounded-xl bg-t-raised text-t-ink text-[13px] px-3">
                                {[...new Set(['-', ' ', '.', ',', '_', options.memorable.delimiter])].map(mark => (
                                    <option key={mark} value={mark}>{mark === '-' ? t('genHyphen') : mark === ' ' ? t('genSpace') : mark === '.' ? t('genPeriod') : mark === ',' ? t('genComma') : mark === '_' ? t('genUnderscore') : mark || t('genNothing')}</option>
                                ))}
                            </select>
                        </label>
                    </>
                )}
                {options.mode === 'token' && <p className="py-2 text-[13px] leading-relaxed text-t-dim">{t('genTokenInfo')}</p>}
            </div>
            {history && (
                <div>
                    <button onClick={() => void togglePast()} aria-expanded={!!past} className="flex items-center gap-2 px-1 min-h-[36px] text-[13px] text-t-dim hover:text-t-ink rounded-lg">
                        <ChevronDown className={cx('w-4 h-4', past && 'rotate-180')} />{t('genHistory')}
                    </button>
                    {past && (past.length === 0 ? <p className="px-1 py-1 text-[13px] text-t-dim">{t('genHistoryEmpty')}</p> : (
                        <ul className="rounded-[18px] bg-t-panel border border-t-line divide-y divide-t-line overflow-hidden">
                            {past.map((entry, index) => (
                                <li key={index}><button onClick={() => copy(entry.password, t('fieldPassword'))} className="w-full flex items-center gap-3 px-4 py-2.5 text-left hover:bg-t-hover">
                                    <span className="flex-1 min-w-0 text-[13px] text-t-ink"><SecretText text={entry.password} /></span>
                                    <span className="text-[12px] text-t-dim whitespace-nowrap">{new Date(entry.at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}</span>
                                </button></li>
                            ))}
                        </ul>
                    ))}
                </div>
            )}
        </div>
    );
}
