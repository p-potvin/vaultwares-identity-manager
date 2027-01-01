/**
 * Page agent: detects credential forms, offers vault entries, fills them, and
 * offers to save what the user submits.
 *
 * Runs at document_idle in the isolated world. The passkey authenticator is a
 * separate pair of scripts (`webauthn-inject` / `webauthn-bridge`) because it
 * has to be in place at document_start.
 */

import {
    codeBoxes,
    detectForms,
    formForElement,
    fillForm,
    fillField,
    isVisible,
    isSearchOrNonAuthField,
    type DetectedForm,
    type DetectedField,
    type FieldRole,
} from './detect';
import { showMenu, closeMenu, isMenuOpen, isAnchorAlive, type MenuEntry } from './menu';
import { showFieldIcon, hideFieldIcon } from './field-icon';
import { showSavePrompt } from './save-prompt';
import { setPageTheme } from './tokens';
import { showTotpPrompt, copyWithNotice, isTotpPromptOpen } from './totp-prompt';
import { conditionalRequest, onConditionalOffer } from '../webauthn/conditional';
import { t } from '../i18n/strings';
// Static: a dynamic import() from a content script loads its chunk with a
// <script> tag, which runs in the page's world rather than this one.
import { generateWith, generatorOptions } from '../utils/password-generator';
import { generateTotpCode } from '../utils/totp';
import { kindOf, passkeysFor, subtitleOf, totpOf } from '../utils/items';
import { loginIdentifier } from '../types';
import type { VaultItem, LoginItem, CardItem, AddressItem, PasskeyItem, VaultSettings, Identity } from '../types';

/** The item's current code, never its secret: the secret would hand the page every future code. */
function codeOf(item: VaultItem): string {
    const totp = totpOf(item);
    return totp ? generateTotpCode(totp.secret, totp) : '';
}

interface IdentifierSuggestion {
    value: string;
    kind: 'email' | 'username';
    uses: number;
    lastUsedAt: string | null;
}

interface PageIdentity {
    identity: Identity;
    linkedToDomain: boolean;
}

const RESCAN_DEBOUNCE_MS = 300;

/** Roles worth opening the menu for when focused. */
const TRIGGER_ROLES: ReadonlySet<FieldRole> = new Set<FieldRole>([
    'username', 'email', 'password', 'newPassword', 'passwordConfirm', 'totp', 'cardNumber',
]);

interface PendingSaveDecision {
    status: 'new' | 'existing' | 'locked';
    itemId?: string;
    samePassword?: boolean;
}

function send<T>(type: string, payload?: unknown): Promise<{ success: boolean; data?: T; error?: string; locked?: boolean }> {
    return new Promise(resolve => {
        chrome.runtime.sendMessage({ type, payload }, response => {
            if (chrome.runtime.lastError) {
                resolve({ success: false, error: chrome.runtime.lastError.message });
                return;
            }
            resolve(response ?? { success: false, error: 'No response' });
        });
    });
}

/* ------------------------------------------------------------------ state */

let settings: VaultSettings | null = null;
let forms: DetectedForm[] = [];
const wiredFields = new WeakSet<HTMLInputElement>();
const passkeyOpeners = new WeakMap<Element, () => void>();
let iconIntroduced = false;
let userInteracted = false;
/** Code boxes already answered, so closing the prompt is not undone by the next scan. */
const codeOffered = new WeakSet<HTMLInputElement>();

/* ---------------------------------------------------------------- filling */

/** Filling moves the focus from field to field; that is not the person asking for the menu. */
let fillingUntil = 0;

function fill(form: DetectedForm, data: Partial<Record<FieldRole, string>>): number {
    fillingUntil = Date.now() + 400;
    closeMenu();
    return fillForm(form, data);
}

