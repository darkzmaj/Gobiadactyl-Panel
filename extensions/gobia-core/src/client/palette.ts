/**
 * A person's own background and main colour (Account, Appearance). The Gobia theme draws with two ramps, the neutrals
 * (--n-*) and the brand colour (--p-*), plus the panel's tokens (--background, --primary, ...). This derives both ramps
 * for light and dark from the two picked colours, in OKLCH so every step keeps the picked hue, and writes them into one
 * <style> that overrides the theme. The background is used as picked in the scheme it belongs to (a dark colour in dark,
 * a light one in light); the other scheme gets a shade of the same hue. The main colour is moved lighter or darker only
 * as far as it must to keep 3:1 against the page and cards, and button text is whichever of near-black and near-white
 * reads better on it.
 */

export interface Colors {
    background: string | null;
    accent: string | null;
}

interface Lch {
    l: number;
    c: number;
    h: number;
}

const HEX = /^#[0-9a-f]{6}$/;
const STYLE_ID = 'gobia-palette';
const STORAGE_KEY = 'gobia:palette';
const STEPS = ['50', '100', '200', '300', '400', '500', '600', '700', '800', '900'] as const;

type Ramp = Record<(typeof STEPS)[number] | 'black', string>;

export function isColor(value: unknown): value is string {
    return typeof value === 'string' && HEX.test(value);
}

const toLinear = (c: number) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
const fromLinear = (c: number) => (c <= 0.0031308 ? 12.92 * c : 1.055 * c ** (1 / 2.4) - 0.055);
const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));

function hexToLinear(hex: string): [number, number, number] {
    return [1, 3, 5].map((i) => toLinear(parseInt(hex.slice(i, i + 2), 16) / 255)) as [number, number, number];
}

export function hexToLch(hex: string): Lch {
    const [r, g, b] = hexToLinear(hex);
    const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b);
    const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b);
    const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
    const A = 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s;
    const B = 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s;

    return {
        l: 0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s,
        c: Math.hypot(A, B),
        h: Math.atan2(B, A),
    };
}

function lchToLinear({ l: L, c, h }: Lch): [number, number, number] {
    const a = c * Math.cos(h);
    const b = c * Math.sin(h);
    const l = (L + 0.3963377774 * a + 0.2158037573 * b) ** 3;
    const m = (L - 0.1055613458 * a - 0.0638541728 * b) ** 3;
    const s = (L - 0.0894841775 * a - 1.291485548 * b) ** 3;

    return [
        4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s,
        -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s,
        -0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s,
    ];
}

/** Into sRGB, giving up chroma (never lightness or hue) until the colour fits. */
export function lchToHex(color: Lch): string {
    let lch = { ...color, l: clamp(color.l, 0, 1) };
    let rgb = lchToLinear(lch);
    for (let i = 0; i < 40 && rgb.some((v) => v < -1e-4 || v > 1 + 1e-4); i++) {
        lch = { ...lch, c: lch.c * 0.9 };
        rgb = lchToLinear(lch);
    }

    return (
        '#' +
        rgb
            .map((v) =>
                Math.round(fromLinear(clamp(v, 0, 1)) * 255)
                    .toString(16)
                    .padStart(2, '0'),
            )
            .join('')
    );
}

function luminance(hex: string): number {
    const [r, g, b] = hexToLinear(hex);

    return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

export function contrast(a: string, b: string): number {
    const [x, y] = [luminance(a), luminance(b)].sort((p, q) => q - p);

    return (x + 0.05) / (y + 0.05);
}

const channels = (hex: string) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16)).join(' ');

/** The neutral ramp of one scheme: 900 is the page, 800 cards, 600 borders, 300/400 secondary text, 50/100 text. */
export function neutrals(bg: string, dark: boolean): { ramp: Ramp; input: string } {
    const { l, c, h } = hexToLch(bg);
    const base = clamp(l, dark ? 0.1 : 0.92, dark ? 0.26 : 1);
    const page = base === l ? bg : null;
    const surface = (L: number) => lchToHex({ l: L, c: Math.min(c, dark ? 0.06 : 0.03), h });
    const text = (L: number) => lchToHex({ l: L, c: Math.min(c, 0.02), h });
    const ramp: Ramp = dark
        ? {
              black: surface(Math.max(0.05, base - 0.04)),
              '900': page ?? surface(base),
              '800': surface(base + 0.035),
              '700': surface(base + 0.07),
              '600': surface(base + 0.13),
              '500': text(base + 0.27),
              '400': text(0.7),
              '300': text(0.75),
              '200': text(0.87),
              '100': text(0.945),
              '50': text(0.975),
          }
        : {
              black: text(0.17),
              '900': page ?? surface(base),
              '800': surface(Math.min(1, base + 0.025)),
              '700': surface(base - 0.025),
              '600': surface(base - 0.075),
              '500': text(0.76),
              '400': text(0.48),
              '300': text(0.45),
              '200': text(0.36),
              '100': text(0.22),
              '50': text(0.17),
          };

    return { ramp, input: surface(dark ? base + 0.16 : base - 0.13) };
}

