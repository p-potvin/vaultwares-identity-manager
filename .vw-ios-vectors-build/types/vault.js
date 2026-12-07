/** The identifier to show for a login, preferring whichever is filled. */
export function loginIdentifier(login) {
    return login.email || login.username || '';
}
export const DEFAULT_SETTINGS = {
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
    // greencloud over the tailnet. Nothing runs on 127.0.0.1 on a workstation,
    // and an always-on host is what lets the phone reach the vault when this
    // machine is asleep.
    syncServerUrl: 'https://warden.vaultwares.ca/v1',
    syncLocalToken: '',
};