function fillDataForItem(item: VaultItem): Partial<Record<FieldRole, string>> {
    switch (item.itemType) {
        case 'login': {
            const login = item.data as LoginItem;
            // A site may label its single identifier field either way, so each
            // role falls back to whichever value exists.
            const email = login.email || (login.username?.includes('@') ? login.username : '');
            const username = login.username || login.email || '';
            return {
                username,
                email: email || username,
                password: login.password || '',
                totp: codeOf(item),
            };
        }
        case 'totp':
            return { totp: codeOf(item) };
        case 'card': {
            const card = item.data as CardItem;
            return {
                cardNumber: card.cardNumber || '',
                cardHolder: card.holderName || '',
                cvv: card.cvv || '',
                // What nearly every form expects; the boxes that say otherwise
                // by their length are handled in fillField.
                expiry: card.expiryMonth && card.expiryYear ? `${card.expiryMonth}/${card.expiryYear.slice(-2)}` : '',
                expiryMonth: card.expiryMonth || '',
                expiryYear: card.expiryYear || '',
            };
        }
        case 'address': {
            const address = item.data as AddressItem;
            return {
                fullName: address.fullName || '',
                street: address.street || '',
                city: address.city || '',
                state: address.state || '',
                zipCode: address.zipCode || '',
                country: address.country || '',
                phone: address.phone || '',
            };
        }
        default:
            return {};
    }
}

/** Fills one code box, or a row of one-digit boxes. */
function fillCode(field: HTMLInputElement, code: string): void {
    fillingUntil = Date.now() + 400;
    const boxes = codeBoxes(field);
    if (boxes.length === 0) { fillField(field, code); return; }
    boxes.slice(0, code.length).forEach((box, index) => fillField(box, code[index]));
}

/**
 * A persona fills the who-are-you fields: name, contact, address. It carries no
 * password, so a login form still needs a login item — but the email is offered
 * as the identifier, which is what a persona is normally signed up with.
 */
function fillDataForIdentity(identity: Identity): Partial<Record<FieldRole, string>> {
    const [firstName = '', ...rest] = identity.fullName.trim().split(/\s+/);
    const address = identity.address ?? ({} as AddressItem);

    return {
        fullName: identity.fullName,
        firstName,
        lastName: rest.join(' '),
        email: identity.email || '',
        username: identity.email || '',
        phone: identity.phone || address.phone || '',
        birthDate: identity.birthDate || '',
        street: address.street || '',
        city: address.city || '',
        state: address.state || '',
        zipCode: address.zipCode || '',
        country: address.country || '',
    };
}

/* ------------------------------------------------------------------- menu */

/** Roles a persona can fill; used to decide whether to offer identities. */
const IDENTITY_ROLES: ReadonlySet<FieldRole> = new Set<FieldRole>([
    'fullName', 'firstName', 'lastName', 'phone', 'birthDate',
    'street', 'city', 'state', 'zipCode', 'country',
]);

/** Matches for this page, ranked by the background: this exact host, then the domain above it, each by last use. */
async function pageMatches(): Promise<{ matches: VaultItem[]; locked: boolean }> {
    const response = await send<VaultItem[]>('GET_PAGE_MATCHES', { url: window.location.href });
    return { matches: response.data ?? [], locked: !!response.locked };
}

function accountLabel(item: VaultItem): string {
    return [item.metadata.label, item.itemType === 'login' ? loginIdentifier(item.data as LoginItem) : ''].filter(Boolean).join(' · ');
}

/** Offers the code for a page that asks for one. Quiet when there is none. */
async function offerCode(field: HTMLInputElement): Promise<boolean> {
    const { matches } = await pageMatches();
    // The one used last: after a password step, that is the account being signed in to.
    const [item] = matches.filter(candidate => totpOf(candidate))
        .sort((a, b) => (b.lastUsedAt ?? '').localeCompare(a.lastUsedAt ?? ''));
    const totp = item && totpOf(item);
    if (!totp || !field.isConnected) return false;
    showTotpPrompt({
        accountLabel: accountLabel(item),
        totp,
        onFill: code => {
            fillCode(field, code);
            void send('UPDATE_ITEM_LAST_USED', { itemId: item.id });
        },
    });
    return true;
}

/** Fills an item, then deals with its 2FA code: a box here, a box that appears next, or the clipboard. */
function useItem(form: DetectedForm, item: VaultItem): void {
    fill(form, fillDataForItem(item));
    void send('UPDATE_ITEM_LAST_USED', { itemId: item.id });
    const code = codeOf(item);
    if (code && settings?.autoCopyTotp && !form.fields.some(field => field.role === 'totp')) {
        void copyWithNotice(code, t('codeCopied'));
    }
}

