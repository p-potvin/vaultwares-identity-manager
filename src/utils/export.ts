import type { VaultItem, LoginItem, CardItem, AddressItem, TotpItem, PasskeyItem } from '../types';
import { folderOf, isTrashed, kindOf, noteText, sitesOf, totpOf } from './items';

/** An address any authenticator reads, with everything the codes depend on. */
function totpUri(item: VaultItem, name: string): string {
    const totp = totpOf(item);
    if (!totp) return '';
    return `otpauth://totp/${encodeURIComponent(name)}?secret=${encodeURIComponent(totp.secret)}&digits=${totp.digits}&period=${totp.period}&algorithm=${totp.algorithm}`;
}

export function escapeCsvField(val: unknown): string {
    if (val === null || val === undefined) return '';
    const str = String(val);
    if (str.includes('"') || str.includes(',') || str.includes('\n') || str.includes('\r')) {
        return `"${str.replace(/"/g, '""')}"`;
    }
    return str;
}

export function vaultItemsToCsv(items: VaultItem[]): string {
    const headers = [
        'title',
        'type',
        'username',
        'email',
        'password',
        'totp_uri',
        'urls',
        'vault',
        'pinned',
        'note',
        'created_at',
        'modified_at',
    ];

    const rows: string[] = [headers.join(',')];

    for (const item of items) {
        if (item.deletedAt || isTrashed(item)) continue;

        let username = '';
        let email = '';
        let password = '';
        let totp = '';
        let urls = '';
        let note = '';

        switch (item.itemType) {
            case 'login': {
                const login = item.data as LoginItem;
                username = login.username ?? '';
                email = login.email ?? '';
                password = login.password ?? '';
                totp = totpUri(item, `${item.metadata.label}:${email || username || 'Account'}`);
                urls = sitesOf(item).map(site => (site.startsWith('http') ? site : `https://${site}`)).join(',');
                note = login.notes ?? '';
                break;
            }
            case 'totp': {
                totp = totpUri(item, (item.data as TotpItem).label || item.metadata.label);
                break;
            }
            case 'card': {
                const card = item.data as CardItem;
                username = card.holderName;
                note = [
                    `Card: ${card.cardNumber}`,
                    `Exp: ${card.expiryMonth}/${card.expiryYear}`,
                    card.notes ?? '',
                ].filter(Boolean).join('\n');
                break;
            }
            case 'address': {
                const addr = item.data as AddressItem;
                username = addr.fullName;
                note = [addr.street, `${addr.city}, ${addr.state} ${addr.zipCode}`, addr.country, addr.phone ?? ''].filter(Boolean).join('\n');
                break;
            }
            case 'passkey': {
                const pk = item.data as PasskeyItem;
                username = pk.userName ?? '';
                urls = pk.rpId ? `https://${pk.rpId}` : '';
                note = pk.notes ?? `Passkey (${pk.credentialId})`;
                break;
            }
        }

        if (kindOf(item) === 'note') note = noteText(item);
        // The file has no column for them, so they go where they can be read.
        const custom = (item.data.customFields ?? []).map(field => `${field.name}: ${field.value}`).join('\n');
        note = [note, custom].filter(Boolean).join('\n');

        const row = [
            escapeCsvField(item.metadata.label),
            escapeCsvField(kindOf(item)),
            escapeCsvField(username),
            escapeCsvField(email),
            escapeCsvField(password),
            escapeCsvField(totp),
            escapeCsvField(urls),
            escapeCsvField(folderOf(item)),
            escapeCsvField(item.metadata.favorite ? 'true' : 'false'),
            escapeCsvField(note),
            escapeCsvField(item.createdAt),
            escapeCsvField(item.updatedAt),
        ];

        rows.push(row.join(','));
    }

    return rows.join('\r\n');
}

export function downloadVaultCsv(
    items: VaultItem[],
    filename = `vaultwares_export_${new Date().toISOString().split('T')[0]}.csv`,
): void {
    const csvContent = vaultItemsToCsv(items);
    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
}
