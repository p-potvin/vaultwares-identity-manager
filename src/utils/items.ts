/**
 * What an item is and how it is found, shown and judged. No storage and no UI:
 * the background, the popup, the vault page and the tests share it.
 */
import type {
    VaultItem, VaultItemMetadata, ItemType, LoginItem, CardItem, AddressItem, TotpItem, PasskeyItem, NoteItem,
} from '../types';
import { loginIdentifier } from '../types';
import { getHost, getRegistrableDomain, matchStrength, MATCH_NONE } from './domain';
import { measurePasswordStrength } from './password-generator';
import { readTotp, type TotpParams } from './totp';

/* ------------------------------------------------------------- reading */

/**
 * The type to present. Imports from before notes had a type of their own
 * stored them as a login holding nothing but notes.
 */
export function kindOf(item: Pick<VaultItem, 'itemType' | 'data'>): ItemType {
    if (item.itemType !== 'login') return item.itemType;
    const { url, username, email, password, totpSecret, notes } = item.data as LoginItem;
    return notes && !url && !username && !email && !password && !totpSecret ? 'note' : 'login';
}

export function noteText(item: VaultItem): string {
    return item.itemType === 'note' ? (item.data as NoteItem).text : (item.data as LoginItem).notes ?? '';
}

/** Every site a login is for, the main one first. */
export function sitesOf(item: VaultItem): string[] {
    if (item.itemType === 'passkey') return [(item.data as PasskeyItem).rpId].filter(Boolean);
    if (item.itemType !== 'login') return [];
    const { url, urls } = item.data as LoginItem;
    return [url || item.metadata.domain || '', ...(urls ?? [])].filter(Boolean);
}

/**
 * How well an item fits a page. A site saved with a subdomain is for that
 * subdomain alone (and what is under it); one saved without is for all of them.
 */
export function siteStrength(item: VaultItem, pageUrl: string): number {
    return Math.max(MATCH_NONE, ...sitesOf(item).map(site => matchStrength(site, pageUrl)));
}

export function totpOf(item: VaultItem): TotpParams | null {
    if (item.itemType === 'login') return readTotp((item.data as LoginItem).totpSecret);
    if (item.itemType !== 'totp') return null;
    const { secret, digits, period, algorithm } = item.data as TotpItem;
    const read = readTotp(secret);
    if (!read) return null;
    return /^otpauth:/i.test(secret.trim()) ? read
        : { secret: read.secret, digits: digits || 6, period: period || 30, algorithm: algorithm || 'SHA1' };
}

export function subtitleOf(item: VaultItem): string {
    switch (kindOf(item)) {
        case 'login': return loginIdentifier(item.data as LoginItem) || getHost(sitesOf(item)[0] ?? '');
        case 'card': return maskCard((item.data as CardItem).cardNumber);
        case 'address': {
            const { fullName, city } = item.data as AddressItem;
            return [fullName, city].filter(Boolean).join(' · ');
        }
        case 'totp': return (item.data as TotpItem).issuer || (item.data as TotpItem).label || '';
        case 'passkey': return (item.data as PasskeyItem).userName || (item.data as PasskeyItem).rpId;
        case 'note': return noteText(item).split('\n').map(line => line.trim()).find(line => line && line !== item.metadata.label) ?? '';
        default: return '';
    }
}

export function maskCard(number: string | undefined): string {
    const digits = (number ?? '').replace(/\D/g, '');
    return digits ? `•••• ${digits.slice(-4)}` : '';
}

export const isTrashed = (item: VaultItem): boolean => !!item.metadata.trashedAt;

/* ------------------------------------------------------------- folders */

/**
 * A folder (a "vault" in Proton Pass) is a `vault:Name` tag. The Proton import
 * has always written it, so vaults imported long ago show up as they were.
 */
const FOLDER_TAG = 'vault:';

export function folderOf(item: Pick<VaultItem, 'metadata'>): string {
    return (item.metadata.tags ?? []).find(tag => tag.startsWith(FOLDER_TAG))?.slice(FOLDER_TAG.length) ?? '';
}

