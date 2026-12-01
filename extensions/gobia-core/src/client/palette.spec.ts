import { describe, expect, it } from 'vitest';
import { accents, contrast, hexToLch, lchToHex, neutrals, paletteCss } from './palette';

const SAMPLES = [
    '#000000',
    '#ffffff',
    '#1264d1',
    '#a855f7',
    '#facc15',
    '#22c55e',
    '#ef4444',
    '#808080',
    '#1a1025',
    '#fdf2f8',
];

describe('palette', () => {
    it('round-trips colours through OKLCH', () => {
        for (const hex of SAMPLES) {
            expect(lchToHex(hexToLch(hex))).toBe(hex);
        }
    });

    it('is empty for the theme defaults and ignores anything that is not #rrggbb', () => {
        expect(paletteCss({ background: null, accent: null })).toBe('');
        expect(paletteCss({ background: 'red; } body { x', accent: '#12345' })).toBe('');
        expect(paletteCss({ background: null, accent: '#a855f7' })).toContain('--primary: #a855f7;');
    });

    it('keeps the picked background in its own scheme and text readable on it in both', () => {
        for (const bg of SAMPLES) {
            for (const dark of [false, true]) {
                const { ramp } = neutrals(bg, dark);
                for (const surface of [ramp['900'], ramp['800'], ramp['700']]) {
                    expect(contrast(ramp['100'], surface)).toBeGreaterThanOrEqual(7);
                    expect(contrast(ramp['400'], surface)).toBeGreaterThanOrEqual(4);
                }
            }
        }
        expect(neutrals('#1a1025', true).ramp['900']).toBe('#1a1025');
        expect(neutrals('#fdf2f8', false).ramp['900']).toBe('#fdf2f8');
    });

    it('keeps the main colour 3:1 on the page and cards, and button text readable on it', () => {
        for (const bg of SAMPLES) {
            for (const accent of SAMPLES) {
                for (const dark of [false, true]) {
                    const surfaces = [neutrals(bg, dark).ramp['900'], neutrals(bg, dark).ramp['800']];
                    const { ramp, fg } = accents(accent, surfaces, dark);
                    for (const surface of surfaces) {
                        expect(contrast(ramp['500'], surface)).toBeGreaterThanOrEqual(3);
                    }
                    expect(contrast(fg(ramp['500']), ramp['500'])).toBeGreaterThanOrEqual(4.5);
                }
            }
        }
        // Already readable: used exactly as picked.
        expect(accents('#a855f7', ['#0a0f17', '#10161f'], true).ramp['500']).toBe('#a855f7');
    });
});
