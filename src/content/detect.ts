/**
 * Form and field detection.
 *
 * Rewritten in v2.1: the previous version scanned the document once at
 * document_idle and treated the page as a single flat form. That missed
 * anything rendered later (most SPA login pages), anything inside a shadow
 * root (design-system inputs), and it merged unrelated forms — a search box on
 * a checkout page could end up in the same "form" as the card fields.
 *
 * Detection now runs per form, is re-runnable, and prefers the `autocomplete`
 * attribute, which is the signal sites are actually asked to provide.
 */

export type FieldRole =
    | 'username'
    | 'email'
    | 'password'
    | 'newPassword'
    | 'passwordConfirm'
    | 'totp'
    | 'firstName'
    | 'lastName'
    | 'fullName'
    | 'phone'
    | 'birthDate'
    | 'street'
    | 'city'
    | 'state'
    | 'zipCode'
    | 'country'
    | 'cardNumber'
    | 'cardHolder'
    | 'cvv'
    | 'expiry'
    | 'expiryMonth'
    | 'expiryYear'
    | 'unknown';

export type FormKind = 'login' | 'signup' | 'changePassword' | 'payment' | 'code' | 'address' | 'none';

export interface DetectedField {
    element: HTMLInputElement;
    role: FieldRole;
    /** 0-100. `autocomplete` scores highest, then type, then name/label text. */
    confidence: number;
}

export interface DetectedForm {
    /** The <form>, or the nearest container when the page uses bare inputs. */
    scope: Element;
    kind: FormKind;
    fields: DetectedField[];
    score: number;
}

const FILLABLE_SELECTOR =
    'input:not([type=hidden]):not([type=submit]):not([type=button]):not([type=reset]):not([type=checkbox]):not([type=radio]):not([type=file]):not([type=image]):not([type=range]):not([type=color]):not([type=search])';

const CODE_HINTS = /one.?time|\botp|otp\b|totp|2fa|mfa|two.?factor|auth\w*.?code|verif\w*.?code|security.?code|code.?(de.?)?(verif|valid|s[eé]cur|auth)|passcode|pin.?code/;

/**
 * The box, or the first of the row of one-digit boxes, that takes a 2FA code.
 * Sites use every input type for it, numbers included.
 */
export function isCodeField(input: HTMLInputElement): boolean {
    const type = (input.type || '').toLowerCase();
    if (!['text', 'tel', 'number', 'password', ''].includes(type)) return false;
    const tokens = (input.getAttribute('autocomplete') ?? '').toLowerCase().split(/\s+/);
    if (tokens.includes('one-time-code')) return true;
    // A card's security code is asked for in the same words.
    if (tokens.some(token => token.startsWith('cc-')) || /card|cvv|cvc|carte/.test(textHints(input))) return false;
    if (type !== 'password' && CODE_HINTS.test(textHints(input))) return true;
    return codeBoxes(input).length > 0;
}

/** The row of one-digit boxes this one belongs to, or nothing. */
export function codeBoxes(input: HTMLInputElement): HTMLInputElement[] {
    if (input.maxLength !== 1) return [];
    // Each box is often wrapped, so the row may be a few levels up.
    for (let node = input.parentElement, depth = 0; node && depth < 4; node = node.parentElement, depth++) {
        const boxes = Array.from(node.querySelectorAll<HTMLInputElement>('input')).filter(other => other.maxLength === 1);
        if (boxes.length > 8) return [];
        if (boxes.length >= 4) return boxes;
    }
    return [];
}