export function withFolder(metadata: VaultItemMetadata, folder: string): VaultItemMetadata {
    const tags = (metadata.tags ?? []).filter(tag => !tag.startsWith(FOLDER_TAG));
    const name = folder.trim();
    return { ...metadata, tags: name ? [...tags, FOLDER_TAG + name] : tags };
}

export function foldersOf(items: VaultItem[]): { name: string; count: number }[] {
    const counts = new Map<string, number>();
    for (const item of items) {
        const name = folderOf(item);
        if (name) counts.set(name, (counts.get(name) ?? 0) + 1);
    }
    return [...counts].map(([name, count]) => ({ name, count })).sort((a, b) => a.name.localeCompare(b.name));
}

/* ----------------------------------------------------- search and order */

const fold = (text: string): string => text.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();

/** Everything about an item a person might remember it by. Never a secret. */
function searchText(item: VaultItem): string {
    const parts: (string | undefined)[] = [item.metadata.label, ...sitesOf(item), folderOf(item)];
    const data = item.data;
    switch (item.itemType) {
        case 'login': parts.push((data as LoginItem).email, (data as LoginItem).username, (data as LoginItem).notes); break;
        case 'card': parts.push((data as CardItem).holderName, (data as CardItem).cardNumber.slice(-4), (data as CardItem).notes); break;
        case 'address': parts.push(...Object.values(data).filter((v): v is string => typeof v === 'string')); break;
        case 'totp': parts.push((data as TotpItem).issuer, (data as TotpItem).label); break;
        case 'passkey': parts.push((data as PasskeyItem).userName, (data as PasskeyItem).userDisplayName, (data as PasskeyItem).rpName); break;
        case 'note': parts.push((data as NoteItem).text); break;
    }
    for (const field of data.customFields ?? []) parts.push(field.name, field.type === 'text' ? field.value : '');
    return fold(parts.filter(Boolean).join('\n'));
}

/**
 * Items holding every word typed, those whose name starts with it first.
 * Accents and case do not matter: "quebec" finds "Hydro-Québec".
 */
export function searchItems(items: VaultItem[], query: string): VaultItem[] {
    const words = fold(query).split(/\s+/).filter(Boolean);
    if (words.length === 0) return items;
    const rank = (item: VaultItem) => {
        const label = fold(item.metadata.label);
        return label.startsWith(words[0]) ? 0 : label.includes(words[0]) ? 1 : 2;
    };
    return items
        .filter(item => { const text = searchText(item); return words.every(word => text.includes(word)); })
        .map(item => ({ item, rank: rank(item) }))
        .sort((a, b) => a.rank - b.rank)
        .map(({ item }) => item);
}

export type SortKey = 'recent' | 'name' | 'created';

export const recencyOf = (item: VaultItem): string =>
    [item.lastUsedAt ?? '', item.updatedAt].sort().pop() ?? '';

export function sortItems(items: VaultItem[], sort: SortKey): VaultItem[] {
    const byName = (a: VaultItem, b: VaultItem) => a.metadata.label.localeCompare(b.metadata.label, undefined, { sensitivity: 'base', numeric: true });
    const compare = sort === 'name' ? byName
        : sort === 'created' ? (a: VaultItem, b: VaultItem) => b.createdAt.localeCompare(a.createdAt) || byName(a, b)
        : (a: VaultItem, b: VaultItem) => recencyOf(b).localeCompare(recencyOf(a)) || byName(a, b);
    return [...items].sort(compare);
}

export type SectionKey = 'pinned' | 'today' | 'week' | 'month' | 'older' | string;

