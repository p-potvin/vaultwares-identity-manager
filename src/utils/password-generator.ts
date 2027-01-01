import { randomBytes } from '@noble/hashes/utils';
import { t } from '../i18n/strings';
import type { GeneratorOptions, VaultSettings } from '../types';

const SETS = {
    uppercase: 'ABCDEFGHIJKLMNOPQRSTUVWXYZ',
    lowercase: 'abcdefghijklmnopqrstuvwxyz',
    numbers: '0123456789',
    symbols: '!@#$%^&*()_+-=[]{}|;:,.<>?',
    standardSymbols: '!@#$%^&*()-_=+',
};

export type GeneratorPresetId = 'classic' | 'correct-horse' | 'token' | 'custom';

export interface PasswordOptions {
    length: number;
    uppercase: boolean;
    lowercase: boolean;
    numbers: boolean;
    symbols: boolean;
    standardSymbolsOnly: boolean;
}

export interface PassphraseOptions {
    wordCount: number;
    delimiter: string;
    capitalize: boolean;
    suffixType: 'none' | 'numeric' | 'alphanumeric';
    suffixLength: number;
}

export interface GeneratorPreset {
    id: GeneratorPresetId;
    label: string;
    description: string;
    type: 'password' | 'passphrase' | 'token';
    passwordOpts?: PasswordOptions;
    passphraseOpts?: PassphraseOptions;
}

export const PRESETS: GeneratorPreset[] = [
    {
        id: 'classic',
        label: 'Classic',
        description: 'Mixed charset, 20 chars, standard symbols only',
        type: 'password',
        passwordOpts: {
            length: 20,
            uppercase: true,
            lowercase: true,
            numbers: true,
            symbols: true,
            standardSymbolsOnly: true,
        },
    },
    {
        id: 'correct-horse',
        label: 'Correct-Horse',
        description: '4 random words joined by dash, capitalized, with 3-digit suffix',
        type: 'passphrase',
        passphraseOpts: {
            wordCount: 4,
            delimiter: '-',
            capitalize: true,
            suffixType: 'numeric',
            suffixLength: 3,
        },
    },
    {
        id: 'token',
        label: 'The Token',
        description: 'JWT-like token using Web Crypto (base64url segments)',
        type: 'token',
    },
];

const WORD_LIST: string[] = [
    'anchor', 'breeze', 'candle', 'drift', 'ember', 'falcon', 'grove', 'harbor',
    'ivory', 'jungle', 'kettle', 'lantern', 'meadow', 'nectar', 'orbit', 'puzzle',
    'quartz', 'ripple', 'summit', 'thunder', 'umber', 'velvet', 'willow', 'xenon',
    'yonder', 'zenith', 'amber', 'basil', 'cipher', 'dawn', 'echo', 'frost',
    'gale', 'haven', 'iris', 'jade', 'knoll', 'lumen', 'marsh', 'noble',
    'opal', 'plume', 'quill', 'ridge', 'solace', 'tide', 'urban', 'vow',
    'wisp', 'xylem', 'yarn', 'zephyr', 'arbor', 'bloom', 'cliff', 'dune',
    'fable', 'grain', 'helm', 'isle', 'jewel', 'knot', 'leaf', 'moss',
    'nest', 'ocean', 'pine', 'quay', 'reed', 'sage', 'twin', 'urge',
    'vale', 'wade', 'yelp', 'zest', 'blaze', 'crest', 'dusk', 'fern',
    'glow', 'haze', 'iron', 'jolt', 'keel', 'loom', 'mirk', 'nook',
];

function randomInt(max: number): number {
    const bytes = randomBytes(4);
    const val = (bytes[0] << 24) | (bytes[1] << 16) | (bytes[2] << 8) | bytes[3];
    return Math.abs(val) % max;
}

function pickWord(): string {
    return WORD_LIST[randomInt(WORD_LIST.length)];
}

function generateSuffix(type: PassphraseOptions['suffixType'], length: number): string {
    if (type === 'none' || length <= 0) return '';
    const charset = type === 'numeric' ? SETS.numbers : SETS.numbers + SETS.lowercase;
    return Array.from({ length }, () => pick(charset)).join('');
}

export function generatePassphrase(opts: PassphraseOptions): string {
    const words: string[] = [];
    for (let i = 0; i < opts.wordCount; i++) {
        let word = pickWord();
        if (opts.capitalize) {
            word = word.charAt(0).toUpperCase() + word.slice(1);
        }
        words.push(word);
    }
    const base = words.join(opts.delimiter);
    const suffix = generateSuffix(opts.suffixType, opts.suffixLength);
    return suffix ? `${base}${opts.delimiter}${suffix}` : base;
}