export function isSearchOrNonAuthField(input: HTMLInputElement): boolean {
    const type = (input.type || '').toLowerCase();
    if (type === 'search' || (type === 'number' && !isCodeField(input)) || type === 'date' || type === 'time' || type === 'datetime-local') {
        return true;
    }
    if (input.readOnly || input.disabled) return true;

    const role = (input.getAttribute('role') || '').toLowerCase();
    if (role === 'searchbox') return true;

    if (input.closest && input.closest('[role="search"], form[role="search"]')) return true;

    const hints = [
        input.name,
        input.id,
        input.getAttribute('placeholder') ?? '',
        input.getAttribute('aria-label') ?? '',
        input.className,
    ].join(' ').toLowerCase();

    if (/(?:^|[^a-z0-9])(?:search|query|filter|keyword|find|browse)(?:[^a-z0-9]|$)/i.test(hints)) {
        return true;
    }

    const name = input.name ? input.name.toLowerCase() : '';
    if (name === 'q' || name === 's') {
        return true;
    }

    return false;
}

/* ------------------------------------------------------------- traversal */

/**
 * Collects inputs across open shadow roots. Closed roots are unreachable by
 * design and are simply not supported.
 *
 * Inputs come from a single native selector query per tree rather than from
 * filtering every element by hand. Shadow hosts have no selector, so the tree
 * does still have to be walked to find them — but a TreeWalker iterates lazily
 * instead of materialising a NodeList of every element on the page, which on a
 * large document is the expensive part.
 */
export function collectInputs(root: ParentNode = document): HTMLInputElement[] {
    const found: HTMLInputElement[] = [];
    const seen = new Set<Element>();

    const walk = (node: ParentNode) => {
        for (const input of Array.from(node.querySelectorAll<HTMLInputElement>(FILLABLE_SELECTOR))) {
            if (seen.has(input)) continue;
            seen.add(input);
            found.push(input);
        }

        const doc = (node as Node).ownerDocument ?? document;
        const walker = doc.createTreeWalker(node as Node, NodeFilter.SHOW_ELEMENT);
        for (let node2 = walker.nextNode(); node2; node2 = walker.nextNode()) {
            const shadow = (node2 as Element).shadowRoot;
            if (shadow) walk(shadow);
        }
    };

    walk(root);
    return found;
}

export function isVisible(element: HTMLElement): boolean {
    if (element.hidden) return false;
    if ((element as HTMLInputElement).disabled) return false;
    if (element.getAttribute('aria-hidden') === 'true') return false;
    if (element.getClientRects().length === 0) return false;
    const view = element.ownerDocument.defaultView;
    if (!view) return true;

    // Measured on the page, not the window: a field scrolled past is still there,
    // one parked at left: -9999px is not.
    const rect = element.getBoundingClientRect();
    if (rect.width < 8 || rect.height < 8) return false;
    if (rect.right + view.scrollX <= 0 || rect.bottom + view.scrollY <= 0) return false;

    // Inherited, so the field's own value is the answer.
    const own = view.getComputedStyle(element);
    if (own.visibility !== 'visible') return false;

    // Opacity and clipping are not inherited: a field inside a see-through or
    // collapsed box looks fine on its own.
    const { body, documentElement } = element.ownerDocument;
    let position = own.position;
    for (let current: HTMLElement | null = element; current; current = current.parentElement) {
        const style = current === element ? own : view.getComputedStyle(current);
        if (current.getAttribute('aria-hidden') === 'true') return false;
        const opacity = Number.parseFloat(style.opacity);
        if (Number.isFinite(opacity) && opacity < 0.05) return false;
        if (current === element || current === body || current === documentElement) continue;

        // A fixed or absolute box escapes the overflow of what it is not placed against.
        const clipsIt = position === 'fixed' ? false : position === 'absolute' ? style.position !== 'static' : true;
        if (!clipsIt) continue;
        if (style.overflowX !== 'visible' || style.overflowY !== 'visible') {
            const box = current.getBoundingClientRect();
            if (box.width < 4 || box.height < 4) return false;
        }
        position = style.position;
    }
    return true;
}

/* ---------------------------------------------------------------- hinting */

