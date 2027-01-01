import React, { useEffect, useState } from 'react';
import { AlertCircle, ChevronRight, Loader2, Pencil, Plus, Sparkles, Star, Trash2, User, Users, X } from 'lucide-react';
import type { VaultItem, Identity, GeneratedIdentityData } from '../types';
import { t } from '../i18n/strings';
import { isTrashed, kindOf } from '../utils/items';
import { send } from '../ui/bridge';
import type { Vault } from '../ui/useVault';
import { Empty, ItemIcon, PrimaryButton, SoftButton, TYPE_NAME } from '../ui/parts';

/** A blank persona for the manual create path — no generation service involved. */
function emptyIdentityData(): GeneratedIdentityData {
    return {
        fullName: '',
        gender: 'other',
        birthDate: '',
        nationality: '',
        bio: '',
        email: '',
        phone: '',
        address: { fullName: '', street: '', city: '', state: '', zipCode: '', country: '', phone: '' },
    };
}

function identityToEditable(identity: Identity): GeneratedIdentityData {
    return {
        fullName: identity.fullName,
        gender: identity.gender,
        birthDate: identity.birthDate,
        nationality: identity.nationality,
        bio: identity.bio,
        email: identity.email,
        phone: identity.phone,
        address: { ...identity.address, phone: identity.address.phone ?? '' },
    };
}

type IdentityEditorMode = 'create' | 'edit' | 'review';

interface IdentityEditorState {
    mode: IdentityEditorMode;
    data: GeneratedIdentityData;
    /** Set when editing an identity that already exists. */
    identity: Identity | null;
}

