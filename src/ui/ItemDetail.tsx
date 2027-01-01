import React, { useEffect, useMemo, useState } from 'react';
import {
    ArrowLeft, AtSign, Building2, CalendarClock, ChevronDown, Clock, Copy, CreditCard, ExternalLink, Eye, EyeOff, FileText, Fingerprint,
    Folder, Globe, Hash, History, KeyRound, MapPin, MoreHorizontal, Pencil, Phone, Pin, PinOff, RotateCcw, ShieldAlert, ShieldCheck,
    TextCursorInput, Trash2, User, Zap,
} from 'lucide-react';
import type { AddressItem, CardItem, Identity, LoginItem, PasskeyItem, TotpItem, VaultItem } from '../types';
import { t, getLocale } from '../i18n/strings';
import { measurePasswordStrength, strengthLabel, strengthTone } from '../utils/password-generator';
import { folderOf, isTrashed, kindOf, noteText, sitesOf, totpOf } from '../utils/items';
import { readTotp, type TotpParams } from '../utils/totp';
import { CountdownRing, cx, IconButton, ItemIcon, MenuButton, PrimaryButton, SecretText, SoftButton, spacedCode, TYPE_NAME, useCopy, useTotpCode, type MenuEntry } from './parts';

export interface ItemActions {
    edit: (item: VaultItem) => void;
    pin: (item: VaultItem, pinned: boolean) => void;
    trash: (items: VaultItem[]) => void;
    restore: (items: VaultItem[]) => void;
    destroy: (items: VaultItem[]) => void;
    move: (items: VaultItem[], folder: string) => void;
    newFolder: (items: VaultItem[]) => void;
    autofill?: (item: VaultItem) => void;
    open: (item: VaultItem) => void;
}

const when = (iso: string | null): string => {
    if (!iso) return t('never');
    const date = new Date(iso);
    return Number.isNaN(date.getTime()) ? '—' : date.toLocaleString(getLocale() === 'qc' ? 'fr-CA' : 'en-CA', { dateStyle: 'medium', timeStyle: 'short' });
};

/* -------------------------------------------------------------- fields */

export function Group({ children }: { children: React.ReactNode }) {
    const shown = React.Children.toArray(children).filter(Boolean);
    if (shown.length === 0) return null;
    return <div className="rounded-[18px] bg-t-panel border border-t-line overflow-hidden divide-y divide-t-line empty:hidden">{shown}</div>;
}

/** One field. The whole row copies, so there is no small target to hit. */
function Field({ icon, label, value, children, copyValue, trailing, item }: {
    icon: React.ReactNode; label: string; value?: string; children?: React.ReactNode; copyValue?: string; trailing?: React.ReactNode; item: VaultItem;
}) {
    const copy = useCopy(item);
    const text = copyValue ?? value ?? '';
    if (!text && !children) return null;
    return (
        <div className={cx('group flex items-center gap-3 pl-4 pr-2 min-h-[58px]', text && 'hover:bg-t-hover')}>
            <button type="button" disabled={!text} onClick={() => copy(text, label)} aria-label={t('copyField', { field: label })}
                className="flex-1 min-w-0 flex items-center gap-4 py-2 text-left disabled:cursor-default rounded-xl">
                <span className="text-t-dim flex-shrink-0 [&>svg]:w-[18px] [&>svg]:h-[18px]">{icon}</span>
                <span className="flex-1 min-w-0">
                    <span className="block text-[12px] leading-[17px] text-t-dim">{label}</span>
                    <span className="block text-[14px] leading-[20px] text-t-ink break-words">{children ?? value}</span>
                </span>
            </button>
            {trailing}
            {text && !trailing && <Copy aria-hidden className="w-4 h-4 mr-2 text-t-dim opacity-0 group-hover:opacity-100 pointer-events-none flex-shrink-0" />}
        </div>
    );
}

function SecretField({ item, icon, label, value, masked = '••••••••••••', note }: {
    item: VaultItem; icon: React.ReactNode; label: string; value: string; masked?: string; note?: React.ReactNode;
}) {
    const [shown, setShown] = useState(false);
    if (!value) return null;
    return (
        <Field item={item} icon={icon} label={label} copyValue={value} trailing={
            <IconButton label={shown ? t('hideField', { field: label }) : t('showField', { field: label })} onClick={() => setShown(!shown)}>
                {shown ? <EyeOff className="w-[18px] h-[18px]" /> : <Eye className="w-[18px] h-[18px]" />}
            </IconButton>
        }>
            {shown ? <SecretText text={value} /> : <span className="tracking-[2px]">{masked}</span>}
            {note}
        </Field>
    );
}