/** Pinned first, then by day for the two date orders and by letter for the name order. */
export function groupItems(items: VaultItem[], sort: SortKey, now: Date = new Date()): { key: SectionKey; items: VaultItem[] }[] {
    const midnight = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
    const DAY = 86_400_000;
    const keyFor = (item: VaultItem): SectionKey => {
        if (item.metadata.favorite) return 'pinned';
        if (sort === 'name') {
            const first = fold(item.metadata.label.trim())[0]?.toUpperCase() ?? '#';
            return /[A-Z]/.test(first) ? first : '#';
        }
        const at = new Date(sort === 'created' ? item.createdAt : recencyOf(item)).getTime();
        return at >= midnight ? 'today' : at >= midnight - 6 * DAY ? 'week' : at >= midnight - 29 * DAY ? 'month' : 'older';
    };
    const groups = new Map<SectionKey, VaultItem[]>();
    for (const item of sortItems(items, sort)) {
        const key = keyFor(item);
        const group = groups.get(key);
        if (group) group.push(item); else groups.set(key, [item]);
    }
    const pinned = groups.get('pinned');
    groups.delete('pinned');
    return [...(pinned ? [{ key: 'pinned', items: pinned }] : []), ...[...groups].map(([key, group]) => ({ key, items: group }))];
}

/* -------------------------------------------------------------- health */

/**
 * Widely used sites that offer authenticator-app codes. Deliberately short:
 * telling someone to turn on a feature a site does not have is worse than
 * missing one.
 */
const OFFERS_TOTP = new Set([
    'amazon.com', 'amazon.ca', 'bitbucket.org', 'binance.com', 'cloudflare.com', 'coinbase.com', 'digitalocean.com',
    'discord.com', 'docker.com', 'dropbox.com', 'ea.com', 'epicgames.com', 'evernote.com', 'facebook.com', 'figma.com',
    'github.com', 'gitlab.com', 'godaddy.com', 'google.com', 'heroku.com', 'hetzner.com', 'instagram.com', 'kraken.com',
    'linkedin.com', 'linode.com', 'live.com', 'mailchimp.com', 'microsoft.com', 'namecheap.com', 'nintendo.com',
    'npmjs.com', 'ovh.com', 'patreon.com', 'paypal.com', 'pinterest.com', 'proton.me', 'pypi.org', 'reddit.com',
    'shopify.com', 'slack.com', 'snapchat.com', 'stripe.com', 'synology.com', 'teamviewer.com', 'tumblr.com',
    'twitch.tv', 'twitter.com', 'ubisoft.com', 'wordpress.com', 'x.com', 'yahoo.com', 'zoho.com', 'zoom.us',
]);

export interface HealthReport {
    weak: VaultItem[];
    /** Logins sharing one password, largest group first. */
    reused: VaultItem[][];
    missingTotp: VaultItem[];
}

export function checkHealth(items: VaultItem[]): HealthReport {
    const live = items.filter(item => !isTrashed(item));
    const logins = live.filter(item => item.itemType === 'login' && (item.data as LoginItem).password);
    const byPassword = new Map<string, VaultItem[]>();
    for (const item of logins) {
        const { password } = item.data as LoginItem;
        byPassword.set(password, [...(byPassword.get(password) ?? []), item]);
    }
    const passkeyDomains = new Set(live.filter(i => i.itemType === 'passkey').map(i => getRegistrableDomain((i.data as PasskeyItem).rpId)));
    return {
        weak: sortItems(logins.filter(item => measurePasswordStrength((item.data as LoginItem).password) < 2), 'name'),
        reused: [...byPassword.values()].filter(group => group.length > 1)
            .map(group => sortItems(group, 'name')).sort((a, b) => b.length - a.length),
        missingTotp: sortItems(logins.filter(item => {
            const domain = getRegistrableDomain(sitesOf(item)[0] ?? '');
            return OFFERS_TOTP.has(domain) && !(item.data as LoginItem).totpSecret && !passkeyDomains.has(domain);
        }), 'name'),
    };
}

/** Passkeys saved for the same account as a login, to show the two together. */
export function passkeysFor(login: VaultItem, items: VaultItem[]): VaultItem[] {
    if (login.itemType !== 'login') return [];
    const domains = new Set(sitesOf(login).map(getRegistrableDomain));
    const { email, username } = login.data as LoginItem;
    const names = [email, username].filter(Boolean).map(v => v!.trim().toLowerCase());
    return items.filter(item => {
        if (item.itemType !== 'passkey' || isTrashed(item)) return false;
        const { rpId, userName } = item.data as PasskeyItem;
        return domains.has(getRegistrableDomain(rpId)) && !!userName && names.includes(userName.trim().toLowerCase());
    });
}
