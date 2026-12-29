import { useEffect, useState } from 'react';

/**
 * Site icons from the browser's own cache of sites already visited.
 *
 * They used to come from google.com/s2/favicons, which told Google every site
 * the vault holds a login for. The browser's copy never leaves the machine; a
 * site it has not seen simply shows its letter tile. Firefox has no such
 * service, so it always shows the tiles.
 */
const cache = new Map<string, Promise<string | null>>();
let blank: Promise<string> | null = null;

function address(host: string): string {
    return `${chrome.runtime.getURL('/_favicon/')}?pageUrl=${encodeURIComponent(`https://${host}/`)}&size=32`;
}

async function read(host: string): Promise<{ url: string; bytes: string }> {
    const response = await fetch(address(host));
    if (!response.ok) throw new Error('no icon');
    const blob = await response.blob();
    const bytes = new Uint8Array(await blob.arrayBuffer());
    return { url: URL.createObjectURL(blob), bytes: bytes.join() };
}

function siteIcon(host: string): Promise<string | null> {
    let found = cache.get(host);
    if (!found) {
        found = (async () => {
            try {
                // An unknown site gets a grey globe; ours is the better stand-in.
                blank ??= read('nothing.invalid').then(icon => icon.bytes);
                const icon = await read(host);
                return icon.bytes === await blank ? null : icon.url;
            } catch {
                return null;
            }
        })();
        cache.set(host, found);
    }
    return found;
}

const supported = typeof chrome !== 'undefined' && !!chrome.runtime?.getURL && chrome.runtime.getURL('').startsWith('chrome-extension:');

export function useSiteIcon(host: string): string | null {
    const [url, setUrl] = useState<string | null>(null);
    useEffect(() => {
        let current = true;
        setUrl(null);
        if (host && supported) void siteIcon(host).then(found => { if (current) setUrl(found); });
        return () => { current = false; };
    }, [host]);
    return url;
}
