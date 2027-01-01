/**
 * Bilingual strings (EN + Quebec French). Everything a person reads goes
 * through `t()`.
 *
 * QC copy runs 15-20% longer than EN, so every consumer must size from content
 * rather than assume the English width.
 */

export type Locale = 'en' | 'qc';

type StringTable = Record<string, { en: string; qc: string }>;

const STRINGS = {
    /* ------------------------------------------------ passkey consent flow */
    passkeyCreateTitle: {
        en: 'Create a passkey',
        qc: "Créer une clé d'accès",
    },
    passkeyGetTitle: {
        en: 'Sign in with a passkey',
        qc: "Se connecter avec une clé d'accès",
    },
    passkeyCreateBody: {
        en: 'VaultWares will generate a passkey for {rp} and store the private key in your encrypted vault.',
        qc: "VaultWares va générer une clé d'accès pour {rp} et conserver la clé privée dans votre coffre chiffré.",
    },
    passkeyGetBody: {
        en: 'Sign in to {rp} using a passkey stored in your vault.',
        qc: "Connectez-vous à {rp} avec une clé d'accès conservée dans votre coffre.",
    },
    passkeyApproveCreate: {
        en: 'Create passkey',
        qc: "Créer la clé d'accès",
    },
    passkeyApproveGet: {
        en: 'Sign in',
        qc: 'Se connecter',
    },
    passkeyUseBrowser: {
        en: 'Use browser or security key',
        qc: 'Utiliser le navigateur ou une clé de sécurité',
    },
    passkeyCancel: {
        en: 'Cancel',
        qc: 'Annuler',
    },
    passkeyLockedTitle: {
        en: 'Vault is locked',
        qc: 'Le coffre est verrouillé',
    },
    passkeyLockedBody: {
        en: 'Unlock VaultWares to use your passkeys. Your PIN is never entered on a web page.',
        qc: "Déverrouillez VaultWares pour utiliser vos clés d'accès. Votre NIP n'est jamais saisi dans une page web.",
    },
    passkeyOpenVault: {
        en: 'Open VaultWares',
        qc: 'Ouvrir VaultWares',
    },
    passkeyWaitingUnlock: {
        en: 'Waiting for unlock…',
        qc: 'En attente du déverrouillage…',
    },
    passkeyNoneForSite: {
        en: 'No passkey saved for this site',
        qc: "Aucune clé d'accès enregistrée pour ce site",
    },
    passkeyAccountLabel: {
        en: 'Account',
        qc: 'Compte',
    },
    passkeyChooseAccount: {
        en: 'Choose an account',
        qc: 'Choisissez un compte',
    },

    /* ------------------------------------------------ suggestion menu copy */
    menuLocked: {
        en: 'Vault is locked — open VaultWares to unlock',
        qc: 'Coffre verrouillé — ouvrez VaultWares pour déverrouiller',
    },
    menuIdentitiesGroup: {
        en: 'Identities',
        qc: 'Identités',
    },
    menuGeneratePassword: {
        en: 'Use a generated password',
        qc: 'Utiliser un mot de passe généré',
    },
    menuSuggestUsedCount: {
        en: 'Used for {count} logins',
        qc: 'Utilisé pour {count} identifiants',
    },
    menuSuggestUsedOnce: {
        en: 'Used for 1 login',
        qc: 'Utilisé pour 1 identifiant',
    },

    /* --------------------------------------------------- save-login prompt */
    savePromptTitle: {
        en: 'Save this login to VaultWares?',
        qc: 'Enregistrer cet identifiant dans VaultWares?',
    },
    savePromptSave: {
        en: 'Save',
        qc: 'Enregistrer',
    },
    savePromptUpdate: {
        en: 'Update',
        qc: 'Mettre à jour',
    },
    savePromptDismiss: {
        en: 'Not now',
        qc: 'Pas maintenant',
    },
    savePromptUpdateTitle: {
        en: 'Update the saved password?',
        qc: 'Mettre à jour le mot de passe enregistré?',
    },

    /* ------------------------------------------------- manual identity form */
    identityCreateManual: {
        en: 'Create manually',
        qc: 'Créer manuellement',
    },
    identityNewTitle: {
        en: 'New identity',
        qc: 'Nouvelle identité',
    },
    identityEditTitle: {
        en: 'Edit identity',
        qc: "Modifier l'identité",
    },
    identityReviewTitle: {
        en: 'Review generated identity',
        qc: "Réviser l'identité générée",
    },
    identityNameRequired: {
        en: 'A full name is required',
        qc: 'Un nom complet est requis',
    },
    identitySave: {
        en: 'Save identity',
        qc: "Enregistrer l'identité",
    },

    /* ------------------------------------------------------------- popup */
    popupWelcomeTitle: {
        en: 'Welcome to VaultWares',
        qc: 'Bienvenue dans VaultWares',
    },
    popupWelcomeBody: {
        en: 'Set up your encrypted vault to get started.',
        qc: 'Configurez votre coffre chiffré pour commencer.',
    },
    popupStartSetup: {
        en: 'Start Setup',
        qc: 'Commencer la configuration',
    },
    popupUnlockTitle: {
        en: 'Unlock Vault',
        qc: 'Déverrouiller le coffre',
    },
    popupUnlockFailed: {
        en: 'Unlock failed',
        qc: 'Échec du déverrouillage',
    },
    popupOpenVault: {
        en: 'Open Vault',
        qc: 'Ouvrir le coffre',
    },
    popupCopyPassword: {
        en: 'Copy password',
        qc: 'Copier le mot de passe',
    },
    popupAutofill: {
        en: 'Autofill',
        qc: 'Remplissage auto',
    },
    popupRegenerate: {
        en: 'Regenerate',
        qc: 'Régénérer',
    },
    popupNewLogin: {
        en: 'New login',
        qc: 'Nouvel identifiant',
    },
    popupShowPassword: {
        en: 'Show password',
        qc: 'Afficher le mot de passe',
    },
    popupHidePassword: {
        en: 'Hide password',
        qc: 'Masquer le mot de passe',
    },
    popupNothingSelected: {
        en: 'Choose an item to see it here',
        qc: 'Choisissez un élément pour le voir ici',
    },
    popupCouldNotSave: {
        en: 'Could not save',
        qc: 'Enregistrement impossible',
    },
    vaultSortItems: {
        en: 'Sort items',
        qc: 'Trier les éléments',
    },
    vaultSortRecent: {
        en: 'Recently used',
        qc: 'Utilisés récemment',
    },
    vaultSortName: {
        en: 'Name A–Z',
        qc: 'Nom A–Z',
    },
    vaultSortNewest: {
        en: 'Newest',
        qc: 'Plus récents',
    },
    vaultDeleteConfirm: {
        en: 'Click again to delete permanently',
        qc: 'Cliquez de nouveau pour supprimer définitivement',
    },

    /* -------------------------------------------------- password strength */
    strengthVeryWeak: {
        en: 'Very Weak',
        qc: 'Très faible',
    },
    strengthWeak: {
        en: 'Weak',
        qc: 'Faible',
    },
    strengthFair: {
        en: 'Fair',
        qc: 'Passable',
    },
    strengthStrong: {
        en: 'Strong',
        qc: 'Solide',
    },
    strengthVeryStrong: {
        en: 'Very Strong',
        qc: 'Très solide',
    },

    /* --------------------------------------------------------- onboarding */
    onboardSubtitle: {
        en: 'Identity Manager Setup',
        qc: 'Configuration du gestionnaire d’identité',
    },
    onboardWelcomeTitle: {
        en: 'Welcome to your zero-knowledge vault',
        qc: 'Bienvenue dans votre coffre à connaissance nulle',
    },
    onboardWelcomeBody: {
        en: 'VaultWares uses post-quantum cryptography (ML-KEM-768, ML-DSA-65) to protect your data. Your vault is encrypted on this device and syncs only to VaultWarden running on your own machine — nothing is ever sent to us in a form we could read.',
        qc: 'VaultWares utilise la cryptographie post-quantique (ML-KEM-768, ML-DSA-65) pour protéger vos données. Votre coffre est chiffré sur cet appareil et ne se synchronise qu’avec VaultWarden sur votre propre machine — rien ne nous est envoyé sous une forme lisible.',
    },
    onboardFeatureItems: {
        en: 'Passwords, addresses, cards, TOTP, and passkeys',
        qc: 'Mots de passe, adresses, cartes, TOTP et clés d’accès',
    },
    onboardFeatureSync: {
        en: 'Encrypted sync to VaultWarden on this machine',
        qc: 'Synchronisation chiffrée vers VaultWarden sur cette machine',
    },
    onboardFeaturePqc: {
        en: 'Post-quantum cryptography (NIST standardized)',
        qc: 'Cryptographie post-quantique (normalisée par le NIST)',
    },
    onboardGetStarted: {
        en: 'Get Started',
        qc: 'Commencer',
    },
    onboardAccountTitle: {
        en: 'Create your account',
        qc: 'Créer votre compte',
    },
    onboardAccountBody: {
        en: 'This email identifies your account. Your vault data stays encrypted.',
        qc: 'Ce courriel identifie votre compte. Vos données restent chiffrées.',
    },
    onboardEmailLabel: {
        en: 'Email',
        qc: 'Courriel',
    },
    onboardEmailInvalid: {
        en: 'Please enter a valid email address',
        qc: 'Veuillez saisir une adresse courriel valide',
    },
    onboardContinue: {
        en: 'Continue',
        qc: 'Continuer',
    },
    onboardPinTitle: {
        en: 'Set your unlock PIN',
        qc: 'Définir votre NIP de déverrouillage',
    },
    onboardPinBody: {
        en: 'This PIN decrypts your vault locally. Choose something memorable — there is no recovery without your kit.',
        qc: 'Ce NIP déchiffre votre coffre localement. Choisissez-en un mémorable — sans votre trousse, aucun recouvrement n’est possible.',
    },
    onboardPinLabel: {
        en: 'PIN',
        qc: 'NIP',
    },
    onboardPinConfirmLabel: {
        en: 'Confirm PIN',
        qc: 'Confirmer le NIP',
    },
    onboardPinTooShort: {
        en: 'PIN must be at least 4 digits',
        qc: 'Le NIP doit compter au moins 4 chiffres',
    },
    onboardPinMismatch: {
        en: 'PINs do not match',
        qc: 'Les NIP ne correspondent pas',
    },
    onboardGeneratingKeys: {
        en: 'Generating keys…',
        qc: 'Génération des clés…',
    },
    onboardCreateVault: {
        en: 'Create Vault',
        qc: 'Créer le coffre',
    },
    onboardSetupFailed: {
        en: 'Setup failed',
        qc: 'Échec de la configuration',
    },
    onboardRecoveryTitle: {
        en: 'Save your recovery kit',
        qc: 'Conservez votre trousse de récupération',
    },
    onboardRecoveryBody: {
        en: 'If you lose this device or forget your PIN, the recovery kit is the only way to regain access to your vault. Store it somewhere safe — we cannot recover it for you.',
        qc: 'Si vous perdez cet appareil ou oubliez votre NIP, la trousse de récupération est le seul moyen de retrouver l’accès à votre coffre. Conservez-la en lieu sûr — nous ne pouvons pas la récupérer pour vous.',
    },
    onboardRecoveryWarning: {
        en: 'Without your recovery kit, losing your device means permanent loss of vault access.',
        qc: 'Sans votre trousse de récupération, la perte de votre appareil signifie la perte permanente de l’accès au coffre.',
    },
    onboardGenerateKit: {
        en: 'Generate Recovery Kit',
        qc: 'Générer la trousse de récupération',
    },
    onboardKitFailed: {
        en: 'Failed to generate recovery kit',
        qc: 'Impossible de générer la trousse de récupération',
    },
    onboardDownloadAgain: {
        en: 'Downloaded — Download Again',
        qc: 'Téléchargée — Télécharger à nouveau',
    },
    onboardDownloadKit: {
        en: 'Download Recovery Kit',
        qc: 'Télécharger la trousse de récupération',
    },
    onboardOpenVault: {
        en: 'Open My Vault',
        qc: 'Ouvrir mon coffre',
    },

    /* ------------------------------------------------------ shared actions */
    actionUnlock: {
        en: 'Unlock',
        qc: 'Déverrouiller',
    },
    actionCancel: {
        en: 'Cancel',
        qc: 'Annuler',
    },
    actionSave: {
        en: 'Save',
        qc: 'Enregistrer',
    },
    actionDelete: {
        en: 'Delete',
        qc: 'Supprimer',
    },
    actionEdit: {
        en: 'Edit',
        qc: 'Modifier',
    },
    actionGenerate: {
        en: 'Generate',
        qc: 'Générer',
    },
    actionBack: {
        en: 'Back',
        qc: 'Retour',
    },
    actionDiscard: {
        en: 'Discard',
        qc: 'Abandonner',
    },
    actionStartSetup: {
        en: 'Start Setup',
        qc: 'Commencer la configuration',
    },

    /* ----------------------------------------------------------- vault nav */
    vaultNavVault: {
        en: 'Vault',
        qc: 'Coffre',
    },
    vaultNavGenerator: {
        en: 'Generator',
        qc: 'Générateur',
    },
    vaultNavDevices: {
        en: 'Devices',
        qc: 'Appareils',
    },
    vaultNavSettings: {
        en: 'Settings',
        qc: 'Paramètres',
    },
    vaultLockVault: {
        en: 'Lock Vault',
        qc: 'Verrouiller le coffre',
    },

    /* ------------------------------------------------------ vault screens */
    vaultNotSetUp: {
        en: 'Vault Not Set Up',
        qc: 'Coffre non configuré',
    },
    vaultNotSetUpBody: {
        en: 'Complete the onboarding to create your encrypted vault.',
        qc: 'Terminez l’initialisation pour créer votre coffre chiffré.',
    },
    vaultSyncing: {
        en: 'Syncing…',
        qc: 'Synchronisation…',
    },
    vaultSyncFailed: {
        en: 'Sync failed',
        qc: 'Échec de synchronisation',
    },
    vaultSyncedAt: {
        en: 'Synced {time}',
        qc: 'Synchronisé {time}',
    },
    vaultNotSyncedYet: {
        en: 'Not synced yet',
        qc: 'Pas encore synchronisé',
    },
    vaultJustNow: {
        en: 'just now',
        qc: 'à l’instant',
    },
    vaultMinutesAgo: {
        en: '{n}m ago',
        qc: 'il y a {n} min',
    },
    vaultHoursAgo: {
        en: '{n}h ago',
        qc: 'il y a {n} h',
    },
    vaultDaysAgo: {
        en: '{n}d ago',
        qc: 'il y a {n} j',
    },
    vaultIdentitiesTitle: {
        en: 'Identities',
        qc: 'Identités',
    },
    vaultSearchIdentities: {
        en: 'Search identities…',
        qc: 'Rechercher des identités…',
    },
    vaultRequiresEndpoint: {
        en: 'Requires a generation endpoint in Settings',
        qc: 'Nécessite un point de génération dans les paramètres',
    },
    vaultNoIdentitiesYet: {
        en: 'No identities yet. Create one by hand, or generate one if you have an endpoint configured.',
        qc: 'Aucune identité pour l’instant. Créez-en une à la main, ou générez-en une si un point de génération est configuré.',
    },
    vaultGenerationUnavailable: {
        en: 'Generation is unavailable — fill the identity in manually.',
        qc: 'La génération est indisponible — remplissez l’identité à la main.',
    },
    vaultCouldNotSaveIdentity: {
        en: 'Could not save the identity',
        qc: 'Impossible d’enregistrer l’identité',
    },
    vaultOneItem: {
        en: '{n} item',
        qc: '{n} élément',
    },
    vaultManyItems: {
        en: '{n} items',
        qc: '{n} éléments',
    },
    vaultNewItem: {
        en: 'New Item',
        qc: 'Nouvel élément',
    },
    vaultNoItemsYet: {
        en: 'Your vault is empty',
        qc: 'Votre coffre est vide',
    },

    /* -------------------------------------------------------- item editor */
    fieldEmail: {
        en: 'Email',
        qc: 'Courriel',
    },
    fieldUsername: {
        en: 'Username',
        qc: 'Nom d’utilisateur',
    },
    fieldPassword: {
        en: 'Password',
        qc: 'Mot de passe',
    },
    fieldTotpSecret: {
        en: '2FA key',
        qc: 'Clé 2FA',
    },
    fieldFullName: {
        en: 'Full Name',
        qc: 'Nom complet',
    },
    fieldStreet: {
        en: 'Street',
        qc: 'Rue',
    },
    fieldCity: {
        en: 'City',
        qc: 'Ville',
    },
    fieldStateProvince: {
        en: 'State/Province',
        qc: 'Province/État',
    },
    fieldZip: {
        en: 'ZIP/Postal Code',
        qc: 'Code postal',
    },
    fieldCountry: {
        en: 'Country',
        qc: 'Pays',
    },
    fieldCardholder: {
        en: 'Cardholder Name',
        qc: 'Nom du titulaire',
    },
    fieldCardNumber: {
        en: 'Card Number',
        qc: 'Numéro de carte',
    },
    fieldCvv: {
        en: 'CVV',
        qc: 'CVV',
    },

    /* ----------------------------------------------------------- generator */
    genUppercase: {
        en: 'Capital letters (A–Z)',
        qc: 'Majuscules (A–Z)',
    },
    genLowercase: {
        en: 'Lowercase (a-z)',
        qc: 'Minuscules (a-z)',
    },
    genNumbers: {
        en: 'Numbers (0-9)',
        qc: 'Chiffres (0-9)',
    },
    genSymbols: {
        en: 'Symbols (!@#)',
        qc: 'Symboles (!@#)',
    },
    genStandardOnly: {
        en: 'Standard symbols only (!@#$%^&*()-_=+)',
        qc: 'Symboles standard seulement (!@#$%^&*()-_=+)',
    },
    genCapitalize: {
        en: 'Capitalize words',
        qc: 'Majuscule à chaque mot',
    },
    genTokenInfo: {
        en: 'Generates a JWT-like token with three base64url segments separated by dots. No configuration needed.',
        qc: 'Génère un jeton de type JWT avec trois segments base64url séparés par des points. Aucune configuration requise.',
    },

    /* ------------------------------------------------------ type selector */
    typeLogin: {
        en: 'Login',
        qc: 'Identifiant',
    },
    typeAddress: {
        en: 'Address',
        qc: 'Adresse',
    },
    typeCard: {
        en: 'Card',
        qc: 'Carte',
    },
    typeTotp: {
        en: '2FA code',
        qc: 'Code 2FA',
    },
    typePasskey: {
        en: 'Passkey',
        qc: 'Clé d’accès',
    },

    /* ------------------------------------------------------------ settings */
    settingAutoFill: {
        en: 'Auto-fill forms',
        qc: 'Remplir automatiquement les formulaires',
    },
    settingAutoDetect: {
        en: 'Auto-detect login/signup forms',
        qc: 'Détecter automatiquement les formulaires',
    },
    settingSavePrompt: {
        en: 'Offer to save logins after sign-in',
        qc: 'Proposer d’enregistrer les identifiants après connexion',
    },
    settingPasskeys: {
        en: 'Handle passkeys in VaultWares',
        qc: 'Gérer les clés d’accès dans VaultWares',
    },
    settingPasskeysHint: {
        en: 'Off hands every passkey prompt to your browser or security key instead.',
        qc: 'Désactivé, chaque demande de clé d’accès est confiée à votre navigateur ou à votre clé de sécurité.',
    },
    vaultResetTitle: {
        en: 'Reset this device',
        qc: 'Réinitialiser cet appareil',
    },
    vaultResetBody: {
        en: 'Destroys the account keys and every item stored here, then starts onboarding fresh with a new keypair. This is how you rotate keys after a recovery kit leaks — items are sealed to the old key, so there is no way to keep them.',
        qc: 'Détruit les clés du compte et chaque élément stocké ici, puis recommence l’initialisation avec une nouvelle paire de clés. C’est ainsi qu’on renouvelle les clés après une fuite de trousse — les éléments sont scellés à l’ancienne clé, impossible de les conserver.',
    },
    vaultResetServerNote: {
        en: 'Items already synced to vault-warden are left alone and will be unreadable afterwards. Delete them there first if you want them gone.',
        qc: 'Les éléments déjà synchronisés vers vault-warden sont laissés tels quels et deviendront illisibles. Supprimez-les d’abord là-bas si vous voulez les effacer.',
    },
    vaultResetTypeConfirm: {
        en: 'Type {word} to confirm.',
        qc: 'Saisissez {word} pour confirmer.',
    },
    vaultResetting: {
        en: 'Resetting…',
        qc: 'Réinitialisation…',
    },
    vaultEraseAndStartOver: {
        en: 'Erase and start over',
        qc: 'Effacer et recommencer',
    },
    vaultResetFailed: {
        en: 'Reset failed.',
        qc: 'Échec de la réinitialisation.',
    },

    /* ------------------------------------------------------------- devices */
    vaultLoadingDevices: {
        en: 'Loading devices…',
        qc: 'Chargement des appareils…',
    },
    vaultNoDevices: {
        en: 'No devices registered yet.',
        qc: 'Aucun appareil enregistré pour l’instant.',
    },

    /* ----------------------------------------------------- identity editor */
    fieldGender: {
        en: 'Gender',
        qc: 'Genre',
    },
    genderMale: {
        en: 'Male',
        qc: 'Homme',
    },
    genderFemale: {
        en: 'Female',
        qc: 'Femme',
    },
    genderNonBinary: {
        en: 'Non-binary',
        qc: 'Non binaire',
    },
    genderOther: {
        en: 'Other',
        qc: 'Autre',
    },
    fieldBirthDate: {
        en: 'Birth Date',
        qc: 'Date de naissance',
    },
    fieldNationality: {
        en: 'Nationality',
        qc: 'Nationalité',
    },
    fieldBio: {
        en: 'Bio',
        qc: 'Bio',
    },
    fieldPhone: {
        en: 'Phone',
        qc: 'Téléphone',
    },
    sectionAddress: {
        en: 'Address',
        qc: 'Adresse',
    },
    vaultContact: {
        en: 'Contact',
        qc: 'Contact',
    },
    vaultLinkedItems: {
        en: 'Linked Items ({n})',
        qc: 'Éléments liés ({n})',
    },
    vaultAssignExisting: {
        en: 'Assign existing item',
        qc: 'Assigner un élément existant',
    },
    vaultNoLinkedItems: {
        en: 'No items linked to this identity yet.',
        qc: 'Aucun élément lié à cette identité pour l’instant.',
    },
    vaultUnassign: {
        en: 'Unassign',
        qc: 'Désassigner',
    },

    /* ------------------------------------------------- recovery kit restore */
    kitRestoreLink: {
        en: 'Restore from recovery kit',
        qc: 'Restaurer à partir de la trousse de récupération',
    },
    kitRestoreTitle: {
        en: 'Restore from a recovery kit',
        qc: 'Restaurer à partir d\u2019une trousse de récupération',
    },
    kitRestoreBody: {
        en: 'A recovery kit restores your account encryption keys (not your logins directly) and immediately syncs any items held on vault-warden. If your vault is still empty afterwards, import a CSV or JSON backup below.',
        qc: 'Une trousse de récupération restaure vos clés de chiffrement (et non vos identifiants directement) puis synchronise aussitôt les éléments stockés sur vault-warden. Si votre coffre reste vide ensuite, importez une sauvegarde CSV ou JSON ci-dessous.',
    },
    kitRestoreFileLabel: {
        en: 'Recovery kit file',
        qc: 'Fichier de trousse de récupération',
    },
    kitRestoreChooseFile: {
        en: 'Choose kit file',
        qc: 'Choisir le fichier de trousse',
    },
    kitRestoreFileLoaded: {
        en: 'Kit loaded: {name}',
        qc: 'Trousse chargée : {name}',
    },
    kitRestorePinLabel: {
        en: 'Recovery kit PIN',
        qc: 'NIP de la trousse de récupération',
    },
    kitRestoreAction: {
        en: 'Restore vault',
        qc: 'Restaurer le coffre',
    },
    kitRestoreSuccess: {
        en: 'Keys restored.',
        qc: 'Clés restaurées.',
    },
    kitRestoreSyncedItems: {
        en: 'Keys restored and synced {n} items from vault-warden.',
        qc: 'Clés restaurées et {n} éléments synchronisés depuis vault-warden.',
    },
    kitRestoreEmptySync: {
        en: 'Keys restored — no items found on vault-warden. Import a CSV or JSON backup in Settings if needed.',
        qc: 'Clés restaurées — aucun élément trouvé sur vault-warden. Importez une sauvegarde CSV ou JSON dans Paramètres au besoin.',
    },
    kitRestoreSyncWarning: {
        en: 'Keys restored, but sync failed: {error}',
        qc: 'Clés restaurées, mais la synchronisation a échoué : {error}',
    },

    /* -------------------------------------------------------- sync settings */
    syncSettingsTitle: {
        en: 'Sync Server (vault-warden)',
        qc: 'Serveur de synchronisation (vault-warden)',
    },
    syncSettingsSubtitle: {
        en: 'Encrypted envelopes sync to this tailnet-only vault-warden server.',
        qc: 'Les enveloppes chiffrées se synchronisent vers ce serveur vault-warden sur le tailnet.',
    },
    syncServerUrlLabel: {
        en: 'Sync Server URL',
        qc: 'URL du serveur de synchronisation',
    },
    syncServerUrlHint: {
        en: 'Default: {url}',
        qc: 'Par défaut : {url}',
    },
    syncResetDefault: {
        en: 'Reset default',
        qc: 'Réinitialiser',
    },
    syncSaveAndTest: {
        en: 'Save & Test Connection',
        qc: 'Enregistrer et tester',
    },
    syncNowAction: {
        en: 'Sync Now',
        qc: 'Synchroniser',
    },
    syncPermissionMissing: {
        en: 'Browser host permission is not granted for {origin}. Firefox MV3 requires this for background sync.',
        qc: 'L’autorisation d’hôte du navigateur n’est pas accordée pour {origin}. Firefox MV3 l’exige pour la synchronisation en arrière-plan.',
    },
    syncGrantPermission: {
        en: 'Grant host permission',
        qc: 'Accorder l’autorisation',
    },
    syncConnectedAs: {
        en: 'Connected as {login} on {node}',
        qc: 'Connecté en tant que {login} sur {node}',
    },
    syncLastResult: {
        en: 'Pushed {pushed}, pulled {pulled}.',
        qc: '{pushed} envoyés, {pulled} reçus.',
    },
    syncLastResultWithForeign: {
        en: 'Pushed {pushed}, pulled {pulled} ({foreign} from another key ignored).',
        qc: '{pushed} envoyés, {pulled} reçus ({foreign} d’une autre clé ignorés).',
    },
    kitRestoreForeignOnly: {
        en: 'Keys restored — {foreign} item(s) on vault-warden belong to a different keypair and were skipped. Import a CSV/JSON backup in Settings if needed.',
        qc: 'Clés restaurées — {foreign} élément(s) sur vault-warden appartiennent à une autre paire de clés et ont été ignorés. Importez une sauvegarde CSV/JSON dans Paramètres au besoin.',
    },

    /* ------------------------------------------------------------ devices */
    devicesTailnetSubtitle: {
        en: 'Tailnet devices seen for {login}',
        qc: 'Appareils du tailnet observés pour {login}',
    },
    devicesThisDevice: {
        en: 'This device',
        qc: 'Cet appareil',
    },
    devicesRefresh: {
        en: 'Refresh',
        qc: 'Actualiser',
    },
    devicesHowToAddTitle: {
        en: 'How devices connect',
        qc: 'Comment connecter un appareil',
    },
    devicesHowToAddBody: {
        en: 'Devices join automatically over Tailscale — there is no manual device registration. Install the extension on another computer (or open warden.vaultwares.ca on your phone) and sign in with your master password.',
        qc: 'Les appareils se connectent automatiquement via Tailscale — aucune inscription manuelle n’est requise. Installez l’extension sur un autre ordinateur (ou ouvrez warden.vaultwares.ca sur votre téléphone) et connectez-vous avec votre mot de passe maître.',
    },
    devicesOpenSettings: {
        en: 'Open multi-device settings',
        qc: 'Ouvrir les paramètres multi-appareils',
    },
    devicesLoadFailed: {
        en: 'Could not reach vault-warden for device list.',
        qc: 'Impossible de joindre vault-warden pour la liste des appareils.',
    },
    devicesEventsCount: {
        en: '{n} sync events',
        qc: '{n} événements de synchro',
    },

    /* ------------------------------------------- master password bootstrap */
    mpRestoreLink: {
        en: 'Sign in with master password',
        qc: 'Se connecter avec le mot de passe maître',
    },
    mpRestoreTitle: {
        en: 'Sign in with master password',
        qc: 'Connexion avec le mot de passe maître',
    },
    mpRestoreBody: {
        en: 'Pulls the keychain saved on vault-warden onto this browser and sets a local quick-unlock PIN.',
        qc: 'Récupère le trousseau enregistré sur vault-warden vers ce navigateur et définit un NIP local.',
    },
    mpRestorePasswordLabel: {
        en: 'Master password',
        qc: 'Mot de passe maître',
    },
    mpRestoreAction: {
        en: 'Sign in & sync',
        qc: 'Se connecter et synchroniser',
    },
    mpRestoreSuccess: {
        en: 'Signed in and synced.',
        qc: 'Connecté et synchronisé.',
    },
    enrollReplaceToggle: {
        en: 'Replace server master password with this browser’s vault',
        qc: 'Remplacer le mot de passe maître du serveur par le coffre de ce navigateur',
    },
    enrollReplaceWarning: {
        en: 'Use this if the master password on vault-warden is from an old/abandoned setup. It overwrites the server’s copy with this browser’s keys so other devices can sync to this vault.',
        qc: 'Utilisez ceci si le mot de passe maître sur vault-warden provient d’une ancienne configuration. Cela remplace la copie du serveur par les clés de ce navigateur afin que vos autres appareils se synchronisent à ce coffre.',
    },
    kitRestoreFailed: {
        en: 'Restore failed.',
        qc: 'La restauration a échoué.',
    },
    kitRestoreReadFailed: {
        en: 'Could not read that file.',
        qc: 'Impossible de lire ce fichier.',
    },

    /* ------------------------------------------- shared vault interface */
    actionUndo: {
        en: 'Undo',
        qc: 'Annuler',
    },
    copiedField: {
        en: '{field} copied',
        qc: '{field} : copié',
    },
    copyFailed: {
        en: 'Could not copy',
        qc: 'Impossible de copier',
    },
    copyField: {
        en: 'Copy: {field}',
        qc: 'Copier : {field}',
    },
    showField: {
        en: 'Show: {field}',
        qc: 'Afficher : {field}',
    },
    hideField: {
        en: 'Hide: {field}',
        qc: 'Masquer : {field}',
    },
    typeNote: {
        en: 'Note',
        qc: 'Note',
    },
    typeLogins: {
        en: 'Logins',
        qc: 'Identifiants',
    },
    typeCards: {
        en: 'Cards',
        qc: 'Cartes',
    },
    typeNotes: {
        en: 'Notes',
        qc: 'Notes',
    },
    typeAddresses: {
        en: 'Addresses',
        qc: 'Adresses',
    },
    typeTotps: {
        en: '2FA codes',
        qc: 'Codes 2FA',
    },
    typePasskeys: {
        en: 'Passkeys',
        qc: 'Clés d’accès',
    },
    secondsLeft: {
        en: '{n} seconds left',
        qc: '{n} secondes restantes',
    },
    itemsList: {
        en: 'Items',
        qc: 'Éléments',
    },
    untitled: {
        en: 'Untitled',
        qc: 'Sans titre',
    },
    pinned: {
        en: 'Pinned',
        qc: 'Épinglés',
    },
    pin: {
        en: 'Pin to top',
        qc: 'Épingler en haut',
    },
    unpin: {
        en: 'Unpin',
        qc: 'Ne plus épingler',
    },
    pinnedDone: {
        en: 'Pinned',
        qc: 'Épinglé',
    },
    unpinnedDone: {
        en: 'Unpinned',
        qc: 'N’est plus épinglé',
    },
    sectionToday: {
        en: 'Today',
        qc: 'Aujourd’hui',
    },
    sectionWeek: {
        en: 'Last 7 days',
        qc: '7 derniers jours',
    },
    sectionMonth: {
        en: 'Last 30 days',
        qc: '30 derniers jours',
    },
    sectionOlder: {
        en: 'Older',
        qc: 'Plus anciens',
    },
    suggestedFor: {
        en: 'For {site}',
        qc: 'Pour {site}',
    },
    oneResult: {
        en: '1 result',
        qc: '1 résultat',
    },
    manyResults: {
        en: '{n} results',
        qc: '{n} résultats',
    },
    searchAll: {
        en: 'Search the vault',
        qc: 'Rechercher dans le coffre',
    },
    clearSearch: {
        en: 'Clear the search',
        qc: 'Effacer la recherche',
    },
    nothingFound: {
        en: 'Nothing found',
        qc: 'Aucun résultat',
    },
    nothingFoundBody: {
        en: 'No item here matches “{query}”.',
        qc: 'Aucun élément ne correspond ici à « {query} ».',
    },
    nothingHere: {
        en: 'Nothing here yet',
        qc: 'Rien ici pour l’instant',
    },
    emptyVaultBody: {
        en: 'Add a login, or import from another password manager in Settings.',
        qc: 'Ajoutez un identifiant, ou importez depuis un autre gestionnaire dans les Paramètres.',
    },
    allItems: {
        en: 'All items',
        qc: 'Tous les éléments',
    },
    showOnly: {
        en: 'Show only',
        qc: 'Afficher seulement',
    },
    folders: {
        en: 'Folders',
        qc: 'Dossiers',
    },
    fieldFolder: {
        en: 'Folder',
        qc: 'Dossier',
    },
    folderName: {
        en: 'Folder name',
        qc: 'Nom du dossier',
    },
    newFolder: {
        en: 'New folder',
        qc: 'Nouveau dossier',
    },
    noFolder: {
        en: 'No folder',
        qc: 'Aucun dossier',
    },
    moveToFolder: {
        en: 'Move to folder',
        qc: 'Déplacer vers un dossier',
    },
    movedTo: {
        en: 'Moved to {folder}',
        qc: 'Déplacé vers {folder}',
    },
    removedFromFolder: {
        en: 'Removed from its folder',
        qc: 'Retiré de son dossier',
    },
    moreActions: {
        en: 'More',
        qc: 'Plus d’options',
    },
    moreInfo: {
        en: 'More info',
        qc: 'Plus d’infos',
    },
    lastUsed: {
        en: 'Last used',
        qc: 'Dernière utilisation',
    },
    modified: {
        en: 'Modified',
        qc: 'Modifié',
    },
    created: {
        en: 'Created',
        qc: 'Créé',
    },
    never: {
        en: 'Never',
        qc: 'Jamais',
    },
    trash: {
        en: 'Trash',
        qc: 'Corbeille',
    },
    trashEmpty: {
        en: 'The trash is empty',
        qc: 'La corbeille est vide',
    },
    trashEmptyBody: {
        en: 'Deleted items wait here until you empty it.',
        qc: 'Les éléments supprimés attendent ici jusqu’à ce que vous la vidiez.',
    },
    emptyTrash: {
        en: 'Empty trash',
        qc: 'Vider la corbeille',
    },
    moveToTrash: {
        en: 'Move to trash',
        qc: 'Mettre à la corbeille',
    },
    trashedOne: {
        en: 'Moved to trash',
        qc: 'Mis à la corbeille',
    },
    trashedMany: {
        en: '{n} items moved to trash',
        qc: '{n} éléments mis à la corbeille',
    },
    restore: {
        en: 'Restore',
        qc: 'Restaurer',
    },
    restoredOne: {
        en: 'Restored',
        qc: 'Restauré',
    },
    restoredMany: {
        en: '{n} items restored',
        qc: '{n} éléments restaurés',
    },
    deleteForever: {
        en: 'Delete forever',
        qc: 'Supprimer définitivement',
    },
    deleteForeverTitle: {
        en: 'Delete forever?',
        qc: 'Supprimer définitivement ?',
    },
    deleteOneBody: {
        en: '“{name}” will be erased on all your devices. This cannot be undone.',
        qc: '« {name} » sera effacé de tous vos appareils. Cette action est irréversible.',
    },
    deleteManyBody: {
        en: '{n} items will be erased on all your devices. This cannot be undone.',
        qc: '{n} éléments seront effacés de tous vos appareils. Cette action est irréversible.',
    },
    deletedForever: {
        en: 'Deleted',
        qc: 'Supprimé',
    },
    noPinned: {
        en: 'Nothing pinned',
        qc: 'Rien d’épinglé',
    },
    noPinnedBody: {
        en: 'Pin the items you use most to keep them at the top.',
        qc: 'Épinglez les éléments que vous utilisez le plus pour les garder en haut.',
    },
    selectedCount: {
        en: '{n} selected',
        qc: '{n} sélectionnés',
    },
    clearSelection: {
        en: 'Clear the selection',
        qc: 'Annuler la sélection',
    },
    finishEditing: {
        en: 'Save or cancel your changes first',
        qc: 'Enregistrez ou annulez d’abord vos modifications',
    },
    fieldTitle: {
        en: 'Title',
        qc: 'Titre',
    },
    fieldName: {
        en: 'Field name',
        qc: 'Nom du champ',
    },
    fieldValue: {
        en: 'Value',
        qc: 'Valeur',
    },
    fieldNote: {
        en: 'Note',
        qc: 'Note',
    },
    fieldWebsite: {
        en: 'Website',
        qc: 'Site Web',
    },
    fieldOtherWebsite: {
        en: 'Other website',
        qc: 'Autre site Web',
    },
    addWebsite: {
        en: 'Add a website',
        qc: 'Ajouter un site Web',
    },
    removeWebsite: {
        en: 'Remove this website',
        qc: 'Retirer ce site Web',
    },
    fieldTotpCode: {
        en: '2FA code',
        qc: 'Code 2FA',
    },
    fieldSecret: {
        en: 'Secret key',
        qc: 'Clé secrète',
    },
    fieldIssuer: {
        en: 'Service',
        qc: 'Service',
    },
    fieldAccount: {
        en: 'Account',
        qc: 'Compte',
    },
    fieldExpiry: {
        en: 'Expires',
        qc: 'Expiration',
    },
    expiryHint: {
        en: 'MM/YY',
        qc: 'MM/AA',
    },
    totpHint: {
        en: 'Key or otpauth:// address',
        qc: 'Clé ou adresse otpauth://',
    },
    totpUnreadable: {
        en: 'This key is not valid',
        qc: 'Cette clé n’est pas valide',
    },
    customField: {
        en: 'Custom field',
        qc: 'Champ personnalisé',
    },
    addField: {
        en: 'Add a field',
        qc: 'Ajouter un champ',
    },
    removeField: {
        en: 'Remove this field',
        qc: 'Retirer ce champ',
    },
    fieldTypeText: {
        en: 'Text',
        qc: 'Texte',
    },
    fieldTypeHidden: {
        en: 'Hidden text',
        qc: 'Texte masqué',
    },
    fieldTypeTotp: {
        en: '2FA key',
        qc: 'Clé 2FA',
    },
    newType: {
        en: 'New: {type}',
        qc: 'Nouveau : {type}',
    },
    editType: {
        en: 'Edit: {type}',
        qc: 'Modifier : {type}',
    },
    discardTitle: {
        en: 'Discard changes?',
        qc: 'Abandonner les modifications ?',
    },
    discardBody: {
        en: 'What you typed will be lost.',
        qc: 'Ce que vous avez saisi sera perdu.',
    },
    changesSaved: {
        en: 'Changes saved',
        qc: 'Modifications enregistrées',
    },
    itemCreated: {
        en: 'Saved to your vault',
        qc: 'Enregistré dans votre coffre',
    },
    previousPasswords: {
        en: 'Previous passwords ({n})',
        qc: 'Mots de passe précédents ({n})',
    },
    usedUntil: {
        en: 'Used until {date}',
        qc: 'Utilisé jusqu’au {date}',
    },
    passkeyExplain: {
        en: 'This passkey signs you in when the website asks for one. It cannot be edited.',
        qc: 'Cette clé d’accès vous connecte lorsque le site Web la demande. Elle ne peut pas être modifiée.',
    },
    alsoUsedByOne: {
        en: '{name} uses the same password.',
        qc: '{name} utilise le même mot de passe.',
    },
    alsoUsedByMany: {
        en: '{n} other logins use the same password.',
        qc: '{n} autres identifiants utilisent le même mot de passe.',
    },
    passwordOnly: {
        en: 'Password',
        qc: 'Mot de passe',
    },
    generatePassword: {
        en: 'Generate a password',
        qc: 'Générer un mot de passe',
    },
    usePassword: {
        en: 'Use this password',
        qc: 'Utiliser ce mot de passe',
    },
    genKind: {
        en: 'Kind of password',
        qc: 'Type de mot de passe',
    },
    genRandom: {
        en: 'Random',
        qc: 'Aléatoire',
    },
    genMemorable: {
        en: 'Memorable',
        qc: 'Mémorisable',
    },
    genToken: {
        en: 'Token',
        qc: 'Jeton',
    },
    genLengthShort: {
        en: 'Characters',
        qc: 'Caractères',
    },
    genWords: {
        en: 'Words',
        qc: 'Mots',
    },
    genAddNumber: {
        en: 'Add a number',
        qc: 'Ajouter un nombre',
    },
    genSeparator: {
        en: 'Between words',
        qc: 'Entre les mots',
    },
    genHyphen: {
        en: 'Hyphens',
        qc: 'Traits d’union',
    },
    genSpace: {
        en: 'Spaces',
        qc: 'Espaces',
    },
    genPeriod: {
        en: 'Periods',
        qc: 'Points',
    },
    genComma: {
        en: 'Commas',
        qc: 'Virgules',
    },
    genUnderscore: {
        en: 'Underscores',
        qc: 'Traits de soulignement',
    },
    genNothing: {
        en: 'Nothing',
        qc: 'Rien',
    },
    genHistory: {
        en: 'Recent passwords',
        qc: 'Mots de passe récents',
    },
    genHistoryEmpty: {
        en: 'Passwords you generate show here until you lock the vault.',
        qc: 'Les mots de passe générés s’affichent ici jusqu’au verrouillage du coffre.',
    },
    healthTitle: {
        en: 'Password check',
        qc: 'Vérification des mots de passe',
    },
    vaultOpening: {
        en: 'Opening your vault',
        qc: 'Ouverture de votre coffre',
    },
    healthNav: {
        en: 'Password check',
        qc: 'Vérification',
    },
    healthIntro: {
        en: 'Worked out on this device. Nothing about your passwords is sent anywhere.',
        qc: 'Vérifié sur cet appareil. Rien sur vos mots de passe n’est envoyé ailleurs.',
    },
    healthWeak: {
        en: 'Weak passwords',
        qc: 'Mots de passe faibles',
    },
    healthWeakBody: {
        en: 'Easy to guess. Change these first.',
        qc: 'Faciles à deviner. Changez ceux-ci en premier.',
    },
    healthReused: {
        en: 'Reused passwords',
        qc: 'Mots de passe réutilisés',
    },
    healthReusedBody: {
        en: 'One leaked website opens the others.',
        qc: 'Une fuite sur un site ouvre les autres.',
    },
    healthMissing: {
        en: '2FA not set up',
        qc: '2FA non configurée',
    },
    healthMissingBody: {
        en: 'These websites offer a second step, and no code is saved here.',
        qc: 'Ces sites Web offrent une deuxième étape, et aucun code n’est enregistré ici.',
    },
    healthAllGood: {
        en: 'Nothing to fix here',
        qc: 'Rien à corriger ici',
    },
    sharedBy: {
        en: 'Same password, {n} logins',
        qc: 'Même mot de passe, {n} identifiants',
    },
    unlockHint: {
        en: 'Enter the PIN of this device.',
        qc: 'Entrez le NIP de cet appareil.',
    },
    wrongPin: {
        en: 'That PIN is not right. Try again.',
        qc: 'Ce NIP n’est pas le bon. Réessayez.',
    },
    syncedNow: {
        en: 'Vault synced',
        qc: 'Coffre synchronisé',
    },
    noFormHere: {
        en: 'No matching form on this page',
        qc: 'Aucun formulaire correspondant sur cette page',
    },
    settingsGeneral: {
        en: 'General',
        qc: 'Général',
    },
    settingsInPages: {
        en: 'In web pages',
        qc: 'Dans les pages Web',
    },
    settingsExcluded: {
        en: 'Websites left alone',
        qc: 'Sites Web ignorés',
    },
    settingsExcludedNone: {
        en: 'None. Choose “Never for this website” when asked to save a login to add one.',
        qc: 'Aucun. Choisissez « Jamais pour ce site » lorsqu’on vous propose d’enregistrer un identifiant pour en ajouter un.',
    },
    settingsExcludedRemove: {
        en: 'Stop ignoring {site}',
        qc: 'Ne plus ignorer {site}',
    },
    settingTheme: {
        en: 'Appearance',
        qc: 'Apparence',
    },
    themeSystem: {
        en: 'System',
        qc: 'Système',
    },
    themeLight: {
        en: 'Light',
        qc: 'Clair',
    },
    themeDark: {
        en: 'Dark',
        qc: 'Sombre',
    },
    settingLockAfter: {
        en: 'Lock after',
        qc: 'Verrouiller après',
    },
    lockOneMinute: {
        en: '1 minute',
        qc: '1 minute',
    },
    lockMinutes: {
        en: '{n} minutes',
        qc: '{n} minutes',
    },
    lockWithBrowser: {
        en: 'When the browser closes',
        qc: 'À la fermeture du navigateur',
    },
    settingFieldIcon: {
        en: 'Show the VaultWares button in fields',
        qc: 'Afficher le bouton VaultWares dans les champs',
    },
    settingFieldIconHint: {
        en: 'Click it to pick a login, or use Down arrow in an empty field.',
        qc: 'Cliquez dessus pour choisir un identifiant, ou utilisez la flèche bas dans un champ vide.',
    },
    settingAutoCopyTotp: {
        en: 'Copy the 2FA code after filling',
        qc: 'Copier le code 2FA après le remplissage',
    },
    settingAutoCopyTotpHint: {
        en: 'Ready to paste on the next page.',
        qc: 'Prêt à coller sur la page suivante.',
    },
    importTitle: {
        en: 'Import and export',
        qc: 'Importer et exporter',
    },
    importCompletes: {
        en: 'Completes a saved login',
        qc: 'Complète un compte enregistré',
    },
    importEncrypted: {
        en: 'This Proton Pass export is protected by a passphrase. Export again and choose the ZIP format without encryption.',
        qc: 'Cet export Proton Pass est protégé par une phrase secrète. Exportez de nouveau en choisissant le format ZIP sans chiffrement.',
    },
    importBody: {
        en: 'Proton Pass (.zip, .json, .csv), Bitwarden, Chrome, LastPass and 1Password (.csv). For Proton Pass, use the ZIP: the CSV leaves out passkeys. The file is read on this device and never uploaded.',
        qc: 'Proton Pass (.zip, .json, .csv), Bitwarden, Chrome, LastPass et 1Password (.csv). Pour Proton Pass, prenez le ZIP : le CSV ne contient pas les clés d’accès. Le fichier est lu sur cet appareil et n’est jamais téléversé.',
    },
    exportCsv: {
        en: 'Export the vault as CSV (not encrypted)',
        qc: 'Exporter le coffre en CSV (non chiffré)',
    },
    importFailed: {
        en: 'The import stopped before the end.',
        qc: 'L’importation s’est arrêtée avant la fin.',
    },
    importedOne: {
        en: '1 item imported.',
        qc: '1 élément importé.',
    },
    importedMany: {
        en: '{n} items imported.',
        qc: '{n} éléments importés.',
    },
    importFound: {
        en: '{source}: {n} found, {selected} selected',
        qc: '{source} : {n} trouvés, {selected} sélectionnés',
    },
    selectAll: {
        en: 'Select all',
        qc: 'Tout sélectionner',
    },
    selectNone: {
        en: 'Select none',
        qc: 'Tout désélectionner',
    },
    skipDuplicates: {
        en: 'Skip duplicates',
        qc: 'Ignorer les doublons',
    },
    alreadySaved: {
        en: 'Already saved',
        qc: 'Déjà enregistré',
    },
    importSkippedOne: {
        en: '1 row could not be imported',
        qc: '1 ligne n’a pas pu être importée',
    },
    importSkippedMany: {
        en: '{n} rows could not be imported',
        qc: '{n} lignes n’ont pas pu être importées',
    },
    importing: {
        en: 'Importing {done} of {total}…',
        qc: 'Importation {done} sur {total}…',
    },
    importOne: {
        en: 'Import 1 item',
        qc: 'Importer 1 élément',
    },
    importMany: {
        en: 'Import {n} items',
        qc: 'Importer {n} éléments',
    },
    saveNever: {
        en: 'Never for this website',
        qc: 'Jamais pour ce site',
    },
    fieldButton: {
        en: 'Open VaultWares',
        qc: 'Ouvrir VaultWares',
    },
    codeCopied: {
        en: '2FA code copied',
        qc: 'Code 2FA copié',
    },
    codeCopy: {
        en: 'Copy code',
        qc: 'Copier le code',
    },
    codeFill: {
        en: 'Fill code',
        qc: 'Remplir le code',
    },
    confirmCardFrameFill: {
        en: 'Fill card details into {host}?',
        qc: 'Remplir les détails de la carte dans {host} ?',
    },
    mpRestorePinLabel: {
        en: 'Local PIN (at least 4 characters)',
        qc: 'NIP local (au moins 4 caractères)',
    },
    pinMinLengthError: {
        en: 'Choose a local PIN of at least 4 characters.',
        qc: 'Choisissez un NIP local d’au moins 4 caractères.',
    },
    enrollCheckingStatus: {
        en: 'Checking device status…',
        qc: 'Vérification de l’état de l’appareil…',
    },
    enrollUnlockFirst: {
        en: 'Unlock the vault first — the key being wrapped only exists while it is open.',
        qc: 'Déverrouillez d’abord le coffre — la clé à protéger n’existe que lorsqu’il est ouvert.',
    },
    enrollPasswordPlaceholder: {
        en: 'At least {n} characters',
        qc: 'Au moins {n} caractères',
    },
    enrollCharactersCount: {
        en: '{count}/{min} characters',
        qc: '{count}/{min} caractères',
    },
    enrollConfirmLabel: {
        en: 'Confirm',
        qc: 'Confirmer',
    },
    enrollPasswordMismatch: {
        en: 'The two entries do not match.',
        qc: 'Les deux entrées ne correspondent pas.',
    },
    enrollNoRecoveryNote: {
        en: 'Your items are not re-encrypted — this wraps the existing key, so nothing in the vault changes and a later password change will not touch them either. There is no recovery if you forget it.',
        qc: 'Vos éléments ne sont pas rechiffrés — ceci enveloppe la clé existante, donc rien ne change dans le coffre et un changement ultérieur ne les touchera pas non plus. Aucune récupération n’est possible en cas d’oubli.',
    },
    enrollBusy: {
        en: 'Enrolling…',
        qc: 'Inscription…',
    },
    enrollSetAction: {
        en: 'Set master password',
        qc: 'Définir le mot de passe maître',
    },
    enrollFailed: {
        en: 'Enrollment failed.',
        qc: 'L’inscription a échoué.',
    },
    enrollOtherDevicesTitle: {
        en: 'Other devices',
        qc: 'Autres appareils',
    },
    enrollUnreachableNote: {
        en: 'vault-warden is unreachable, so this shows local state only. Check the sync server address in Settings and that the host is on your tailnet.',
        qc: 'vault-warden est injoignable, seul l’état local est affiché. Vérifiez l’adresse du serveur de synchronisation dans Paramètres et que l’hôte est sur votre tailnet.',
    },
    enrollHowToConnectOther: {
        en: 'On another device, open the vault and choose “I already have a master password”. Your PIN stays local to this browser.',
        qc: 'Sur un autre appareil, ouvrez le coffre et choisissez « J’ai déjà un mot de passe maître ». Votre NIP reste local à ce navigateur.',
    },
    enrollDoneToast: {
        en: 'Master password set.',
        qc: 'Mot de passe maître défini.',
    },
    enrollStateUninitialised: {
        en: 'Finish setup before enabling other devices.',
        qc: 'Terminez la configuration avant d’activer d’autres appareils.',
    },
    enrollStateLocalOnly: {
        en: 'This vault exists on this browser only. Set a master password to open it from your phone.',
        qc: 'Ce coffre n’existe que dans ce navigateur. Définissez un mot de passe maître pour l’ouvrir sur votre téléphone.',
    },
    enrollStateEnrolled: {
        en: 'Other devices can open this vault with your master password. Enrolled {date}.',
        qc: 'D’autres appareils peuvent ouvrir ce coffre avec votre mot de passe maître. Activé le {date}.',
    },
    enrollStateRemoteAvailable: {
        en: 'This account already has a master password. Enter it to bring this device online.',
        qc: 'Ce compte possède déjà un mot de passe maître. Entrez-le pour synchroniser cet appareil.',
    },
    enrollErrMinLength: {
        en: 'Use at least {n} characters. This one is wrapped on the server, where a short password can be attacked offline.',
        qc: 'Utilisez au moins {n} caractères. Cette clé est stockée sur le serveur, où un mot de passe court peut être attaqué hors ligne.',
    },
    enrollErrDigitsOnly: {
        en: 'Digits alone are guessable at this length. Use a passphrase.',
        qc: 'Des chiffres seuls sont faciles à deviner à cette longueur. Utilisez une phrase secrète.',
    },
    mobileFieldSite: {
        en: 'Site',
        qc: 'Site',
    },
    mobileFieldEmail: {
        en: 'Email',
        qc: 'Courriel',
    },
    mobileFieldUsername: {
        en: 'Username',
        qc: 'Nom d’utilisateur',
    },
    mobileFieldPassword: {
        en: 'Password',
        qc: 'Mot de passe',
    },
    mobileFieldNotes: {
        en: 'Notes',
        qc: 'Notes',
    },
    mobileFieldNote: {
        en: 'Note',
        qc: 'Note',
    },
    mobileFieldHolder: {
        en: 'Cardholder',
        qc: 'Titulaire',
    },
    mobileFieldNumber: {
        en: 'Number',
        qc: 'Numéro',
    },
    mobileFieldExpires: {
        en: 'Expires',
        qc: 'Expiration',
    },
    mobileFieldCvv: {
        en: 'CVV',
        qc: 'CVV',
    },
    mobileFieldName: {
        en: 'Name',
        qc: 'Nom',
    },
    mobileFieldStreet: {
        en: 'Street',
        qc: 'Rue',
    },
    mobileFieldCity: {
        en: 'City',
        qc: 'Ville',
    },
    mobileFieldRegion: {
        en: 'Region',
        qc: 'Province ou région',
    },
    mobileFieldPostal: {
        en: 'Postal code',
        qc: 'Code postal',
    },
    mobileFieldCountry: {
        en: 'Country',
        qc: 'Pays',
    },
    mobileFieldPhone: {
        en: 'Phone',
        qc: 'Téléphone',
    },
    mobileFieldIssuer: {
        en: 'Issuer',
        qc: 'Émetteur',
    },
    mobileAccount: {
        en: 'Account',
        qc: 'Compte',
    },
    mobileInstallTap: {
        en: 'Add this to your Home Screen — tap',
        qc: 'Ajoutez ceci à votre écran d’accueil — touchez',
    },
    mobileShare: {
        en: 'Share',
        qc: 'Partager',
    },
    mobileInstallThen: {
        en: 'then',
        qc: 'puis',
    },
    mobileAdd: {
        en: 'Add',
        qc: 'Ajouter',
    },
    mobileInstallAdd: {
        en: 'Add to Home Screen',
        qc: 'Sur l’écran d’accueil',
    },
    mobileInstallWhy: {
        en: 'Safari clears the offline copy after about a week otherwise.',
        qc: 'Sinon, Safari efface la copie hors ligne après environ une semaine.',
    },
    mobileInstallDismiss: {
        en: 'Don’t show again',
        qc: 'Ne plus afficher',
    },
    mobileUnreachableTitle: {
        en: 'Can’t reach the vault',
        qc: 'Coffre injoignable',
    },
    mobileUnreachableBody: {
        en: 'vault-warden answers only on the tailnet. Check that Tailscale is connected on this phone, then try again.',
        qc: 'vault-warden ne répond que sur le tailnet. Vérifiez que Tailscale est connecté sur ce téléphone, puis réessayez.',
    },
    mobileTryAgain: {
        en: 'Try again',
        qc: 'Réessayer',
    },
    mobileNotEnrolledTitle: {
        en: 'No master password yet',
        qc: 'Aucun mot de passe maître',
    },
    mobileNotEnrolledBody: {
        en: 'This phone opens the vault with a master password, and none has been set. Open the extension on your computer and set one there first.',
        qc: 'Ce téléphone ouvre le coffre avec un mot de passe maître, et aucun n’est défini. Ouvrez l’extension sur votre ordinateur et définissez-en un d’abord.',
    },
    mobileCheckAgain: {
        en: 'Check again',
        qc: 'Vérifier de nouveau',
    },
    mobileWrongPassword: {
        en: 'That password does not open this vault.',
        qc: 'Ce mot de passe n’ouvre pas ce coffre.',
    },
    mobileUnlockingAs: {
        en: 'Unlocking as',
        qc: 'Déverrouillage en tant que',
    },
    mobileDeriving: {
        en: 'Deriving key…',
        qc: 'Dérivation de la clé…',
    },
    mobileUnlock: {
        en: 'Unlock',
        qc: 'Déverrouiller',
    },
    mobileArgonNote: {
        en: 'Argon2id runs on this phone; the password never leaves it.',
        qc: 'Argon2id s’exécute sur ce téléphone; le mot de passe ne le quitte jamais.',
    },
    mobileAuthenticator: {
        en: 'Authenticator',
        qc: 'Authentificateur',
    },
    mobileCopyField: {
        en: 'Copy: {label}',
        qc: 'Copier : {label}',
    },
    mobileHideField: {
        en: 'Hide: {label}',
        qc: 'Masquer : {label}',
    },
    mobileShowField: {
        en: 'Show: {label}',
        qc: 'Afficher : {label}',
    },
    mobileOneTimeCode: {
        en: 'One-time code',
        qc: 'Code à usage unique',
    },
    mobilePasskeyNote: {
        en: 'This page cannot sign in with passkeys. Use the browser extension, or the VaultWarden iPhone app.',
        qc: 'Cette page ne peut pas se connecter avec des clés d’accès. Utilisez l’extension de navigateur ou l’application iPhone VaultWarden.',
    },
    mobileBack: {
        en: 'Back to the list',
        qc: 'Retour à la liste',
    },
    mobileConnecting: {
        en: 'Connecting…',
        qc: 'Connexion…',
    },
    mobileSearch: {
        en: 'Search {n} items',
        qc: 'Rechercher parmi {n} éléments',
    },
    mobileLock: {
        en: 'Lock the vault',
        qc: 'Verrouiller le coffre',
    },
    mobileEmpty: {
        en: 'This vault has no items yet.',
        qc: 'Ce coffre ne contient encore aucun élément.',
    },
    mobileNoMatch: {
        en: 'Nothing matches “{query}”.',
        qc: 'Aucun résultat pour « {query} ».',
    },
    mobileCopied: {
        en: '{label} copied — clears in {time}',
        qc: '{label} : copié — effacé dans {time}',
    },
    mobileClipboardCleared: {
        en: 'Clipboard cleared',
        qc: 'Presse-papiers effacé',
    },
    mobileUnreadable: {
        en: 'Items on the server that this vault’s key cannot open, and so are not shown: {n}. Usually left behind by a key change; they can no longer be opened.',
        qc: 'Éléments sur le serveur que la clé de ce coffre ne peut pas ouvrir, donc non affichés : {n}. Ils restent généralement d’un changement de clé et ne peuvent plus être ouverts.',
    },
    restoreNotEnrolled: {
        en: 'This account has no master password yet.',
        qc: 'Ce compte n’a pas encore de mot de passe maître.',
    },
    restoreWrongPassword: {
        en: 'Incorrect master password.',
        qc: 'Mot de passe maître incorrect.',
    },
    restoreNoKeychain: {
        en: 'The server has no keys for this account.',
        qc: 'Le serveur n’a aucune clé pour ce compte.',
    },
    enrollLocked: {
        en: 'Unlock the vault before setting a master password.',
        qc: 'Déverrouillez le coffre avant de définir un mot de passe maître.',
    },
    importRepeated: {
        en: 'Repeated in this file',
        qc: 'Répété dans ce fichier',
    },
    importBadZip: {
        en: 'This ZIP file is damaged or is not a ZIP file.',
        qc: 'Ce fichier ZIP est endommagé ou n’en est pas un.',
    },
    importZipUnsupported: {
        en: 'This ZIP file uses a format that cannot be read here.',
        qc: 'Ce fichier ZIP utilise un format illisible ici.',
    },
    importZipTooBig: {
        en: 'This ZIP file holds more than 64 MB of data to import.',
        qc: 'Ce fichier ZIP contient plus de 64 Mo de données à importer.',
    },
    importBadJson: {
        en: 'This is not a valid JSON file.',
        qc: 'Ce fichier JSON n’est pas valide.',
    },
    importNoVaults: {
        en: 'No vaults found. Is this a Proton Pass export?',
        qc: 'Aucun coffre trouvé. Est-ce bien une exportation Proton Pass?',
    },
    importNoRows: {
        en: 'The file has no data rows.',
        qc: 'Le fichier ne contient aucune donnée.',
    },
    importNoPasswordColumn: {
        en: 'No password column found. Supported: Proton Pass (.zip/.json/.csv), Bitwarden, Chrome, LastPass and 1Password CSV.',
        qc: 'Aucune colonne de mot de passe trouvée. Formats acceptés : Proton Pass (.zip/.json/.csv), Bitwarden, Chrome, LastPass et CSV 1Password.',
    },
    importZipEmpty: {
        en: 'No data.json or .csv file found in this ZIP file.',
        qc: 'Aucun fichier data.json ou .csv trouvé dans ce fichier ZIP.',
    },
} satisfies StringTable;

export type StringKey = keyof typeof STRINGS;

function detectLocale(): Locale {
    const language = (
        typeof navigator !== 'undefined' ? navigator.language : 'en'
    ).toLowerCase();
    return language.startsWith('fr') ? 'qc' : 'en';
}

let activeLocale: Locale = detectLocale();

export function getLocale(): Locale {
    return activeLocale;
}

export function setLocale(locale: Locale): void {
    activeLocale = locale;
}

/**
 * Looks up a string and substitutes `{name}` placeholders.
 */
export function t(key: StringKey, vars?: Record<string, string>): string {
    const entry = STRINGS[key];
    let value = entry[activeLocale] ?? entry.en;
    if (vars) {
        for (const [name, replacement] of Object.entries(vars)) {
            value = value.split(`{${name}}`).join(replacement);
        }
    }
    return value;
}