/** Personas: the list, one of them open, and their editor. */
export function Identities({ vault, onOpenItem, onNewItem }: { vault: Vault; onOpenItem: (item: VaultItem) => void; onNewItem: () => void }) {
    const { identities } = vault;
    const items = (vault.items ?? []).filter(item => !isTrashed(item));
    const [selectedIdentity, setSelectedIdentity] = useState<Identity | null>(null);
    const [generatingIdentity, setGeneratingIdentity] = useState(false);
    const [identityEditor, setIdentityEditor] = useState<IdentityEditorState | null>(null);
    const [identityError, setIdentityError] = useState('');
    const [search, setSearch] = useState('');

    const handleCreateIdentityManually = () => {
        setIdentityError('');
        setIdentityEditor({ mode: 'create', data: emptyIdentityData(), identity: null });
    };

    const handleEditIdentity = (identity: Identity) => {
        setIdentityError('');
        setIdentityEditor({ mode: 'edit', data: identityToEditable(identity), identity });
    };

    /**
     * Optional convenience, not the way in: generation needs an endpoint
     * configured in settings, so a failure opens the blank editor rather than
     * leaving the user with nothing.
     */
    const handleGenerateIdentity = async () => {
        setGeneratingIdentity(true);
        setIdentityError('');
        const resp = await send<GeneratedIdentityData>('GENERATE_IDENTITY');
        setGeneratingIdentity(false);
        if (resp.success && resp.data) {
            setIdentityEditor({ mode: 'review', data: resp.data, identity: null });
        } else {
            setIdentityError(resp.error || t('vaultGenerationUnavailable'));
            setIdentityEditor({ mode: 'create', data: emptyIdentityData(), identity: null });
        }
    };

    const handleSaveIdentity = async (data: GeneratedIdentityData) => {
        const editor = identityEditor;
        if (!editor) return;

        const resp = editor.identity
            ? await send<Identity>('UPDATE_IDENTITY', {
                identity: { ...editor.identity, ...data, address: { ...editor.identity.address, ...data.address } },
            })
            : await send<Identity>('CREATE_IDENTITY', { data });

        if (!resp.success) {
            setIdentityError(resp.error || t('vaultCouldNotSaveIdentity'));
            return;
        }

        setIdentityEditor(null);
        setIdentityError('');
        await vault.refresh();
        // Keep the detail view in step with what was just saved.
        if (editor.identity && resp.data) setSelectedIdentity(resp.data);
    };

    const handleDeleteIdentity = async (id: string) => {
        await send('DELETE_IDENTITY', { id });
        setSelectedIdentity(null);
        await vault.refresh();
    };

    const handleAssignItem = async (itemId: string, identityId: string) => {
        await send('ASSIGN_ITEM_TO_IDENTITY', { itemId, identityId });
        await vault.refresh();
    };

    const handleUnassignItem = async (itemId: string) => {
        await send('UNASSIGN_ITEM_FROM_IDENTITY', { itemId });
        await vault.refresh();
    };

    const shown = identities
        .filter(id => !search || [id.fullName, id.nationality, id.email].some(value => value.toLowerCase().includes(search.toLowerCase())))
        .sort((a, b) => Number(b.metadata.favorite) - Number(a.metadata.favorite));
    const createButtons = (
        <>
            <PrimaryButton onClick={handleCreateIdentityManually}><Plus className="w-4 h-4" />{t('identityCreateManual')}</PrimaryButton>
            <SoftButton onClick={handleGenerateIdentity} disabled={generatingIdentity} title={t('vaultRequiresEndpoint')}>
                {generatingIdentity ? <Loader2 className="w-4 h-4 animate-spin" /> : <Sparkles className="w-4 h-4" />}{t('actionGenerate')}
            </SoftButton>
        </>
    );

    return (
        <div className="h-full overflow-y-auto">
            <div className="mx-auto max-w-[1040px] px-6 py-6">
                {selectedIdentity ? (
                    <IdentityDetailView
                        identity={selectedIdentity}
                        items={items.filter(i => i.identityId === selectedIdentity.id)}
                        allItems={items}
                        onBack={() => setSelectedIdentity(null)}
                        onDelete={() => handleDeleteIdentity(selectedIdentity.id)}
                        onEdit={() => handleEditIdentity(selectedIdentity)}
                        onEditItem={onOpenItem}
                        onAssignItem={(itemId) => handleAssignItem(itemId, selectedIdentity.id)}
                        onUnassignItem={handleUnassignItem}
                        onCreateItem={onNewItem}
                    />
                ) : (
                    <>
                        <div className="flex flex-wrap items-center justify-between gap-3 mb-5">
                            <h1 className="text-[22px] font-semibold text-t-ink">{t('vaultIdentitiesTitle')}</h1>
                            {identities.length > 0 && (
                                <div className="flex flex-wrap items-center gap-2">
                                    <input type="search" aria-label={t('vaultSearchIdentities')} placeholder={t('vaultSearchIdentities')} value={search} onChange={e => setSearch(e.target.value)}
                                        className="h-9 px-4 rounded-full bg-t-panel border border-t-line text-[13px] text-t-ink outline-none focus:border-t-violet placeholder:text-t-dim" />
                                    {createButtons}
                                </div>
                            )}
                        </div>
                        {identityError && (
                            <div role="alert" className="flex items-start gap-2 mb-4 px-3 py-2 rounded-xl border border-t-line text-[12px] text-t-alert">
                                <AlertCircle className="w-4 h-4 flex-shrink-0 mt-px" /><span>{identityError}</span>
                            </div>
                        )}
                        {identities.length === 0
                            ? <Empty icon={<Users />} title={t('vaultNoIdentitiesYet')}>{createButtons}</Empty>
                            : <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
                                {shown.map(identity => (
                                    <IdentityCard key={identity.id} identity={identity} itemCount={items.filter(i => i.identityId === identity.id).length} onClick={() => setSelectedIdentity(identity)} />
                                ))}
                            </div>}
                    </>
                )}
                {identityEditor && (
                    <IdentityEditorModal
                        mode={identityEditor.mode}
                        data={identityEditor.data}
                        onSave={handleSaveIdentity}
                        onCancel={() => { setIdentityEditor(null); setIdentityError(''); }}
                    />
                )}
            </div>
        </div>
    );
}

/**
 * Delete that needs a second click within a few seconds.
 *
 * Deleting an identity is permanent and it syncs, so one misclick would erase
 * it everywhere.
 */
const ConfirmDeleteButton = ({ onConfirm, className }: { onConfirm: () => void; className: string }) => {
    const [armed, setArmed] = useState(false);
    useEffect(() => {
        if (!armed) return;
        const timer = setTimeout(() => setArmed(false), 4000);
        return () => clearTimeout(timer);
    }, [armed]);
    return (
        <button onClick={() => (armed ? onConfirm() : setArmed(true))} className={`${className} ${armed ? 'font-semibold' : ''}`}>
            <Trash2 className="w-4 h-4" /> {armed ? t('vaultDeleteConfirm') : t('actionDelete')}
        </button>
    );
};

