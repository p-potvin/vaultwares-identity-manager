import React, { useEffect, useMemo, useRef, useState } from 'react';
import { ChevronDown, Eye, EyeOff, Folder, Plus, Trash2, Wand2, X } from 'lucide-react';
import type {
    AddressItem, CardItem, CustomField, ItemType, LoginItem, NoteItem, TotpItem, VaultItem, VaultItemData, VaultItemMetadata, VaultSettings,
} from '../types';
import { t } from '../i18n/strings';
import { getHost, normalizeStoredUrl } from '../utils/domain';
import { folderOf, kindOf, withFolder } from '../utils/items';
import { measurePasswordStrength, strengthLabel, strengthTone } from '../utils/password-generator';
import { readTotp, parseTotpUri } from '../utils/totp';
import { send } from './bridge';
import { Generator } from './Generator';
import { cx, Dialog, IconButton, MenuButton, PrimaryButton, SoftButton, TYPE_ICON, TYPE_NAME, useToast } from './parts';

type EditorKind = Exclude<ItemType, 'passkey'>;

/** Everything on the form, for every type at once; only the relevant part is written back. */
interface Draft {
    kind: EditorKind;
    itemId: string | null;
    label: string;
    folder: string;
    email: string; username: string; password: string; totpSecret: string; sites: string[]; notes: string;
    holderName: string; cardNumber: string; expiry: string; cvv: string;
    fullName: string; street: string; city: string; state: string; zipCode: string; country: string; phone: string;
    issuer: string; account: string; secret: string;
    customFields: CustomField[];
}

export interface EditorStart { kind: EditorKind; item?: VaultItem; url?: string; folder?: string; password?: string }

const DRAFT_KEY = 'vw_draft';

function startDraft({ kind, item, url, folder, password }: EditorStart): Draft {
    const data = (item?.data ?? {}) as Partial<LoginItem & CardItem & AddressItem & TotpItem & NoteItem>;
    const host = url ? getHost(url) : '';
    const sites = [data.url || (kind === 'login' ? item?.metadata.domain : '') || host, ...(data.urls ?? [])].filter(Boolean) as string[];
    const site = host.split('.')[0] ?? '';
    return {
        kind,
        itemId: item?.id ?? null,
        label: item?.metadata.label ?? (site ? site[0].toUpperCase() + site.slice(1) : ''),
        folder: item ? folderOf(item) : folder ?? '',
        email: data.email ?? '',
        username: data.username ?? '',
        password: data.password ?? password ?? '',
        totpSecret: data.totpSecret ?? '',
        sites: sites.length > 0 ? sites : [''],
        notes: (kind === 'note' && item?.itemType === 'note' ? data.text : data.notes) ?? '',
        holderName: data.holderName ?? '',
        cardNumber: data.cardNumber ?? '',
        expiry: data.expiryMonth || data.expiryYear
            ? `${data.expiryMonth ? data.expiryMonth.padStart(2, '0') : ''}/${(data.expiryYear ?? '').slice(-2)}`
            : '',
        cvv: data.cvv ?? '',
        fullName: data.fullName ?? '',
        street: data.street ?? '',
        city: data.city ?? '',
        state: data.state ?? '',
        zipCode: data.zipCode ?? '',
        country: data.country ?? '',
        phone: data.phone ?? '',
        issuer: data.issuer ?? '',
        account: kind === 'totp' ? data.label ?? '' : '',
        secret: data.secret ?? '',
        customFields: data.customFields ?? [],
    };
}

const orNothing = (text: string): string | undefined => text.trim() || undefined;