function labelTextFor(input: HTMLInputElement): string {
    const parts: string[] = [];

    if (input.labels) {
        for (const label of Array.from(input.labels)) {
            parts.push(label.textContent ?? '');
        }
    }
    const describedBy = input.getAttribute('aria-labelledby');
    if (describedBy) {
        for (const id of describedBy.split(/\s+/)) {
            parts.push(input.ownerDocument.getElementById(id)?.textContent ?? '');
        }
    }
    parts.push(input.getAttribute('aria-label') ?? '');
    parts.push(input.getAttribute('title') ?? '');
    return parts.join(' ');
}

function textHints(input: HTMLInputElement): string {
    return [
        input.name,
        input.id,
        input.getAttribute('placeholder') ?? '',
        input.getAttribute('data-testid') ?? '',
        labelTextFor(input),
    ].join(' ').toLowerCase();
}

/**
 * The `autocomplete` token is the one signal the HTML spec defines for this,
 * so a site that sets it is believed over any name/placeholder guess.
 */
const AUTOCOMPLETE_ROLES: Record<string, FieldRole> = {
    username: 'username',
    email: 'email',
    'current-password': 'password',
    'new-password': 'newPassword',
    'one-time-code': 'totp',
    'given-name': 'firstName',
    'family-name': 'lastName',
    name: 'fullName',
    tel: 'phone',
    'tel-national': 'phone',
    bday: 'birthDate',
    'street-address': 'street',
    'address-line1': 'street',
    'address-level2': 'city',
    'address-level1': 'state',
    'postal-code': 'zipCode',
    'country-name': 'country',
    country: 'country',
    'cc-number': 'cardNumber',
    'cc-name': 'cardHolder',
    'cc-csc': 'cvv',
    'cc-exp': 'expiry',
    'cc-exp-month': 'expiryMonth',
    'cc-exp-year': 'expiryYear',
};

export function detectFieldRole(input: HTMLInputElement): DetectedField {
    if (isSearchOrNonAuthField(input)) {
        return { element: input, role: 'unknown', confidence: 0 };
    }

    const autocomplete = (input.getAttribute('autocomplete') ?? '')
        .toLowerCase()
        .split(/\s+/)
        // "section-foo billing cc-number" — the token we want is the last one.
        .filter(token => token && token !== 'on' && token !== 'off')
        .pop();

    if (autocomplete && AUTOCOMPLETE_ROLES[autocomplete]) {
        return { element: input, role: AUTOCOMPLETE_ROLES[autocomplete], confidence: 100 };
    }

    if (isCodeField(input)) return { element: input, role: 'totp', confidence: 80 };

    const hints = textHints(input);
    const type = input.type.toLowerCase();

    if (type === 'password') {
        if (/confirm|repeat|retype|again|verif/.test(hints)) {
            return { element: input, role: 'passwordConfirm', confidence: 90 };
        }
        if (/new|create|choose|set/.test(hints)) {
            return { element: input, role: 'newPassword', confidence: 85 };
        }
        return { element: input, role: 'password', confidence: 80 };
    }

    if (type === 'email') return { element: input, role: 'email', confidence: 90 };
    if (type === 'tel') return { element: input, role: 'phone', confidence: 85 };

    const rules: [RegExp, FieldRole][] = [
        [/first.?name|given.?name|prenom|prénom/, 'firstName'],
        [/last.?name|surname|family.?name|\bnom\b/, 'lastName'],
        [/full.?name|^name$|your.?name/, 'fullName'],
        [/e.?mail|courriel/, 'email'],
        [/user.?name|user.?id|\buser\b|login|handle|account.?name|identifiant/, 'username'],
        [/phone|mobile|telephone|téléphone/, 'phone'],
        [/birth|dob|date.?of.?birth|naissance/, 'birthDate'],
        [/street|address.?1|addr1|adresse/, 'street'],
        [/city|town|ville/, 'city'],
        [/state|province|region/, 'state'],
        [/zip|postal|code.?postal/, 'zipCode'],
        [/country|pays/, 'country'],
        [/card.?number|cc.?num|credit.?card/, 'cardNumber'],
        [/card.?holder|name.?on.?card/, 'cardHolder'],
        [/cvc|cvv|card.?code/, 'cvv'],
        [/expir|exp.?date|valid.?thru/, 'expiry'],
    ];

    for (const [pattern, role] of rules) {
        if (pattern.test(hints)) {
            return { element: input, role, confidence: 60 };
        }
    }

    // A lone text input next to a password field is almost always the username.
    return { element: input, role: 'unknown', confidence: 0 };
}