async function openMenuFor(field: DetectedField): Promise<void> {
    if (isSearchOrNonAuthField(field.element)) return;
    const form = formForElement(forms, field.element) ?? formForElement(forms = detectForms(), field.element);
    if (!form) return;

    if (field.role === 'totp') {
        if (!isTotpPromptOpen()) await offerCode(field.element);
        return;
    }

    // Sign-up forms get the addresses the user already uses elsewhere: there is
    // no saved login to fill yet, but people reuse a handful of identifiers.
    const wantsIdentifierSuggestions = form.kind === 'signup'
        && (field.role === 'email' || field.role === 'username');
    // Personas where the form has fields for one, rather than on a bare
    // username and password pair.
    const wantsIdentity = form.fields.some(f => IDENTITY_ROLES.has(f.role));

    const typed = field.element.value;
    const [{ matches, locked }, identityResponse, suggestionResponse] = await Promise.all([
        pageMatches(),
        wantsIdentity ? send<PageIdentity[]>('GET_PAGE_IDENTITIES', { url: window.location.href }) : null,
        wantsIdentifierSuggestions ? send<IdentifierSuggestion[]>('GET_IDENTIFIER_SUGGESTIONS') : null,
    ]);

    // Passkeys the page is waiting for, picked here in one step.
    const signIn = form.kind === 'payment' || locked ? null : conditionalRequest();
    if (signIn?.locked) await signIn.refresh();
    const passkeyEntries: MenuEntry[] = (signIn?.accounts ?? []).map(account => ({
        id: `passkey:${account.credentialId}`,
        label: account.userDisplayName || account.userName,
        sublabel: account.userName !== account.userDisplayName ? account.userName : window.location.hostname,
        badge: t('typePasskey'),
        onChoose: () => signIn!.choose(account.credentialId),
    }));

    const wanted = form.kind === 'payment' ? ['card'] : ['login'];
    const passkeys = matches.filter(item => item.itemType === 'passkey');
    const itemEntries: MenuEntry[] = matches
        .filter(item => wanted.includes(kindOf(item)))
        .map(item => ({
            id: item.id,
            label: item.metadata.label,
            sublabel: subtitleOf(item),
            badge: [passkeysFor(item, passkeys).length > 0 && t('typePasskey'), item.itemType === 'login' && totpOf(item) && '2FA'].filter(Boolean).join(' · ') || undefined,
            onChoose: () => useItem(form, item),
        }));

    const identityEntries: MenuEntry[] = (identityResponse?.data ?? []).map(({ identity }) => ({
        id: `identity:${identity.id}`,
        label: identity.fullName || identity.email,
        sublabel: [identity.email, identity.address?.city].filter(Boolean).join(' · '),
        group: t('menuIdentitiesGroup'),
        onChoose: () => {
            fill(form, fillDataForIdentity(identity));
            void send('TOUCH_IDENTITY', { id: identity.id });
        },
    }));

    const suggestionEntries: MenuEntry[] = (suggestionResponse?.data ?? [])
        // An email fits a username box, but a bare username does not fit an
        // email box.
        .filter(s => field.role === 'username' || s.kind === 'email')
        .slice(0, 5)
        .map(s => ({
            id: `suggest:${s.value}`,
            label: s.value,
            sublabel: s.uses === 1 ? t('menuSuggestUsedOnce') : t('menuSuggestUsedCount', { count: String(s.uses) }),
            // Only the focused box: the rest of a sign-up form is the user's to
            // fill, or a persona's.
            onChoose: () => { fill({ ...form, fields: [field] }, { [field.role]: s.value }); },
        }));

    /*
     * A generated password, offered where a new one is actually being set.
     * Without this the only way to get one was to open the popup, generate,
     * copy, and paste back — at which point most people just type something
     * they already use.
     */
    const generated: MenuEntry[] = [];
    const settingPassword = field.role === 'newPassword' || field.role === 'passwordConfirm'
        || (field.role === 'password' && form.kind === 'signup');
    if (settingPassword && !locked) {
        const password = await generateWith(generatorOptions({ generator: settings?.generator, defaultGeneratorPreset: settings?.defaultGeneratorPreset ?? '' }));
        generated.push({
            id: 'generate-password',
            label: t('menuGeneratePassword'),
            sublabel: password,
            secret: true,
            onChoose: () => {
                fill(form, form.kind === 'signup'
                    // Confirm boxes get the same value: a mismatch is the most
                    // common way a generated password fails to take.
                    ? { password, newPassword: password, passwordConfirm: password }
                    : { newPassword: password, passwordConfirm: password });
                void send('REMEMBER_GENERATED_PASSWORD', { password });
            },
        });
    }

    const entries = settingPassword ? generated
        : form.kind === 'signup' ? [...passkeyEntries, ...suggestionEntries, ...identityEntries, ...itemEntries]
        : [...passkeyEntries, ...itemEntries, ...identityEntries];

    // Nothing to offer means nothing in the way.
    if (!locked && entries.length === 0) return;
    // The answer can arrive after the person has moved on.
    const root = field.element.getRootNode() as Document | ShadowRoot;
    if (root.activeElement !== field.element || field.element.value !== typed) return;

    showMenu({
        anchor: field.element,
        entries: locked ? [] : entries,
        emptyMessage: locked ? t('menuLocked') : undefined,
        footerLabel: locked ? t('passkeyOpenVault') : undefined,
        onFooter: () => { void send('OPEN_VAULT_UNLOCK'); },
        filterOnInput: field.element.type !== 'password',
    });
}