/** The draft as an item, keeping anything on the original this form does not know about. */
function finishDraft(draft: Draft, original?: VaultItem): { itemType: ItemType; data: VaultItemData; metadata: VaultItemMetadata } {
    const base = (original?.data ?? {}) as Record<string, unknown>;
    const customFields = draft.customFields.filter(field => field.name.trim() || field.value.trim());
    const extras = { customFields: customFields.length > 0 ? customFields : undefined };
    let metadata: VaultItemMetadata = { tags: [], favorite: false, ...original?.metadata, label: draft.label.trim() };
    metadata = withFolder(metadata, draft.folder);
    let itemType: ItemType = original?.itemType ?? draft.kind;
    let data: Record<string, unknown>;

    switch (draft.kind) {
        case 'login': {
            const sites = [...new Set(draft.sites.map(site => site.trim()).filter(Boolean).map(normalizeStoredUrl))];
            data = {
                ...base,
                url: sites[0] ?? '',
                urls: sites.length > 1 ? sites.slice(1) : undefined,
                email: orNothing(draft.email),
                username: draft.username.trim(),
                password: draft.password,
                totpSecret: orNothing(draft.totpSecret),
                notes: orNothing(draft.notes),
            };
            if (sites.length === 0) { const { domain: _d, url: _u, urls: _s, ...rest } = metadata; metadata = rest; }
            if (!metadata.label) metadata.label = getHost(sites[0] ?? '');
            break;
        }
        case 'note': {
            // Older versions kept notes in a login; saving one makes it a real
            // note, so emptying its text does not turn it back into a login.
            itemType = 'note';
            data = { ...(original?.itemType === 'note' ? base : {}), text: draft.notes };
            if (!metadata.label) metadata.label = draft.notes.trim().split('\n')[0].slice(0, 60);
            break;
        }
        case 'card': {
            const [month = '', year = ''] = draft.expiry.split('/').map(part => part.trim());
            data = {
                ...base,
                holderName: draft.holderName.trim(),
                cardNumber: draft.cardNumber.replace(/\D/g, ''),
                expiryMonth: month ? month.padStart(2, '0') : '',
                expiryYear: year.length === 2 ? `20${year}` : year,
                cvv: draft.cvv.trim(),
                notes: orNothing(draft.notes),
            };
            break;
        }
        case 'address':
            data = {
                ...base,
                fullName: draft.fullName.trim(), street: draft.street.trim(), city: draft.city.trim(), state: draft.state.trim(),
                zipCode: draft.zipCode.trim(), country: draft.country.trim(), phone: orNothing(draft.phone),
            };
            break;
        default: {
            const read = readTotp(draft.secret);
            const isAddress = /^otpauth:/i.test(draft.secret.trim());
            data = {
                ...{ digits: 6, period: 30, algorithm: 'SHA1' },
                ...base,
                // Pasting a whole otpauth:// address sets everything it names.
                ...(read && isAddress ? read : { secret: draft.secret.replace(/\s/g, '') }),
                issuer: orNothing(draft.issuer),
                label: draft.account.trim(),
            };
            itemType = 'totp';
        }
    }
    data = { ...data, ...extras };
    for (const key of Object.keys(data)) if (data[key] === undefined) delete data[key];
    if (!metadata.label) metadata.label = TYPE_NAME(draft.kind);
    return { itemType, data: data as unknown as VaultItemData, metadata };
}

/* ---------------------------------------------------------------- inputs */

function Block({ children }: { children: React.ReactNode }) {
    return <div className="rounded-[18px] bg-t-panel border border-t-line divide-y divide-t-line">{children}</div>;
}

function Input({ label, value, onChange, mono, trailing, below, error, ...rest }: {
    label: string; value: string; onChange: (value: string) => void; mono?: boolean; trailing?: React.ReactNode; below?: React.ReactNode; error?: string;
} & Omit<React.InputHTMLAttributes<HTMLInputElement>, 'value' | 'onChange'>) {
    return (
        <div className="px-4 py-2.5 focus-within:bg-t-hover first:rounded-t-[18px] last:rounded-b-[18px]">
            <div className="flex items-center gap-2">
                <label className="flex-1 min-w-0 cursor-text">
                    <span className={cx('block text-[12px] leading-[17px]', error ? 'text-t-alert' : 'text-t-dim')}>{error || label}</span>
                    <input {...rest} aria-label={label} value={value} onChange={event => onChange(event.target.value)} spellCheck={false} autoComplete="off"
                        className={cx('w-full bg-transparent text-[14px] leading-[22px] text-t-ink outline-none placeholder:text-t-dim placeholder:opacity-60', mono && 'font-mono')} />
                </label>
                {trailing}
            </div>
            {below}
        </div>
    );
}