/* -------------------------------------------------------------- grouping */

/** How far up from an input we will look for a container to treat as its form. */
const MAX_SCOPE_DEPTH = 8;

/**
 * Assigns each input the container to treat as "the form". A real `<form>`
 * wins; otherwise the nearest ancestor holding more than one input, which is
 * what a div-based login box looks like.
 *
 * Resolved for the whole set at once. Asking the DOM "how many inputs are under
 * this element" per input per ancestor level re-scans the subtree over and over
 * — O(inputs x depth x subtree size), which stalls the frame on a large page.
 * Counting ancestors in a single pass gives the same answer in
 * O(inputs x depth), independent of document size.
 */
function buildScopes(inputs: HTMLInputElement[]): Map<HTMLInputElement, Element> {
    const inputsUnder = new Map<Element, number>();
    for (const input of inputs) {
        let node = input.parentElement;
        for (let depth = 0; node && depth < MAX_SCOPE_DEPTH; depth++) {
            inputsUnder.set(node, (inputsUnder.get(node) ?? 0) + 1);
            node = node.parentElement;
        }
    }

    const scopes = new Map<HTMLInputElement, Element>();
    for (const input of inputs) {
        if (input.form) {
            scopes.set(input, input.form);
            continue;
        }

        let node = input.parentElement;
        let fallback: Element = input.parentElement ?? input;
        let chosen: Element | null = null;

        for (let depth = 0; node && depth < MAX_SCOPE_DEPTH; depth++) {
            if ((inputsUnder.get(node) ?? 0) > 1) {
                chosen = node;
                break;
            }
            fallback = node;
            node = node.parentElement;
        }

        scopes.set(input, chosen ?? fallback);
    }
    return scopes;
}

function classify(fields: DetectedField[]): { kind: FormKind; score: number } {
    const roles = new Set(fields.map(f => f.role));

    const hasPassword = roles.has('password');
    const hasNewPassword = roles.has('newPassword');
    const hasConfirm = roles.has('passwordConfirm');
    const hasIdentifier = roles.has('username') || roles.has('email');
    const hasPersonalName = roles.has('firstName') || roles.has('lastName') || roles.has('fullName');
    const hasCard = roles.has('cardNumber') || roles.has('cvv');

    // Change-password forms have a current + new pair and must not be offered
    // a plain "fill my saved password" into the new-password box.
    if (hasPassword && (hasNewPassword || hasConfirm) && !hasPersonalName) {
        return { kind: 'changePassword', score: 85 };
    }
    if ((hasNewPassword || hasConfirm) && (hasIdentifier || hasPersonalName)) {
        return { kind: 'signup', score: 90 };
    }
    if (hasPassword && hasPersonalName) {
        return { kind: 'signup', score: 75 };
    }
    if (hasPassword && hasIdentifier) {
        return { kind: 'login', score: 90 };
    }
    if (hasPassword) {
        return { kind: 'login', score: 65 };
    }
    // Identifier-only step: the "enter your email, then password" pattern.
    if (hasIdentifier && fields.length <= 3) {
        const hasAuthIdentifier = fields.some(
            f => (f.role === 'username' || f.role === 'email') && !isSearchOrNonAuthField(f.element)
        );
        if (hasAuthIdentifier) {
            return { kind: 'login', score: 55 };
        }
    }
    if (hasCard) {
        return { kind: 'payment', score: 70 };
    }
    // The second step of a sign-in, on a page of its own.
    if (roles.has('totp')) return { kind: 'code', score: 80 };
    if (['street', 'city', 'zipCode'].filter(role => roles.has(role as FieldRole)).length >= 2) {
        return { kind: 'address', score: 50 };
    }
    return { kind: 'none', score: 0 };
}