/* ------------------------------------------------------------ save prompt */

function readCredentials(form: DetectedForm): { username: string; password: string } | null {
    const password = form.fields.find(f => f.role === 'password' || f.role === 'newPassword');
    if (!password?.element.value) return null;

    return { username: readIdentifier(form), password: password.element.value };
}

function readIdentifier(form: DetectedForm): string {
    return ['email', 'username'].map(role => form.fields.find(f => f.role === role)?.element.value.trim()).find(Boolean) ?? '';
}

/**
 * Credentials already handed to the background this page-load, so a submit that
 * fires both a `submit` event and a button click does not queue twice.
 */
let lastQueued = '';

/**
 * Reads the fields and posts to the background *synchronously*.
 *
 * The read cannot be deferred. A submit that navigates starts tearing down this
 * document immediately; anything waiting on a timer or an await never sees the
 * field values. So the values are pulled out and the message dispatched in the
 * same task as the event, and only the prompt — which needs the background's
 * answer — is asynchronous. If the page survives, the prompt shows here; if it
 * navigates, the background is already holding the pending save for the next
 * load.
 */
function offerToSave(form: DetectedForm): void {
    if (!settings?.savePromptEnabled) return;
    if (form.kind === 'payment') return;

    const credentials = readCredentials(form);
    if (!credentials) {
        // "Enter your email, then your password": the name is on this step and
        // the password on the next, which may be another page.
        const username = form.kind === 'login' ? readIdentifier(form) : '';
        if (username) void send('NOTE_IDENTIFIER', { username });
        return;
    }

    const fingerprint = `${credentials.username}\0${credentials.password}`;
    if (fingerprint === lastQueued) return;
    lastQueued = fingerprint;

    void queueAndPrompt(credentials);
}

async function queueAndPrompt(credentials: { username: string; password: string }): Promise<void> {
    const response = await send<PendingSaveDecision>('QUEUE_SAVE_PROMPT', {
        url: window.location.href,
        ...credentials,
    });

    const decision = response.data;
    if (!decision || decision.status === 'locked') return;
    if (decision.status === 'existing' && decision.samePassword) return;
    // Inside a frame the prompt belongs on the page around it, which asks for
    // the pending save itself.
    if (window.top === window) await showPendingSave();
}

/**
 * Asks about the credentials the background is holding. On the page they were
 * typed in, or on the next one: a submit that navigates kills this script
 * before the question can be answered.
 */
async function showPendingSave(): Promise<void> {
    if (!settings?.savePromptEnabled) return;
    const { data: pending } = await send<{ url: string; username: string; label: string; decision: PendingSaveDecision } | null>('GET_PENDING_SAVE');
    if (!pending) return;
    showSavePrompt({
        mode: pending.decision.status === 'existing' ? 'update' : 'save',
        label: pending.label,
        username: pending.username,
        // The password never comes back to the page; the background has it.
        onConfirm: edited => { void send('SAVE_LOGIN_FROM_PAGE', edited); },
        onDismiss: () => { void send('CLEAR_PENDING_SAVE'); },
        onNever: () => { void send('EXCLUDE_SITE'); void send('CLEAR_PENDING_SAVE'); },
    });
}