function TextArea({ label, value, onChange, minRows = 3 }: { label: string; value: string; onChange: (value: string) => void; minRows?: number }) {
    const box = useRef<HTMLTextAreaElement>(null);
    useEffect(() => {
        const element = box.current;
        if (!element) return;
        element.style.height = 'auto';
        element.style.height = `${element.scrollHeight}px`;
    }, [value]);
    return (
        <label className="block px-4 py-2.5 cursor-text focus-within:bg-t-hover rounded-[18px]">
            <span className="block text-[12px] leading-[17px] text-t-dim">{label}</span>
            <textarea ref={box} rows={minRows} aria-label={label} value={value} onChange={event => onChange(event.target.value)}
                className="w-full resize-none bg-transparent text-[14px] leading-[22px] text-t-ink outline-none" />
        </label>
    );
}

const spacedCard = (digits: string): string => digits.replace(/\D/g, '').slice(0, 19).replace(/(.{4})(?=.)/g, '$1 ');
const spacedExpiry = (text: string): string => {
    const digits = text.replace(/\D/g, '').slice(0, 4);
    return digits.length > 2 ? `${digits.slice(0, 2)}/${digits.slice(2)}` : digits;
};

/* ---------------------------------------------------------------- editor */

export function ItemEditor({ start, folders, identifiers, settings, onSettings, onDone, onCancel }: {
    start: EditorStart;
    folders: string[];
    /** Emails and usernames already in the vault, most used first. */
    identifiers: string[];
    settings: VaultSettings | null;
    onSettings: (change: Partial<VaultSettings>) => void;
    onDone: (item: VaultItem) => void;
    onCancel: () => void;
}) {
    const initial = useMemo(() => startDraft(start), []); // eslint-disable-line react-hooks/exhaustive-deps
    const [draft, setDraft] = useState<Draft>(initial);
    const [showPassword, setShowPassword] = useState(!start.item);
    const [generating, setGenerating] = useState(false);
    const [saving, setSaving] = useState(false);
    const [leaving, setLeaving] = useState(false);
    const toast = useToast();
    const title = useRef<HTMLInputElement>(null);
    const set = (change: Partial<Draft>) => setDraft(current => ({ ...current, ...change }));
    const dirty = JSON.stringify(draft) !== JSON.stringify(initial);

    /*
     * The popup closes the moment you click the page to look something up. What
     * was typed is kept (in memory, never on disk) and is back on reopening.
     */
    const restored = useRef(false);
    useEffect(() => {
        void chrome.storage.session.get(DRAFT_KEY).then(stored => {
            const saved = stored[DRAFT_KEY] as Draft | undefined;
            if (saved && saved.kind === draft.kind && saved.itemId === draft.itemId) setDraft(saved);
            restored.current = true;
        });
        if (!start.item) title.current?.focus();
    }, []); // eslint-disable-line react-hooks/exhaustive-deps
    useEffect(() => { if (restored.current && dirty) void chrome.storage.session.set({ [DRAFT_KEY]: draft }); }, [draft, dirty]);
    const forget = () => chrome.storage.session.remove(DRAFT_KEY);

    const badTotp = !!draft.totpSecret.trim() && !readTotp(draft.totpSecret);
    const badSecret = draft.kind === 'totp' && !!draft.secret.trim() && !readTotp(draft.secret);
    const complete = draft.kind === 'login' ? !!(draft.label.trim() || draft.sites.some(site => site.trim()))
        : draft.kind === 'note' ? !!(draft.label.trim() || draft.notes.trim())
        : draft.kind === 'totp' ? !!draft.secret.trim() && !badSecret : !!(draft.label.trim() || draft.cardNumber || draft.fullName);

    const save = async () => {
        if (!complete || saving) return;
        setSaving(true);
        const { itemType, data, metadata } = finishDraft(draft, start.item);
        const reply = start.item
            ? await send<VaultItem>('UPDATE_ITEM', { id: start.item.id, itemType, data, metadata })
            : await send<VaultItem>('CREATE_ITEM', { itemType, data, metadata });
        setSaving(false);
        if (!reply.success || !reply.data) { toast(reply.error ?? t('popupCouldNotSave'), { bad: true }); return; }
        await forget();
        toast(start.item ? t('changesSaved') : t('itemCreated'));
        onDone(reply.data);
    };
    const leave = () => { if (dirty) setLeaving(true); else { void forget(); onCancel(); } };

    const score = measurePasswordStrength(draft.password);
    const suggestions = (query: string, email: boolean) => identifiers
        .filter(value => (!email || value.includes('@')) && value !== query && value.toLowerCase().includes(query.trim().toLowerCase())).slice(0, 4);

    const Glyph = TYPE_ICON[draft.kind];
    return (
        <form className="h-full flex flex-col" onSubmit={event => { event.preventDefault(); void save(); }}
            onKeyDown={event => {
                if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 's') { event.preventDefault(); void save(); }
                if (event.key === 'Escape') { event.preventDefault(); event.stopPropagation(); leave(); }
            }}>
            <div className="flex items-center gap-2 px-3 h-14 flex-shrink-0">
                <IconButton type="button" label={t('actionCancel')} onClick={leave}><X className="w-5 h-5" /></IconButton>
                <span className="flex-1 text-[13px] text-t-dim flex items-center gap-2 min-w-0"><Glyph className="w-4 h-4 flex-shrink-0" /><span className="truncate">{start.item ? t('editType', { type: TYPE_NAME(draft.kind) }) : t('newType', { type: TYPE_NAME(draft.kind) })}</span></span>
                <MenuButton label={t('fieldFolder')} trigger={() => (
                    <button type="button" className="flex items-center gap-1.5 min-h-[36px] px-3 rounded-full text-[13px] text-t-dim hover:bg-t-hover max-w-[150px]"><Folder className="w-4 h-4 flex-shrink-0" /><span className="truncate">{draft.folder || t('noFolder')}</span><ChevronDown className="w-3.5 h-3.5 flex-shrink-0" /></button>
                )} entries={[
                    { label: t('noFolder'), checked: !draft.folder, onSelect: () => set({ folder: '' }) },
                    ...folders.map(name => ({ label: name, icon: <Folder />, checked: draft.folder === name, onSelect: () => set({ folder: name }) })),
                ]} />
                <PrimaryButton type="submit" busy={saving} disabled={!complete || (!!start.item && !dirty)}>{t('actionSave')}</PrimaryButton>
            </div>
            <div className="flex-1 overflow-y-auto px-4 pb-6">
                <div className="mx-auto max-w-[640px] flex flex-col gap-3">
                    <input ref={title} aria-label={t('fieldTitle')} value={draft.label} onChange={event => set({ label: event.target.value })} placeholder={t('fieldTitle')}
                        className="w-full bg-transparent px-1 py-1.5 text-[22px] font-semibold text-t-ink outline-none placeholder:text-t-dim placeholder:opacity-60" />

                    {draft.kind === 'login' && (
                        <>
                            <Block>
                                <Input label={t('fieldEmail')} type="email" value={draft.email} onChange={email => set({ email })} below={<Suggest values={!draft.email || dirty ? suggestions(draft.email, true) : []} show={!start.item || draft.email !== initial.email} onPick={email => set({ email })} />} />
                                <Input label={t('fieldUsername')} value={draft.username} onChange={username => set({ username })} />
                                <Input label={t('fieldPassword')} mono type={showPassword ? 'text' : 'password'} value={draft.password} onChange={password => set({ password })}
                                    trailing={<>
                                        <IconButton type="button" label={showPassword ? t('popupHidePassword') : t('popupShowPassword')} onClick={() => setShowPassword(!showPassword)}>{showPassword ? <EyeOff className="w-[18px] h-[18px]" /> : <Eye className="w-[18px] h-[18px]" />}</IconButton>
                                        <IconButton type="button" label={t('generatePassword')} active={generating} onClick={() => setGenerating(!generating)}><Wand2 className="w-[18px] h-[18px]" /></IconButton>
                                    </>}
                                    below={draft.password && !generating && <p className="mt-0.5 text-[12px]" style={{ color: `var(--vw-${strengthTone(score)})` }}>{strengthLabel(score)}</p>} />
                                <Input label={t('fieldTotpSecret')} error={badTotp ? t('totpUnreadable') : undefined} mono value={draft.totpSecret} onChange={totpSecret => set({ totpSecret })} placeholder={t('totpHint')} />
                            </Block>
                            {generating && (
                                <div className="rounded-[20px] border border-t-line p-3"><Generator settings={settings} onSettings={onSettings} onUse={password => { set({ password }); setShowPassword(true); setGenerating(false); }} /></div>
                            )}
                            <Block>
                                {draft.sites.map((site, index) => (
                                    <Input key={index} label={index === 0 ? t('fieldWebsite') : t('fieldOtherWebsite')} value={site} placeholder="example.com"
                                        onChange={value => set({ sites: draft.sites.map((other, at) => (at === index ? value : other)) })}
                                        trailing={draft.sites.length > 1 && <IconButton type="button" label={t('removeWebsite')} onClick={() => set({ sites: draft.sites.filter((_, at) => at !== index) })}><X className="w-4 h-4" /></IconButton>} />
                                ))}
                                <button type="button" onClick={() => set({ sites: [...draft.sites, ''] })} className="w-full flex items-center gap-2 px-4 min-h-[42px] text-[13px] text-t-accent hover:bg-t-hover rounded-b-[18px]"><Plus className="w-4 h-4" />{t('addWebsite')}</button>
                            </Block>
                        </>
                    )}
                    {draft.kind === 'card' && (
                        <Block>
                            <Input label={t('fieldCardholder')} value={draft.holderName} onChange={holderName => set({ holderName })} />
                            <Input label={t('fieldCardNumber')} mono inputMode="numeric" value={spacedCard(draft.cardNumber)} onChange={value => set({ cardNumber: value.replace(/\D/g, '') })} placeholder="1234 1234 1234 1234" />
                            <Input label={t('fieldExpiry')} mono inputMode="numeric" value={spacedExpiry(draft.expiry)} onChange={expiry => set({ expiry })} placeholder={t('expiryHint')} />
                            <Input label={t('fieldCvv')} mono inputMode="numeric" maxLength={4} value={draft.cvv} onChange={cvv => set({ cvv: cvv.replace(/\D/g, '') })} />
                        </Block>
                    )}
                    {draft.kind === 'address' && (
                        <Block>
                            <Input label={t('fieldFullName')} value={draft.fullName} onChange={fullName => set({ fullName })} />
                            <Input label={t('fieldStreet')} value={draft.street} onChange={street => set({ street })} />
                            <Input label={t('fieldCity')} value={draft.city} onChange={city => set({ city })} />
                            <Input label={t('fieldStateProvince')} value={draft.state} onChange={state => set({ state })} />
                            <Input label={t('fieldZip')} value={draft.zipCode} onChange={zipCode => set({ zipCode })} />
                            <Input label={t('fieldCountry')} value={draft.country} onChange={country => set({ country })} />
                            <Input label={t('fieldPhone')} type="tel" value={draft.phone} onChange={phone => set({ phone })} />
                        </Block>
                    )}
                    {draft.kind === 'totp' && (
                        <Block>
                            <Input label={t('fieldSecret')} mono error={badSecret ? t('totpUnreadable') : undefined} value={draft.secret} placeholder={t('totpHint')} onChange={secret => {
                                // A pasted address usually names the service and account too.
                                try {
                                    const uri = parseTotpUri(secret.trim());
                                    set({ secret, issuer: draft.issuer || uri.issuer || '', account: draft.account || (uri.label ?? '').split(':').pop()!.trim(), label: draft.label || uri.issuer || '' });
                                } catch { set({ secret }); }
                            }} />
                            <Input label={t('fieldIssuer')} value={draft.issuer} onChange={issuer => set({ issuer })} />
                            <Input label={t('fieldAccount')} value={draft.account} onChange={account => set({ account })} />
                        </Block>
                    )}
                    {draft.kind !== 'address' && draft.kind !== 'totp' && (
                        <Block><TextArea label={t('fieldNote')} minRows={draft.kind === 'note' ? 8 : 2} value={draft.notes} onChange={notes => set({ notes })} /></Block>
                    )}
                    {draft.customFields.length > 0 && (
                        <Block>
                            {draft.customFields.map((field, index) => {
                                const change = (part: Partial<CustomField>) => set({ customFields: draft.customFields.map((other, at) => (at === index ? { ...other, ...part } : other)) });
                                return (
                                    <div key={index} className="flex items-center gap-2 px-4 py-2.5">
                                        <div className="flex-1 min-w-0">
                                            <input aria-label={t('fieldName')} placeholder={t('fieldName')} value={field.name} onChange={event => change({ name: event.target.value })} className="w-full bg-transparent text-[12px] leading-[18px] text-t-dim outline-none placeholder:opacity-70" />
                                            <input aria-label={field.name || t('customField')} placeholder={field.type === 'totp' ? t('totpHint') : t('fieldValue')} value={field.value} spellCheck={false} onChange={event => change({ value: event.target.value })}
                                                className={cx('w-full bg-transparent text-[14px] leading-[22px] text-t-ink outline-none placeholder:text-t-dim placeholder:opacity-60', field.type !== 'text' && 'font-mono')} />
                                        </div>
                                        <IconButton type="button" label={t('removeField')} onClick={() => set({ customFields: draft.customFields.filter((_, at) => at !== index) })}><Trash2 className="w-4 h-4" /></IconButton>
                                    </div>
                                );
                            })}
                        </Block>
                    )}
                    <div className="self-start">
                        <MenuButton align="left" label={t('addField')} trigger={() => <SoftButton type="button"><Plus className="w-4 h-4" />{t('addField')}</SoftButton>} entries={(['text', 'hidden', 'totp'] as const).map(type => ({
                            label: t(({ text: 'fieldTypeText', hidden: 'fieldTypeHidden', totp: 'fieldTypeTotp' } as const)[type]),
                            onSelect: () => set({ customFields: [...draft.customFields, { name: '', value: '', type }] }),
                        }))} />
                    </div>
                </div>
            </div>
            {leaving && <Dialog title={t('discardTitle')} body={t('discardBody')} confirm={t('actionDiscard')} danger onCancel={() => setLeaving(false)} onConfirm={() => { void forget(); onCancel(); }} />}
        </form>
    );
}

function Suggest({ values, show, onPick }: { values: string[]; show: boolean; onPick: (value: string) => void }) {
    if (!show || values.length === 0) return null;
    return (
        <div className="mt-1.5 mb-1 flex flex-wrap gap-1.5">
            {values.map(value => <button key={value} type="button" onClick={() => onPick(value)} className="max-w-full truncate px-2.5 py-1 rounded-full bg-t-raised text-[12px] text-t-ink hover:brightness-110">{value}</button>)}
        </div>
    );
}

/** The editor to reopen, if the popup was closed on one. */
export async function savedDraft(): Promise<{ kind: EditorKind; itemId: string | null } | null> {
    const draft = (await chrome.storage.session.get(DRAFT_KEY))[DRAFT_KEY] as Draft | undefined;
    return draft ? { kind: draft.kind, itemId: draft.itemId } : null;
}