function CodeField({ item, params, label }: { item: VaultItem; params: TotpParams | null; label: string }) {
    const code = useTotpCode(params);
    if (!code) return null;
    return (
        <Field item={item} icon={<Clock />} label={label} copyValue={code.code} trailing={<CountdownRing left={code.left} period={code.period} />}>
            <span className="font-mono text-[18px] leading-[24px] tracking-wide">{spacedCode(code.code)}</span>
        </Field>
    );
}

function StrengthNote({ password }: { password: string }) {
    const score = measurePasswordStrength(password);
    const tone = strengthTone(score);
    const Icon = score < 2 ? ShieldAlert : ShieldCheck;
    return (
        <span className="mt-0.5 flex items-center gap-1 text-[12px]" style={{ color: `var(--vw-${tone})` }}>
            <Icon className="w-3.5 h-3.5" />{strengthLabel(score)}
        </span>
    );
}

function HistoryList({ item, entries }: { item: VaultItem; entries: { password: string; changedAt: string }[] }) {
    const [open, setOpen] = useState(false);
    if (entries.length === 0) return null;
    return (
        <>
            <button onClick={() => setOpen(!open)} aria-expanded={open} className="w-full flex items-center gap-4 px-4 min-h-[48px] text-left text-[13px] text-t-ink hover:bg-t-hover">
                <History className="w-[18px] h-[18px] text-t-dim" />
                <span className="flex-1">{t('previousPasswords', { n: String(entries.length) })}</span>
                <ChevronDown className={cx('w-4 h-4 text-t-dim transition-transform', open && 'rotate-180')} />
            </button>
            {open && entries.map((entry, index) => (
                <SecretField key={index} item={item} icon={<KeyRound />} label={t('usedUntil', { date: when(entry.changedAt) })} value={entry.password} />
            ))}
        </>
    );
}

/* -------------------------------------------------------------- bodies */

function LoginBody({ item, passkeys, warnings, onOpen }: { item: VaultItem; passkeys: VaultItem[]; warnings: React.ReactNode; onOpen: (item: VaultItem) => void }) {
    const login = item.data as LoginItem;
    const totp = useMemo(() => totpOf(item), [item]);
    return (
        <>
            <Group>
                <Field item={item} icon={<AtSign />} label={t('fieldEmail')} value={login.email} />
                <Field item={item} icon={<User />} label={t('fieldUsername')} value={login.username} />
                {login.password && <SecretField item={item} icon={<KeyRound />} label={t('fieldPassword')} value={login.password} note={<StrengthNote password={login.password} />} />}
                {totp && <CodeField item={item} params={totp} label={t('fieldTotpCode')} />}
                {login.totpSecret && !totp && <Field item={item} icon={<Clock />} label={t('fieldTotpCode')}><span className="text-t-warning">{t('totpUnreadable')}</span></Field>}
                {passkeys.map(pk => (
                    <button key={pk.id} onClick={() => onOpen(pk)} className="w-full flex items-center gap-4 px-4 min-h-[58px] text-left hover:bg-t-hover">
                        <Fingerprint className="w-[18px] h-[18px] text-t-dim" />
                        <span className="min-w-0"><span className="block text-[12px] text-t-dim">{t('typePasskey')}</span><span className="block text-[14px] text-t-ink truncate">{(pk.data as PasskeyItem).userName}</span></span>
                    </button>
                ))}
            </Group>
            {warnings}
            {sitesOf(item).length > 0 && (
                <Group>
                    {sitesOf(item).map(site => (
                        <div key={site} className="flex items-center gap-4 pl-4 pr-2 min-h-[50px] hover:bg-t-hover">
                            <Globe className="w-[18px] h-[18px] text-t-dim flex-shrink-0" />
                            <a href={`https://${site.replace(/^https?:\/\//, '')}`} target="_blank" rel="noreferrer" className="flex-1 min-w-0 truncate text-[14px] text-t-accent hover:underline rounded">{site}</a>
                            <ExternalLink className="w-4 h-4 text-t-dim mr-2 flex-shrink-0" />
                        </div>
                    ))}
                </Group>
            )}
            <Group><NoteField item={item} text={login.notes} /></Group>
            <CustomFields item={item} />
            <Group><HistoryList item={item} entries={login.passwordHistory ?? []} /></Group>
        </>
    );
}

function NoteField({ item, text }: { item: VaultItem; text?: string }) {
    if (!text) return null;
    return <Field item={item} icon={<FileText />} label={t('fieldNote')} copyValue={text}><span className="whitespace-pre-wrap select-text">{text}</span></Field>;
}