/* ----------------------------------------------------------------- wiring */

function wireForm(form: DetectedForm): void {
    if (form.kind === 'none' || form.kind === 'address') return;
    for (const field of form.fields) {
        if (isSearchOrNonAuthField(field.element)) continue;
        if (wiredFields.has(field.element)) continue;
        if (!TRIGGER_ROLES.has(field.role)) continue;
        wiredFields.add(field.element);

        const { element } = field;
        let opening = false;
        const open = () => {
            if (!settings?.autoFillEnabled || opening) return;
            opening = true;
            void openMenuFor(field).finally(() => { opening = false; });
        };
        const icon = () => {
            if (!settings?.autoFillEnabled || !settings.fieldIconEnabled || field.role === 'totp') return;
            showFieldIcon(element, () => {
                if (isMenuOpen()) { closeMenu(); return; }
                fillingUntil = 0;
                element.focus();
                open();
            });
        };
        element.addEventListener('focus', () => {
            icon();
            if (Date.now() > fillingUntil) open();
        });
        element.addEventListener('pointerenter', icon);
        element.addEventListener('click', () => { if (!element.value && !isMenuOpen()) open(); });
        element.addEventListener('keydown', event => {
            if (event.key === 'ArrowDown' && !element.value && !isMenuOpen()) open();
        });
        passkeyOpeners.set(element, open);
        // Already focused by the page before this script got here.
        if ((element.getRootNode() as Document | ShadowRoot).activeElement === element) { icon(); open(); }
    }

    if (form.scope instanceof HTMLFormElement && !form.scope.dataset.vwSubmitWired) {
        form.scope.dataset.vwSubmitWired = '1';
        form.scope.addEventListener('submit', () => offerToSave(form), true);
    }
}

/**
 * Sites that never fire a real `submit` (most SPA login pages post via fetch)
 * still have a button the user presses. Capturing at the document level catches
 * both without needing per-site rules.
 */
function wireGlobalSubmitFallback(): void {
    document.addEventListener('input', event => {
        if (event.isTrusted) userInteracted = true;
    }, true);

    document.addEventListener('click', event => {
        const target = event.target as HTMLElement | null;
        const button = target?.closest('button, input[type=submit], [role=button]');
        if (!button) return;

        // The eye that shows the password, "forgot?", "sign in with ..." and the
        // like are buttons in the form that do not submit it.
        const words = `${button.textContent ?? ''} ${button.getAttribute('aria-label') ?? ''} ${button.getAttribute('title') ?? ''}`.toLowerCase();
        if (/show|hide|reveal|toggle|afficher|masquer|voir|forgot|oubli|cancel|annuler|google|apple|facebook|microsoft|back|retour/.test(words)) return;
        const form = forms.find(f => f.scope.contains(button) || f.scope === button);
        if (form) offerToSave(form);
    }, true);

    document.addEventListener('keydown', event => {
        if (event.key !== 'Enter') return;
        const active = document.activeElement;
        if (!(active instanceof HTMLInputElement)) return;
        const form = formForElement(forms, active);
        if (form) offerToSave(form);
    }, true);

    /*
     * Last line of defence. Some flows never produce a submit or a recognisable
     * button press — a script calls location.assign, or the user hits a custom
     * control we did not classify. `pagehide` is the final point at which the
     * field values still exist, so a filled password that was never queued gets
     * queued here.
     */
    window.addEventListener('pagehide', () => {
        if (!settings?.savePromptEnabled || !userInteracted || window.top !== window) return;
        for (const form of forms) {
            if (form.kind === 'payment') continue;
            offerToSave(form);
        }
    }, { capture: true });
}

/* ------------------------------------------------------------------ scan */

