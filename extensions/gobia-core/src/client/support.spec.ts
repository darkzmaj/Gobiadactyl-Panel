import { describe, expect, it } from 'vitest';
import { parseSupportSettings, SUPPORT_DEFAULTS } from './support';

describe('support page settings', () => {
    it('uses the shipped defaults for empty settings and shows the page', () => {
        expect(parseSupportSettings({})).toEqual({ show: true, content: SUPPORT_DEFAULTS });
        expect(parseSupportSettings({ support_title: '   ', support_show: null }).content.title).toBe(
            SUPPORT_DEFAULTS.title
        );
    });

    it('takes an administrator override, hides the page, and never renders a non http link', () => {
        const settings = parseSupportSettings({
            support_show: false,
            support_title: 'My Panel',
            support_discord_url: 'https://discord.gg/example',
            support_docs_url: 'javascript:alert(1)',
        });

        expect(settings.show).toBe(false);
        expect(settings.content.title).toBe('My Panel');
        expect(settings.content.discordUrl).toBe('https://discord.gg/example');
        expect(settings.content.docsUrl).toBe(SUPPORT_DEFAULTS.docsUrl);
    });
});