export function detectForms(root: ParentNode = document): DetectedForm[] {
    const inputs = collectInputs(root).filter(isVisible);
    if (inputs.length === 0) return [];

    const scopes = buildScopes(inputs);
    const groups = new Map<Element, DetectedField[]>();
    for (const input of inputs) {
        const scope = scopes.get(input);
        if (!scope) continue;
        const field = detectFieldRole(input);
        const existing = groups.get(scope);
        if (existing) existing.push(field);
        else groups.set(scope, [field]);
    }

    const forms: DetectedForm[] = [];
    for (const [scope, fields] of groups) {
        // A text input immediately before a password field is the identifier,
        // even when the site labels it nothing useful.
        for (let i = 0; i < fields.length; i++) {
            if (fields[i].role !== 'unknown') continue;
            if (isSearchOrNonAuthField(fields[i].element)) continue;
            const next = fields[i + 1];
            if (next && (next.role === 'password' || next.role === 'newPassword')) {
                fields[i] = { ...fields[i], role: 'username', confidence: 50 };
            }
        }

        const { kind, score } = classify(fields);
        if (kind === 'none') continue;
        forms.push({ scope, kind, fields, score });
    }

    return forms.sort((a, b) => b.score - a.score);
}

/** The form containing a given input, so fills stay inside one form. */
export function formForElement(forms: DetectedForm[], element: Element): DetectedForm | null {
    return forms.find(form => form.fields.some(f => f.element === element)) ?? null;
}

/* ----------------------------------------------------------------- filling */

/**
 * Sets a value the way a user would.
 *
 * React (and every framework with a controlled input) tracks the last value it
 * wrote on the DOM node. Assigning `.value` directly leaves that tracker stale,
 * React concludes nothing changed, and the state silently reverts on the next
 * render. Going through the native setter and firing the events is what makes
 * the fill stick.
 */
/**
 * Finds the native `value` setter for this specific element.
 *
 * Not `window.HTMLInputElement.prototype`: an input inside a same-origin iframe
 * belongs to that frame's realm and its prototype is a different object. Not
 * `Object.getPrototypeOf(input)` either — for a custom element extending
 * `HTMLInputElement` that is the subclass prototype, which carries no `value`
 * descriptor of its own, so the lookup would come back undefined and the fill
 * would silently do nothing. Walking the chain handles both.
 */
function nativeValueSetter(input: HTMLInputElement): ((value: string) => void) | undefined {
    let proto: object | null = Object.getPrototypeOf(input);
    while (proto) {
        const descriptor = Object.getOwnPropertyDescriptor(proto, 'value');
        if (descriptor?.set) return descriptor.set;
        proto = Object.getPrototypeOf(proto);
    }
    return undefined;
}

/** The value in the form this box takes: "2031" into a two-character year is "31". */
function fitted(input: HTMLInputElement, role: FieldRole, value: string): string {
    if (role === 'expiryYear' && (input.maxLength === 2 || /^(yy|aa)$/i.test(input.placeholder))) return value.slice(-2);
    if (role === 'expiry' && (input.maxLength === 7 || /y{4}|a{4}/i.test(input.placeholder))) return value.replace(/\/(\d\d)$/, '/20$1');
    if (role === 'expiry' && input.maxLength === 4) return value.replace('/', '');
    return value;
}

export function fillField(input: HTMLInputElement, value: string): void {
    const setter = nativeValueSetter(input);

    input.focus();
    if (setter) setter.call(input, value);
    else input.value = value;

    input.dispatchEvent(new Event('input', { bubbles: true }));
    input.dispatchEvent(new Event('change', { bubbles: true }));
}

export function fillForm(form: DetectedForm, data: Partial<Record<FieldRole, string>>): number {
    let filled = 0;
    for (const field of form.fields) {
        const value = data[field.role];
        if (!value) continue;
        fillField(field.element, fitted(field.element, field.role, value));
        filled++;
    }
    return filled;
}