function CustomFields({ item }: { item: VaultItem }) {
    const fields = (item.data.customFields ?? []).filter(field => field.value);
    return (
        <Group>
            {fields.map((field, index) => {
                const label = field.name || t('customField');
                if (field.type === 'totp') return <CodeField key={index} item={item} params={readTotp(field.value)} label={label} />;
                if (field.type === 'hidden') return <SecretField key={index} item={item} icon={<EyeOff />} label={label} value={field.value} />;
                return <Field key={index} item={item} icon={<TextCursorInput />} label={label} value={field.value} />;
            })}
        </Group>
    );
}

function Body({ item, passkeys, warnings, onOpen }: { item: VaultItem; passkeys: VaultItem[]; warnings: React.ReactNode; onOpen: (item: VaultItem) => void }) {
    switch (kindOf(item)) {
        case 'login': return <LoginBody item={item} passkeys={passkeys} warnings={warnings} onOpen={onOpen} />;
        case 'note': return <><Group><NoteField item={item} text={noteText(item)} /></Group><CustomFields item={item} /></>;
        case 'card': {
            const card = item.data as CardItem;
            return (
                <>
                    <Group>
                        <Field item={item} icon={<User />} label={t('fieldCardholder')} value={card.holderName} />
                        <SecretField item={item} icon={<CreditCard />} label={t('fieldCardNumber')} value={card.cardNumber} masked={`•••• •••• •••• ${card.cardNumber.slice(-4)}`} />
                        <Field item={item} icon={<CalendarClock />} label={t('fieldExpiry')} value={card.expiryMonth && card.expiryYear ? `${card.expiryMonth} / ${card.expiryYear}` : ''} />
                        <SecretField item={item} icon={<Hash />} label={t('fieldCvv')} value={card.cvv} masked="•••" />
                    </Group>
                    <Group><NoteField item={item} text={card.notes} /></Group>
                    <CustomFields item={item} />
                </>
            );
        }
        case 'address': {
            const address = item.data as AddressItem;
            const lines = [address.street, [address.city, address.state, address.zipCode].filter(Boolean).join(', '), address.country].filter(Boolean).join('\n');
            return (
                <>
                    <Group>
                        <Field item={item} icon={<User />} label={t('fieldFullName')} value={address.fullName} />
                        {lines && <Field item={item} icon={<MapPin />} label={t('typeAddress')} copyValue={lines}><span className="whitespace-pre-line">{lines}</span></Field>}
                        <Field item={item} icon={<Phone />} label={t('fieldPhone')} value={address.phone} />
                    </Group>
                    <CustomFields item={item} />
                </>
            );
        }
        case 'totp': {
            const totp = item.data as TotpItem;
            return (
                <>
                    <Group>
                        <CodeField item={item} params={totpOf(item)} label={t('fieldTotpCode')} />
                        {!totpOf(item) && <Field item={item} icon={<Clock />} label={t('fieldTotpCode')}><span className="text-t-warning">{t('totpUnreadable')}</span></Field>}
                        <Field item={item} icon={<Building2 />} label={t('fieldIssuer')} value={totp.issuer} />
                        <Field item={item} icon={<User />} label={t('fieldAccount')} value={totp.label} />
                    </Group>
                    <CustomFields item={item} />
                </>
            );
        }
        case 'passkey': {
            const passkey = item.data as PasskeyItem;
            return (
                <>
                    <Group>
                        <Field item={item} icon={<User />} label={t('fieldUsername')} value={passkey.userName} />
                        <Field item={item} icon={<Globe />} label={t('fieldWebsite')} value={passkey.rpId} />
                    </Group>
                    <p className="px-2 text-[12px] leading-relaxed text-t-dim">{t('passkeyExplain')}</p>
                    <Group><NoteField item={item} text={passkey.notes} /></Group>
                </>
            );
        }
        default: return null;
    }
}

/* -------------------------------------------------------------- screen */