function rescan(): void {
    if (!settings?.autoDetectEnabled) return;

    forms = detectForms();
    for (const form of forms) wireForm(form);
    if (settings.autoFillEnabled) {
        // A page asking for a code: have it ready without a click.
        const code = forms.flatMap(form => form.fields).find(field => field.role === 'totp' && isVisible(field.element));
        if (code && !codeOffered.has(code.element)) {
            codeOffered.add(code.element);
            for (const box of codeBoxes(code.element)) codeOffered.add(box);
            void offerCode(code.element);
        }
        // Show where the button is before anything has the focus.
        const first = forms.find(form => form.kind === 'login')?.fields.find(field => TRIGGER_ROLES.has(field.role));
        if (first && settings.fieldIconEnabled && !iconIntroduced) {
            iconIntroduced = true;
            first.element.dispatchEvent(new Event('pointerenter'));
        }
    }
    if (!forms.some(form => form.fields.length > 0)) hideFieldIcon();

    // Close only when the field the menu belongs to is genuinely gone. Keying
    // this off document.activeElement closed the menu whenever a re-render
    // briefly moved focus, which on a framework-driven page is immediately.
    if (isMenuOpen() && !isAnchorAlive()) closeMenu();
}

function scheduleRescan(): void {
    if (scheduleRescan.handle) clearTimeout(scheduleRescan.handle);
    scheduleRescan.handle = setTimeout(rescan, RESCAN_DEBOUNCE_MS);
}
scheduleRescan.handle = undefined as ReturnType<typeof setTimeout> | undefined;

function observeDom(): void {
    // Debounced because SPA pages mutate constantly; a scan per mutation would
    // blow the 16.7ms frame budget on any busy page.
    const observer = new MutationObserver(mutations => {
        for (const mutation of mutations) {
            if (mutation.type !== 'childList') continue;
            // Removals matter too: a view swap tears the old form out, and
            // without a rescan `forms` keeps pointing at detached elements and
            // an open menu stays anchored to a field that no longer exists.
            if (mutation.addedNodes.length === 0 && mutation.removedNodes.length === 0) continue;
            scheduleRescan();
            return;
        }
    });
    observer.observe(document.documentElement, { childList: true, subtree: true });
    // A sign-in box that was on the page all along and has just been shown adds
    // nothing to it, so look again when a field we do not know gets the focus.
    document.addEventListener('focusin', event => {
        const field = event.composedPath()[0];
        if (field instanceof HTMLInputElement && !wiredFields.has(field)) rescan();
    });
}

/* ------------------------------------------------------------------- init */

async function init(): Promise<void> {
    const response = await send<VaultSettings>('GET_SETTINGS');
    settings = response.data ?? null;
    if (!settings) return;

    setPageTheme(settings.theme);
    onConditionalOffer(() => { if (document.activeElement) passkeyOpeners.get(document.activeElement)?.(); });
    rescan();
    observeDom();
    wireGlobalSubmitFallback();
    if (window.top === window) void showPendingSave();
}

if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', () => void init());
} else {
    void init();
}

/* ------------------------------------------------- popup-triggered autofill */

chrome.runtime.onMessage.addListener((message, _sender, sendResponse) => {
    if (message.type === 'HAS_PAYMENT_FORM') {
        forms = detectForms();
        sendResponse({ hasPayment: forms.some(candidate => candidate.kind === 'payment' && candidate.fields.length > 0) });
        return true;
    }
    if (message.type !== 'AUTOFILL' || (!message.fields && !message.item)) return false;
    const itemType = (message.itemType as string | undefined) ?? (message.item as VaultItem | undefined)?.itemType ?? '';
    const data = (message.fields as Partial<Record<FieldRole, string>> | undefined)
        ?? fillDataForItem(message.item as VaultItem);
    forms = detectForms();
    // The form this kind of item belongs in. Never "the first one found": that
    // put a login into whatever newsletter box came first.
    const order: Record<string, DetectedForm['kind'][]> = {
        login: ['login', 'code', 'changePassword', 'signup'], totp: ['code', 'login'], card: ['payment'], address: ['address', 'signup', 'payment'],
    };
    for (const kind of order[itemType] ?? []) {
        for (const form of forms.filter(candidate => candidate.kind === kind)) {
            if (kind === 'code') {
                const field = form.fields.find(candidate => candidate.role === 'totp');
                if (field && data.totp) { fillCode(field.element, data.totp); sendResponse({ success: true }); return true; }
            } else if (fill(form, data) > 0) {
                sendResponse({ success: true });
                return true;
            }
        }
    }
    sendResponse({ success: false });
    return true;
});