function IdentityCard({ identity, itemCount, onClick }: { identity: Identity; itemCount: number; onClick: () => void }) {
    return (
        <div onClick={onClick} className="vw-card p-5 cursor-pointer hover:border-t-accent transition-colors group">
            <div className="flex items-start gap-4">
                <div className="w-14 h-14 rounded-xl bg-t-surface flex items-center justify-center flex-shrink-0 overflow-hidden">
                    {identity.facePhoto ? (
                        <img src={identity.facePhoto} alt="" className="w-full h-full object-cover" />
                    ) : (
                        <User className="w-6 h-6 text-t-accent" />
                    )}
                </div>
                <div className="flex-1 min-w-0">
                    <div className="flex items-center gap-2">
                        <h3 className="text-sm font-semibold text-t-ink truncate">{identity.fullName}</h3>
                        {identity.metadata.favorite && <Star className="w-3 h-3 text-t-accent fill-t-accent flex-shrink-0" />}
                    </div>
                    <p className="text-xs text-t-dim truncate">{identity.nationality} · {identity.email}</p>
                    <p className="text-[12px] text-t-dim mt-1 line-clamp-2">{identity.bio}</p>
                    <div className="flex items-center gap-2 mt-2">
                        <span className="text-[12px] px-2 py-0.5 bg-t-surface rounded-full text-t-dim">
                            {t(itemCount === 1 ? 'vaultOneItem' : 'vaultManyItems', { n: String(itemCount) })}
                        </span>
                    </div>
                </div>
            </div>
        </div>
    );
}

function IdentityEditorModal({ mode, data, onSave, onCancel }: {
    mode: IdentityEditorMode;
    data: GeneratedIdentityData;
    onSave: (data: GeneratedIdentityData) => void;
    onCancel: () => void;
}) {
    const [local, setLocal] = useState<GeneratedIdentityData>(data);
    const [validationError, setValidationError] = useState('');

    const inputClass = "w-full px-3 py-2 bg-t-surface border border-t-line rounded-xl text-sm text-t-ink focus:outline-none focus:border-t-accent";
    const labelClass = "block text-xs font-medium text-t-dim mb-1.5";

    const title = mode === 'review'
        ? t('identityReviewTitle')
        : mode === 'edit' ? t('identityEditTitle') : t('identityNewTitle');

    const submit = () => {
        if (!local.fullName.trim()) {
            setValidationError(t('identityNameRequired'));
            return;
        }
        setValidationError('');
        // A record written by an older version — or returned by a generation
        // endpoint that omitted the block — may have no address at all, so it
        // is defaulted rather than destructured blind.
        const address = local.address ?? emptyIdentityData().address;
        // The address carries its own name field; keep it in step with the
        // persona so autofill does not put two different names on one form.
        onSave({
            ...local,
            address: {
                ...address,
                fullName: (address.fullName ?? '').trim() || local.fullName,
                phone: address.phone || local.phone,
            },
        });
    };

    return (
        <div className="fixed inset-0 bg-black/60 flex items-center justify-center z-50 p-4" onClick={onCancel}>
            <div className="vw-card p-6 max-w-lg w-full max-h-[85vh] overflow-y-auto" onClick={(e) => e.stopPropagation()}>
                <div className="flex flex-wrap items-center justify-between gap-3 mb-6">
                    <div className="flex items-center gap-2">
                        {mode === 'review' ? <Sparkles className="w-5 h-5 text-t-accent" /> : <User className="w-5 h-5 text-t-accent" />}
                        <h2 className="text-lg font-semibold text-t-ink">{title}</h2>
                    </div>
                    <button aria-label={t('actionCancel')} onClick={onCancel} className="text-t-dim hover:text-t-ink"><X className="w-5 h-5" /></button>
                </div>

                {validationError && (
                    <div className="flex items-center gap-2 mb-4 px-3 py-2 rounded-xl border border-t-line bg-t-raised text-xs text-t-alert">
                        <AlertCircle className="w-4 h-4 flex-shrink-0" />
                        <span>{validationError}</span>
                    </div>
                )}

                <div className="space-y-4">
                    <div className="grid grid-cols-2 gap-3">
                        <div>
                            <label className={labelClass}>{t('fieldFullName')}</label>
                            <input
                                className={inputClass}
                                value={local.fullName}
                                autoFocus
                                placeholder="Jean Tremblay"
                                onChange={(e) => setLocal({ ...local, fullName: e.target.value })}
                            />
                        </div>
                        <div>
                            <label className={labelClass}>{t('fieldGender')}</label>
                            <select className={inputClass} value={local.gender} onChange={(e) => setLocal({ ...local, gender: e.target.value as any })}>
                                <option value="male">{t('genderMale')}</option>
                                <option value="female">{t('genderFemale')}</option>
                                <option value="non-binary">{t('genderNonBinary')}</option>
                                <option value="other">{t('genderOther')}</option>
                            </select>
                        </div>
                    </div>
                    <div className="grid grid-cols-2 gap-3">
                        <div>
                            <label className={labelClass}>{t('fieldBirthDate')}</label>
                            <input type="date" className={inputClass} value={local.birthDate} onChange={(e) => setLocal({ ...local, birthDate: e.target.value })} />
                        </div>
                        <div>
                            <label className={labelClass}>{t('fieldNationality')}</label>
                            <input className={inputClass} placeholder="Canada" value={local.nationality} onChange={(e) => setLocal({ ...local, nationality: e.target.value })} />
                        </div>
                    </div>
                    <div>
                        <label className={labelClass}>{t('fieldBio')}</label>
                        <textarea className={inputClass} rows={2} value={local.bio} onChange={(e) => setLocal({ ...local, bio: e.target.value })} />
                    </div>
                    <div className="grid grid-cols-2 gap-3">
                        <div>
                            <label className={labelClass}>{t('fieldEmail')}</label>
                            <input className={inputClass} value={local.email} onChange={(e) => setLocal({ ...local, email: e.target.value })} />
                        </div>
                        <div>
                            <label className={labelClass}>{t('fieldPhone')}</label>
                            <input className={inputClass} value={local.phone} onChange={(e) => setLocal({ ...local, phone: e.target.value })} />
                        </div>
                    </div>
                    <div className="border-t border-t-line pt-4">
                        <p className="text-xs font-medium text-t-dim mb-3">{t('sectionAddress')}</p>
                        <div className="space-y-3">
                            <input className={inputClass} placeholder={t('fieldStreet')} value={local.address.street} onChange={(e) => setLocal({ ...local, address: { ...local.address, street: e.target.value } })} />
                            <div className="grid grid-cols-2 gap-3">
                                <input className={inputClass} placeholder={t('fieldCity')} value={local.address.city} onChange={(e) => setLocal({ ...local, address: { ...local.address, city: e.target.value } })} />
                                <input className={inputClass} placeholder={t('fieldStateProvince')} value={local.address.state} onChange={(e) => setLocal({ ...local, address: { ...local.address, state: e.target.value } })} />
                            </div>
                            <div className="grid grid-cols-2 gap-3">
                                <input className={inputClass} placeholder={t('fieldZip')} value={local.address.zipCode} onChange={(e) => setLocal({ ...local, address: { ...local.address, zipCode: e.target.value } })} />
                                <input className={inputClass} placeholder={t('fieldCountry')} value={local.address.country} onChange={(e) => setLocal({ ...local, address: { ...local.address, country: e.target.value } })} />
                            </div>
                        </div>
                    </div>
                </div>

                <div className="flex items-center justify-end gap-3 mt-6">
                    <button onClick={onCancel} className="px-4 py-2 text-sm text-t-dim hover:text-t-ink">{t('actionDiscard')}</button>
                    <button onClick={submit} className="px-4 py-2 bg-t-accent-fill text-t-on-accent rounded-xl text-sm font-medium hover:brightness-105">
                        {t('identitySave')}
                    </button>
                </div>
            </div>
        </div>
    );
}