export function ItemDetail({ item, passkeys, identity, folders, reusedWith, actions, canAutofill, onBack }: {
    item: VaultItem;
    passkeys: VaultItem[];
    identity?: Identity;
    folders: string[];
    /** Other logins with the same password. */
    reusedWith: VaultItem[];
    actions: ItemActions;
    canAutofill: boolean;
    onBack?: () => void;
}) {
    const [moreInfo, setMoreInfo] = useState(false);
    useEffect(() => setMoreInfo(false), [item.id]);
    const kind = kindOf(item);
    const trashed = isTrashed(item);
    const folder = folderOf(item);

    const menu: MenuEntry[] = [
        { label: item.metadata.favorite ? t('unpin') : t('pin'), icon: item.metadata.favorite ? <PinOff /> : <Pin />, onSelect: () => actions.pin(item, !item.metadata.favorite) },
        { heading: true, label: t('moveToFolder') },
        ...folders.filter(name => name !== folder).map(name => ({ label: name, icon: <Folder />, onSelect: () => actions.move([item], name) })),
        ...(folder ? [{ label: t('noFolder'), icon: <Folder />, onSelect: () => actions.move([item], '') }] : []),
        { label: t('newFolder'), icon: <Folder />, onSelect: () => actions.newFolder([item]) },
        { heading: true, label: '' },
        { label: t('moveToTrash'), icon: <Trash2 />, danger: true, onSelect: () => actions.trash([item]) },
    ];

    return (
        <div className="h-full flex flex-col">
            <div className="flex items-center gap-1 px-3 h-14 flex-shrink-0">
                {onBack && <IconButton label={t('actionBack')} onClick={onBack}><ArrowLeft className="w-5 h-5" /></IconButton>}
                <span className="flex-1" />
                {trashed ? (
                    <>
                        <SoftButton onClick={() => actions.restore([item])}><RotateCcw className="w-4 h-4" />{t('restore')}</SoftButton>
                        <SoftButton className="!text-t-alert" onClick={() => actions.destroy([item])}>{t('deleteForever')}</SoftButton>
                    </>
                ) : (
                    <>
                        {canAutofill && actions.autofill && <PrimaryButton onClick={() => actions.autofill!(item)}><Zap className="w-4 h-4" />{t('popupAutofill')}</PrimaryButton>}
                        {kind !== 'passkey' && <SoftButton onClick={() => actions.edit(item)}><Pencil className="w-4 h-4" />{t('actionEdit')}</SoftButton>}
                        <MenuButton label={t('moreActions')} entries={menu} trigger={() => <IconButton label={t('moreActions')}><MoreHorizontal className="w-5 h-5" /></IconButton>} />
                    </>
                )}
            </div>
            <div className="flex-1 overflow-y-auto px-4 pb-6">
                <div className="mx-auto max-w-[640px] flex flex-col gap-3">
                    <div className="flex items-center gap-4 px-1 pb-2">
                        <ItemIcon item={item} size={52} />
                        <div className="min-w-0">
                            <h2 className="text-[20px] leading-tight font-semibold text-t-ink break-words">{item.metadata.label || t('untitled')}</h2>
                            <p className="mt-1 text-[13px] text-t-dim flex flex-wrap items-center gap-x-2">
                                <span>{TYPE_NAME(kind)}</span>
                                {folder && <span className="inline-flex items-center gap-1"><Folder className="w-3.5 h-3.5" />{folder}</span>}
                                {identity && <span className="inline-flex items-center gap-1"><User className="w-3.5 h-3.5" />{identity.fullName}</span>}
                            </p>
                        </div>
                    </div>
                    <Body key={item.id} item={item} passkeys={passkeys} onOpen={actions.open} warnings={reusedWith.length > 0 && (
                        <p className="flex items-start gap-2 px-2 text-[12px] leading-relaxed text-t-warning">
                            <ShieldAlert className="w-4 h-4 flex-shrink-0 mt-px" />
                            <span>{t(reusedWith.length === 1 ? 'alsoUsedByOne' : 'alsoUsedByMany', { name: reusedWith[0].metadata.label, n: String(reusedWith.length) })}</span>
                        </p>
                    )} />
                    <button onClick={() => setMoreInfo(!moreInfo)} aria-expanded={moreInfo} className="self-start flex items-center gap-1.5 px-2 py-1.5 text-[12px] text-t-dim hover:text-t-ink rounded-lg">
                        <ChevronDown className={cx('w-3.5 h-3.5 transition-transform', moreInfo && 'rotate-180')} />{t('moreInfo')}
                    </button>
                    {moreInfo && (
                        <dl className="px-2 grid grid-cols-[auto_1fr] gap-x-4 gap-y-1 text-[12px] text-t-dim">
                            <dt>{t('lastUsed')}</dt><dd className="text-t-ink">{when(item.lastUsedAt)}</dd>
                            <dt>{t('modified')}</dt><dd className="text-t-ink">{when(item.updatedAt)}</dd>
                            <dt>{t('created')}</dt><dd className="text-t-ink">{when(item.createdAt)}</dd>
                        </dl>
                    )}
                </div>
            </div>
        </div>
    );
}
