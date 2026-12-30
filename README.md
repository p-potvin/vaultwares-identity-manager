# vaultwares-identity-manager

> A **VaultWares** project.

Identity vault, passkey authenticator, and autofill extension for Firefox 128+
and Chrome. Detects login and sign-up forms, suggests vault entries, and acts as
a WebAuthn authenticator so passkeys are held in the encrypted vault rather than
in the browser profile.

Filling a sign-up form is a suggestion you accept, not an automated flow — the
extension never creates an account on your behalf.

## Capabilities

- **Vault.** Logins, cards, secure notes, addresses, 2FA codes and passkeys, with
  folders, pins, custom fields, several sites per login, previous passwords and
  a trash that can be undone. The popup and the vault page share one interface
  (`src/ui/`), in dark and light, English and Québec French.
- **Password check.** Weak and reused passwords, and logins without 2FA on sites
  known to offer it. Worked out on the device from what is in the vault. Site icons come from the browser's own cache, never a web service.

- **Passkeys.** Replaces `navigator.credentials` to create and assert real
  WebAuthn credentials (ES256), with the private keys sealed in the vault. Every
  ceremony needs explicit consent, and the browser or a security key is always
  one click away.

  The vault comes before Windows Hello: it offers to save new passkeys, and
  suggests saved ones in the sign-in field. A site it has nothing for goes
  straight to the browser. Passkeys sync like every other item, so one created
  here also signs in from the iPhone app; the mobile web page can only show it. Phone-by-QR sign-in and most WebAuthn extensions
  are not implemented. Design and open gaps: `docs/passkeys.md`.
- **Subdomains.** `one.example.com` and `two.example.com` each see their own
  logins first, then those of `example.com`, never each other's.
- **Import.** Proton Pass (ZIP, JSON or CSV), Bitwarden JSON, and browser or
  spreadsheet CSV. Use Proton's ZIP: its CSV leaves passkeys out.
- **Identities.** Personas are created and edited by hand; AI generation is an
  optional convenience over the same editor and is never required.
- **Autofill.** Detects credential forms across shadow roots and late-rendered
  SPA views, scopes fills to one form, and offers to save what you submit.

## Verification

```bash
npm test && npm run build
```

`test:webauthn` runs a relying party against the authenticator — it parses the
attestation with an independent CBOR decoder and verifies 300 assertion
signatures with WebCrypto.

## Program Documentation

This repository now acts as the planning anchor for the broader VaultWares Identity Manager program while the API, desktop, iOS, and Android repos are still future work.

Start here:

- `docs/program/README.md` for the full program index
- `docs/program/epics/` for delivery lanes
- `docs/program/adrs/` for core architectural decisions
- `docs/program/backlog/github-issue-seeds.md` for issue-ready backlog seeds

## VaultWares Branding

This project uses [vaultwares-themes](https://github.com/p-potvin/vaultwares-themes) — the centralized VaultWares theme library — included here as a git submodule under `vaultwares-themes/`.

## Getting Started

After cloning, initialize the submodule:

```bash
git submodule update --init --recursive
```

Build it and load it, without changing the version:

```bash
npm ci
npx webpack --mode production
```

- **Firefox**: `about:debugging` > *This Firefox* > *Load Temporary Add-on* >
  `dist/manifest.json`. Firefox removes a temporary add-on **and its vault** when
  it closes, so set a master password and sync first; after a restart, load it
  again and restore with that password and your server's address. To keep it installed, use the signed
  package from addons.mozilla.org, or Firefox Developer Edition with
  `xpinstall.signatures.required` set to `false`.
- **Chrome**: `chrome://extensions` > *Developer mode* > *Load unpacked* > `dist/`.

If another password manager handles passkeys (Proton Pass, for one), turn that
off while testing: only one extension can answer a site.

To run your own sync server on a Windows PC, follow *Set up on Windows* in the
`vault-warden` README, then put its address in *Settings > Sync Server URL*.
