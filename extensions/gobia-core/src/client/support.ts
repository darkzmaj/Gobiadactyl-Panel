import type { ExtensionConfig, ExtensionConfigValue } from '@pterodactyl/sdk';

/**
 * The shipped texts and links of Admin, System, Support. Administrators override each one in Gobia Core, Support; an empty
 * value means the default below, so "Reset to default" only has to clear the settings.
 */
export const SUPPORT_DEFAULTS = {
    title: 'Gobiadactyl Panel',
    description:
        'Gobiadactyl Panel is a game server control panel built on Pterodactyl 2.0: instances, consoles, a file workspace with two servers side by side, templates, offsite backups and signed one click updates, with the Gobia look.',
    credits: 'Made by Maj Kovačič (DarkZmaj). A fork of Pterodactyl, which is open source under the MIT licence.',
    discordLabel: 'Discord',
    // The owner's redirect to the current invite, so a new invite never needs a release.
    discordUrl: 'https://darkzmaj.eu/discord',
    siteLabel: 'Gobiadactyl on darkzmaj.eu',
    siteUrl: 'https://darkzmaj.eu/projects/gobia-panel/',
    docsLabel: 'Documentation',
    docsUrl: 'https://darkzmaj.eu/docs/gobia-panel/overview/',
} as const;

/** The setting keys the page reads, in the order the reset clears them. */
export const SUPPORT_SETTINGS = [
    'support_title',
    'support_description',
    'support_credits',
    'support_discord_label',
    'support_discord_url',
    'support_site_label',
    'support_site_url',
    'support_docs_label',
    'support_docs_url',
] as const;

export type SupportContent = { -readonly [K in keyof typeof SUPPORT_DEFAULTS]: string };

export interface SupportSettings {
    show: boolean;
    content: SupportContent;
}

const text = (value: ExtensionConfigValue | undefined): string => String(value ?? '').trim();

/** Only http and https links are ever rendered as links; anything else falls back to the default. */
const link = (value: ExtensionConfigValue | undefined, fallback: string): string => {
    const candidate = text(value);

    return /^https?:\/\/\S+$/i.test(candidate) ? candidate : fallback;
};

/** The Support settings from the extension's frontend settings, with every empty value replaced by its default. */
export function parseSupportSettings(config: ExtensionConfig): SupportSettings {
    const d = SUPPORT_DEFAULTS;

    return {
        show: config.support_show !== false,
        content: {
            title: text(config.support_title) || d.title,
            description: text(config.support_description) || d.description,
            credits: text(config.support_credits) || d.credits,
            discordLabel: text(config.support_discord_label) || d.discordLabel,
            discordUrl: link(config.support_discord_url, d.discordUrl),
            siteLabel: text(config.support_site_label) || d.siteLabel,
            siteUrl: link(config.support_site_url, d.siteUrl),
            docsLabel: text(config.support_docs_label) || d.docsLabel,
            docsUrl: link(config.support_docs_url, d.docsUrl),
        },
    };
}

let settings: SupportSettings = parseSupportSettings({});

/** Kept at extension setup for the Support screen. */
export function rememberSupportSettings(next: SupportSettings): void {
    settings = next;
}

export const currentSupportSettings = (): SupportSettings => settings;
