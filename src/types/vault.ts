export type ItemType = 'login' | 'address' | 'card' | 'totp' | 'passkey' | 'note';

/** Anything the fixed fields have no place for: a PIN, a security question, a second code. */
export interface CustomField {
    name: string;
    value: string;
    type: 'text' | 'hidden' | 'totp';
}

export interface PasswordHistoryEntry {
    password: string;
    /** When it stopped being the current password. */
    changedAt: string;
}

/**
 * Extras any item can carry. They sit in the encrypted half of the envelope,
 * and clients that predate them keep them untouched, because every client
 * rewrites `data` as a whole object.
 */
export interface ItemExtras {
    customFields?: CustomField[];
}

/**
 * `url` is stored without a scheme (see `utils/domain.normalizeStoredUrl`).
 *
 * Email and username are separate because many sites accept one and not the
 * other, and cramming both into one field means autofill has to guess. Either
 * may be empty; `email` is the common case and the one the editor shows first.
 * Records written before v2.1 have only `username`, which still loads.
 */
export interface LoginItem extends ItemExtras {
    url: string;
    username: string;
    email?: string;
    password: string;
    notes?: string;
    /** A base32 secret, or a whole `otpauth://` address. */
    totpSecret?: string;
    /** Further sites this login is for, stored like `url`. */
    urls?: string[];
    /** Newest first, `PASSWORD_HISTORY_LIMIT` at most. */
    passwordHistory?: PasswordHistoryEntry[];
}

export const PASSWORD_HISTORY_LIMIT = 10;

export interface NoteItem extends ItemExtras {
    text: string;
}

/** The identifier to show for a login, preferring whichever is filled. */
export function loginIdentifier(login: LoginItem): string {
    return login.email || login.username || '';
}

export interface AddressItem extends ItemExtras {
    fullName: string;
    street: string;
    city: string;
    state: string;
    zipCode: string;
    country: string;
    phone?: string;
}

export interface CardItem extends ItemExtras {
    holderName: string;
    cardNumber: string;
    expiryMonth: string;
    expiryYear: string;
    cvv: string;
    notes?: string;
}

export interface TotpItem extends ItemExtras {
    label: string;
    secret: string;
    issuer?: string;
    digits: number;
    period: number;
    algorithm: 'SHA1' | 'SHA256' | 'SHA512';
}

/**
 * A WebAuthn credential the extension can actually assert with.
 *
 * The original five fields are kept under their old names so records created
 * by the manual passkey editor before v2.1 still load. Everything the
 * authenticator added is optional and defaulted on read.
 *
 * `privateKey` is base64url PKCS#8 (P-256) and `publicKey` base64url SPKI.
 * Both live inside the encrypted envelope like any other item field.
 */
export interface PasskeyItem extends ItemExtras {
    rpId: string;
    credentialId: string;
    privateKey: string;
    userHandle: string;
    notes?: string;
    rpName?: string;
    publicKey?: string;
    userName?: string;
    userDisplayName?: string;
    /** COSE algorithm identifier; -7 (ES256) is all this authenticator issues. */
    algorithm?: number;
    /** True for credentials created by this extension's authenticator. */
    createdByAuthenticator?: boolean;
    createdAt?: string;
}

export type VaultItemData = LoginItem | AddressItem | CardItem | TotpItem | PasskeyItem | NoteItem;

export interface VaultItemMetadata {
    label: string;
    domain?: string;
    /** Normalized stored URL, kept in the clear so page matching can rank without decrypting. */
    url?: string;
    /** A login's other sites, in the clear for the same reason as `url`. */
    urls?: string[];
    iconRef?: string;
    tags: string[];
    /** Shown as "pinned". */
    favorite: boolean;
    /** When the item was moved to the trash. In the clear so a trashed login is skipped without decrypting it. */
    trashedAt?: string;
}

export interface VaultItem {
    id: string;
    itemType: ItemType;
    data: VaultItemData;
    metadata: VaultItemMetadata;
    identityId: string | null;
    createdAt: string;
    updatedAt: string;
    authorDeviceId: string;
    deletedAt: string | null;
    lastUsedAt: string | null;
}

export interface GeneratorOptions {
    mode: 'random' | 'memorable' | 'token';
    random: { length: number; uppercase: boolean; lowercase: boolean; numbers: boolean; symbols: boolean; standardSymbolsOnly: boolean };
    memorable: { wordCount: number; delimiter: string; capitalize: boolean; suffixType: 'none' | 'numeric' | 'alphanumeric'; suffixLength: number };
}

export interface VaultSettings {
    autoLockMinutes: number;
    autoFillEnabled: boolean;
    autoDetectEnabled: boolean;
    defaultPasswordLength: number;
    defaultPasswordComplexity: 'medium' | 'high' | 'maximum';
    defaultGeneratorPreset: string;
    /** The generator as it was last set, in the extension and in pages alike. */
    generator?: GeneratorOptions;
    vaultSectionName: string;
    generationEndpointUrl: string;
    autoAssignItemsToIdentity: boolean;
    /**
     * When false, WebAuthn ceremonies are handed straight back to the browser
     * so the user's platform authenticator or security key still works.
     */
    passkeysEnabled: boolean;
    /** Offer to save a login after a form is submitted. */
    savePromptEnabled: boolean;
    /** Hosts where nothing is suggested, filled or offered for saving. */
    excludedSites: string[];
    /** The small button inside sign-in fields that opens the suggestions. */
    fieldIconEnabled: boolean;
    /** Copies the current one-time code after a login that has one is filled. */
    autoCopyTotp: boolean;
    theme: 'system' | 'light' | 'dark';
    // The vault-warden this account syncs to, tailnet-only. Encrypted envelopes
    // are pushed here instead of to a cloud API.
    syncServerUrl: string;
    /**
     * Machine-automation token for a vault-warden running on this machine.
     *
     * Blank for a normal install: the tailnet is the authentication. Only sent
     * to a loopback `syncServerUrl` (see `api/local-client.ts`).
     */
    syncLocalToken: string;
}

export const DEFAULT_SETTINGS: VaultSettings = {
    autoLockMinutes: 5,
    autoFillEnabled: true,
    autoDetectEnabled: true,
    defaultPasswordLength: 20,
    defaultPasswordComplexity: 'maximum',
    defaultGeneratorPreset: 'classic',
    vaultSectionName: 'Vault',
    generationEndpointUrl: '',
    autoAssignItemsToIdentity: true,
    passkeysEnabled: true,
    savePromptEnabled: true,
    excludedSites: [],
    fieldIconEnabled: true,
    autoCopyTotp: true,
    theme: 'system',
    // greencloud over the tailnet. Nothing runs on 127.0.0.1 on a workstation,
    // and an always-on host is what lets the phone reach the vault when this
    // machine is asleep.
    syncServerUrl: 'https://warden.vaultwares.ca/v1',
    syncLocalToken: '',
};