/** The main colour's ramp for one scheme, its 500 readable (3:1) on every given surface. */
export function accents(
    accent: string,
    surfaces: string[],
    dark: boolean,
): { ramp: Ramp; fg: (hex: string) => string } {
    const { l, c, h } = hexToLch(accent);
    const at = (L: number, k = 1) => lchToHex({ l: clamp(L, 0.12, 0.98), c: c * k, h });
    const readable = (hex: string) => surfaces.every((s) => contrast(hex, s) >= 3);
    let main = l;
    for (let i = 0; i < 90 && !readable(at(main)); i++) {
        main = clamp(main + (dark ? 0.01 : -0.01), 0.12, 0.98);
    }
    const p500 = readable(accent) ? accent : at(main);
    if (readable(accent)) {
        main = l;
    }
    const ramp: Ramp = dark
        ? {
              black: at(0.15),
              '50': at(0.97, 0.12),
              '100': at(0.93, 0.25),
              '200': at(0.87, 0.5),
              '300': at(Math.min(main + 0.08, 0.92), 0.85),
              '400': at(main + 0.04),
              '500': p500,
              '600': at(main - 0.06),
              '700': at(main - 0.12),
              '800': at(main - 0.18),
              '900': at(main - 0.25),
          }
        : {
              black: at(0.15),
              '50': at(0.97, 0.12),
              '100': at(0.93, 0.25),
              '200': at(0.85, 0.5),
              '300': at(0.75, 0.8),
              '400': at(Math.min(main + 0.1, 0.8)),
              '500': p500,
              '600': at(main - 0.08),
              '700': at(main - 0.15),
              '800': at(main - 0.22),
              '900': at(main - 0.29),
          };
    const light = '#ffffff';
    const darkText = lchToHex({ l: 0.1, c: Math.min(c, 0.02), h });

    return {
        ramp,
        fg: (hex) => (contrast(light, hex) >= contrast(darkText, hex) ? light : darkText),
    };
}

/** The theme's own page and card colours, which stay when no background is picked. */
const DEFAULT_SURFACES = {
    light: ['#f6f8fb', '#ffffff'],
    dark: ['#0a0f17', '#10161f'],
};

function declarations({ background, accent }: Colors, dark: boolean): string[] {
    const out: string[] = [];
    const set = (name: string, value: string) => out.push(`--${name}: ${value};`);
    const n = background ? neutrals(background, dark) : null;
    if (n) {
        const r = n.ramp;
        STEPS.forEach((step) => set(`n-${step}`, channels(r[step])));
        set('n-black', channels(r.black));
        const tokens: [string, string][] = [
            ['background', r['900']],
            ['foreground', r['100']],
            ['card', r['800']],
            ['card-foreground', r['100']],
            ['popover', dark ? r['700'] : r['800']],
            ['popover-foreground', r['100']],
            ['secondary', r['700']],
            ['secondary-foreground', r['100']],
            ['muted', r['700']],
            ['muted-foreground', r['300']],
            ['border', r['600']],
            ['input', n.input],
            ['sidebar', r['800']],
            ['sidebar-foreground', r['100']],
            ['sidebar-accent', r['700']],
            ['sidebar-accent-foreground', r['100']],
            ['sidebar-border', r['600']],
        ];
        tokens.forEach(([name, value]) => set(name, value));
        if (dark) {
            set('theme-color', r['900']);
        }
    }
    if (accent) {
        const surfaces = n ? [n.ramp['900'], n.ramp['800']] : DEFAULT_SURFACES[dark ? 'dark' : 'light'];
        const { ramp, fg } = accents(accent, surfaces, dark);
        STEPS.forEach((step) => set(`p-${step}`, channels(ramp[step])));
        const ring = dark ? ramp['500'] : ramp['400'];
        const tokens: [string, string][] = [
            ['primary', ramp['500']],
            ['primary-foreground', fg(ramp['500'])],
            ['gb-primary-fg', fg(ramp['500'])],
            ['accent', ramp['400']],
            ['accent-foreground', fg(ramp['400'])],
            ['ring', ring],
            ['sidebar-primary', ramp['500']],
            ['sidebar-primary-foreground', fg(ramp['500'])],
            ['sidebar-ring', ring],
        ];
        tokens.forEach(([name, value]) => set(name, value));
        if (!dark) {
            set('theme-color', ramp['500']);
        }
    }

    return out;
}

/** The stylesheet for the picked colours; empty when both are the theme's own. Anything but #rrggbb is ignored. */
export function paletteCss(colors: Colors): string {
    const picked: Colors = {
        background: isColor(colors.background) ? colors.background : null,
        accent: isColor(colors.accent) ? colors.accent : null,
    };
    if (!picked.background && !picked.accent) {
        return '';
    }
    // html:root outranks the theme's :root, :root.dark, .light and .dark rules whatever order the sheets load in.
    let css = `html:root:not(.dark) { ${declarations(picked, false).join(' ')} }\nhtml:root.dark { ${declarations(picked, true).join(' ')} }`;
    if (picked.accent) {
        // The console is dark in both schemes.
        const { ramp } = accents(picked.accent, ['#070b11'], true);
        css += `\nhtml:root { --terminal-cursor: ${ramp['500']}; --terminal-selection: ${ramp['800']}; }`;
    }

    return css;
}

/** Applies the colours to this page and remembers them on this browser, so the next visit starts in them. */
export function applyPalette(colors: Colors): void {
    const css = paletteCss(colors);
    let style = document.getElementById(STYLE_ID);
    if (!css) {
        style?.remove();
    } else {
        if (!style) {
            style = document.createElement('style');
            style.id = STYLE_ID;
        }
        style.textContent = css;
        // Last in <head>, after the theme's stylesheet.
        document.head.appendChild(style);
    }
    try {
        if (css) {
            window.localStorage.setItem(STORAGE_KEY, JSON.stringify(colors));
        } else {
            window.localStorage.removeItem(STORAGE_KEY);
        }
    } catch {
        // Private mode: the profile still applies once it loads.
    }
}

/** The colours remembered on this browser, applied before the profile has loaded. */
export function restorePalette(): void {
    try {
        const stored = JSON.parse(window.localStorage.getItem(STORAGE_KEY) ?? 'null') as Partial<Colors> | null;
        if (stored) {
            applyPalette({
                background: stored.background ?? null,
                accent: stored.accent ?? null,
            });
        }
    } catch {
        // Nothing usable remembered.
    }
}