function IdentityDetailView({ identity, items, allItems, onBack, onDelete, onEdit, onEditItem, onAssignItem, onUnassignItem, onCreateItem }: {
    identity: Identity;
    items: VaultItem[];
    allItems: VaultItem[];
    onBack: () => void;
    onDelete: () => void;
    onEdit: () => void;
    onEditItem: (item: VaultItem) => void;
    onAssignItem: (itemId: string) => void;
    onUnassignItem: (itemId: string) => void;
    onCreateItem: () => void;
}) {
    const [showAssignList, setShowAssignList] = useState(false);
    const unassignedItems = allItems.filter(i => !i.identityId && !isTrashed(i));

    return (
        <div>
            <div className="flex items-center gap-3 mb-6">
                <button onClick={onBack} className="text-t-dim hover:text-t-ink flex items-center gap-1 text-sm">
                    <ChevronRight className="w-4 h-4 rotate-180" /> {t('actionBack')}
                </button>
            </div>

            <div className="flex items-start gap-6 mb-8">
                <div className="w-20 h-20 rounded-2xl bg-t-surface flex items-center justify-center flex-shrink-0 overflow-hidden">
                    {identity.facePhoto ? (
                        <img src={identity.facePhoto} alt="" className="w-full h-full object-cover" />
                    ) : (
                        <User className="w-8 h-8 text-t-accent" />
                    )}
                </div>
                <div className="flex-1">
                    <h1 className="text-2xl font-bold text-t-ink">{identity.fullName}</h1>
                    <p className="text-sm text-t-dim mt-1">
                        {identity.gender === 'male' ? t('genderMale')
                            : identity.gender === 'female' ? t('genderFemale')
                                : identity.gender === 'non-binary' ? t('genderNonBinary')
                                    : t('genderOther')} · {identity.birthDate} · {identity.nationality}
                    </p>
                    <p className="text-sm text-t-dim mt-2">{identity.bio}</p>
                </div>
                <div className="flex items-center gap-4">
                    <button onClick={onEdit} className="text-t-dim hover:text-t-ink text-sm flex items-center gap-1">
                        <Pencil className="w-4 h-4" /> {t('actionEdit')}
                    </button>
                    <ConfirmDeleteButton onConfirm={onDelete} className="text-t-alert hover:text-t-alert text-sm flex items-center gap-1" />
                </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4 mb-8">
                <div className="vw-card p-4">
                    <p className="text-xs font-medium text-t-dim mb-2">{t('vaultContact')}</p>
                    <div className="space-y-1.5">
                        <div className="flex items-center gap-2 text-sm text-t-ink">
                            <span className="text-t-dim text-xs w-16">{t('fieldEmail')}</span> {identity.email}
                        </div>
                        <div className="flex items-center gap-2 text-sm text-t-ink">
                            <span className="text-t-dim text-xs w-16">{t('fieldPhone')}</span> {identity.phone}
                        </div>
                    </div>
                </div>
                <div className="vw-card p-4">
                    <p className="text-xs font-medium text-t-dim mb-2">{t('sectionAddress')}</p>
                    <div className="text-sm text-t-ink space-y-0.5">
                        <p>{identity.address.street}</p>
                        <p>{identity.address.city}, {identity.address.state} {identity.address.zipCode}</p>
                        <p>{identity.address.country}</p>
                    </div>
                </div>
            </div>

            <div className="flex items-center justify-between mb-4">
                <h2 className="text-lg font-semibold text-t-ink">{t('vaultLinkedItems', { n: String(items.length) })}</h2>
                <div className="flex items-center gap-2">
                    <button onClick={() => setShowAssignList(!showAssignList)} className="text-xs text-t-accent hover:underline">
                        {showAssignList ? t('actionCancel') : t('vaultAssignExisting')}
                    </button>
                    <button onClick={onCreateItem} className="flex items-center gap-1 text-xs text-t-accent hover:underline">
                        <Plus className="w-3 h-3" /> {t('vaultNewItem')}
                    </button>
                </div>
            </div>

            {showAssignList && unassignedItems.length > 0 && (
                <div className="vw-card p-3 mb-4 space-y-1">
                    {unassignedItems.map((item) => (
                        <div key={item.id} className="flex items-center justify-between p-2 hover:bg-t-surface rounded-xl cursor-pointer" onClick={() => { onAssignItem(item.id); setShowAssignList(false); }}>
                            <div className="flex items-center gap-2">
                                <span className="text-xs text-t-dim">{TYPE_NAME(kindOf(item))}</span>
                                <span className="text-sm text-t-ink">{item.metadata.label}</span>
                            </div>
                            <Plus className="w-3 h-3 text-t-accent" />
                        </div>
                    ))}
                </div>
            )}

            {items.length === 0 ? (
                <p className="text-sm text-t-dim py-8 text-center">{t('vaultNoLinkedItems')}</p>
            ) : (
                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                    {items.map((item) => (
                        <div key={item.id} className="vw-card p-4 group">
                            <div className="flex items-start justify-between">
                                <div className="flex items-center gap-3 flex-1 min-w-0 cursor-pointer" onClick={() => onEditItem(item)}>
                                    <div className="flex-shrink-0">
                                        <ItemIcon item={item} />
                                    </div>
                                    <div className="min-w-0">
                                        <div className="text-sm font-medium text-t-ink truncate">{item.metadata.label}</div>
                                        <div className="text-xs text-t-dim">{TYPE_NAME(kindOf(item))}</div>
                                    </div>
                                </div>
                                <button onClick={() => onUnassignItem(item.id)} className="text-t-dim hover:text-t-alert opacity-0 group-hover:opacity-100 focus:opacity-100 transition-opacity text-xs" aria-label={t('vaultUnassign')} title={t('vaultUnassign')}>
                                    <X className="w-3.5 h-3.5" />
                                </button>
                            </div>
                        </div>
                    ))}
                </div>
            )}
        </div>
    );
}