export async function generateToken(): Promise<string> {
    const seg1 = btoa(String.fromCharCode(...randomBytes(16))).replace(/=/g, '').replace(/\+/g, '-').replace(/\//g, '_');
    const seg2 = btoa(String.fromCharCode(...randomBytes(24))).replace(/=/g, '').replace(/\+/g, '-').replace(/\//g, '_');
    const seg3 = btoa(String.fromCharCode(...randomBytes(16))).replace(/=/g, '').replace(/\+/g, '-').replace(/\//g, '_');
    return `${seg1}.${seg2}.${seg3}`;
}

/** A uniform pick below `size`: bytes past the last full multiple are drawn again. */
function pickIndex(size: number): number {
    const limit = 256 - (256 % size);
    for (;;) {
        const [byte] = randomBytes(1);
        if (byte < limit) return byte % size;
    }
}

const pick = (from: string): string => from[pickIndex(from.length)];

/** Holds at least one character of every kind asked for: sites refuse passwords that miss one. */
export function generatePassword(opts: PasswordOptions): string {
    const kinds = [
        opts.uppercase && SETS.uppercase,
        opts.lowercase && SETS.lowercase,
        opts.numbers && SETS.numbers,
        opts.symbols && (opts.standardSymbolsOnly ? SETS.standardSymbols : SETS.symbols),
    ].filter((kind): kind is string => !!kind);
    if (kinds.length === 0) kinds.push(SETS.lowercase, SETS.numbers);

    const all = kinds.join('');
    const characters = Array.from({ length: opts.length }, (_, i) => pick(i < kinds.length ? kinds[i] : all));
    for (let i = characters.length - 1; i > 0; i--) {
        const j = pickIndex(i + 1);
        [characters[i], characters[j]] = [characters[j], characters[i]];
    }
    return characters.join('');
}

export async function generateFromPreset(preset: GeneratorPreset): Promise<string> {
    switch (preset.type) {
        case 'password':
            return generatePassword(preset.passwordOpts!);
        case 'passphrase':
            return generatePassphrase(preset.passphraseOpts!);
        case 'token':
            return generateToken();
    }
}

/** The generator's starting point: the preset chosen before it kept its own settings. */
export function generatorOptions(settings: Pick<VaultSettings, 'generator' | 'defaultGeneratorPreset'> | null): GeneratorOptions {
    if (settings?.generator) return settings.generator;
    const preset = PRESETS.find(p => p.id === settings?.defaultGeneratorPreset) ?? PRESETS[0];
    return {
        mode: preset.type === 'passphrase' ? 'memorable' : preset.type === 'token' ? 'token' : 'random',
        random: preset.passwordOpts ?? PRESETS.find(p => p.passwordOpts)!.passwordOpts!,
        memorable: preset.passphraseOpts ?? PRESETS.find(p => p.passphraseOpts)!.passphraseOpts!,
    };
}

export async function generateWith(options: GeneratorOptions): Promise<string> {
    if (options.mode === 'token') return generateToken();
    return options.mode === 'memorable' ? generatePassphrase(options.memorable) : generatePassword(options.random);
}

/**
 * Rough bits of guesswork. The phone app uses the same rule, so a password is
 * not strong on one and weak on the other.
 */
export function estimatePasswordBits(password: string): number {
    if (!password) return 0;
    let pool = 0;
    if (/[a-z]/.test(password)) pool += 26;
    if (/[A-Z]/.test(password)) pool += 26;
    if (/[0-9]/.test(password)) pool += 10;
    if (/[^A-Za-z0-9]/.test(password)) pool += 33;
    // Repetition adds length but not surprise.
    const characters = [...password];
    const length = Math.min(characters.length, new Set(characters).size * 1.5);
    const bits = length * Math.log2(pool);
    // One word with a number stuck on the end is the first thing tried.
    return /^[A-Za-z]{1,12}\d{0,4}[!.?]?$/.test(password) ? bits / 2 : bits;
}

/** 0 very weak … 4 very strong; below 2 is reported as weak. */
export function measurePasswordStrength(password: string): number {
    const bits = estimatePasswordBits(password);
    return bits < 28 ? 0 : bits < 45 ? 1 : bits < 65 ? 2 : bits < 90 ? 3 : 4;
}

export function strengthLabel(score: number): string {
    const keys = ['strengthVeryWeak', 'strengthWeak', 'strengthFair', 'strengthStrong', 'strengthVeryStrong'] as const;
    return t(keys[score] ?? 'strengthWeak');
}

/** Names a theme colour, so it follows light and dark. */
export function strengthTone(score: number): 'alert' | 'warning' | 'relay' | 'online' {
    return (['alert', 'alert', 'warning', 'relay', 'online'] as const)[score] ?? 'warning';
}
