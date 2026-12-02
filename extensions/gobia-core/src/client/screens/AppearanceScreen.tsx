import { Button, ContentBox, PageContentBlock, httpErrorToHuman, toast } from '@pterodactyl/sdk';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Check, FolderTree, List, Monitor, Moon, Sun, type LucideIcon } from 'lucide-react';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { useTheme } from '@pterodactyl/sdk/theme';
import { FILE_EDITORS, publishFileEditor, SCHEMES, type FileEditor, type Scheme } from '../appearance';
import { fetchProfile, profileQueryKey, saveAppearance, saveColors, saveFileEditor, type GobiaProfile } from '../api';
import { applyPalette, isColor, type Colors } from '../palette';

const OPTIONS = {
    system: {
        label: 'System',
        text: 'Follows your device and switches at night.',
        icon: Monitor,
    },
    light: {
        label: 'Light',
        text: 'Bright and crisp for well-lit rooms.',
        icon: Sun,
    },
    dark: { label: 'Dark', text: 'Easy on the eyes in low light.', icon: Moon },
} satisfies Record<Scheme, { label: string; text: string; icon: LucideIcon }>;

const EDITORS = {
    gobia: {
        label: 'Gobia workspace',
        text: 'Explorer, tabs, two servers side by side, search and replace.',
        icon: FolderTree,
    },
    legacy: {
        label: 'Legacy',
        text: 'The classic file list; files open on their own page.',
        icon: List,
    },
} satisfies Record<FileEditor, { label: string; text: string; icon: LucideIcon }>;

/** null is the theme's own colour. */
const BACKGROUNDS: [string, string | null][] = [
    ['Gobia navy', null],
    ['Graphite', '#121212'],
    ['Plum', '#150f1f'],
    ['Forest', '#0d1612'],
    ['Ember', '#1a1210'],
    ['Paper', '#faf9f7'],
];

const ACCENTS: [string, string | null][] = [
    ['Gobia blue', null],
    ['Violet', '#8b5cf6'],
    ['Pink', '#ec4899'],
    ['Red', '#ef4444'],
    ['Orange', '#f97316'],
    ['Amber', '#f59e0b'],
    ['Green', '#22c55e'],
    ['Teal', '#14b8a6'],
];

const DEFAULT_SWATCH = { background: '#0a0f17', accent: '#1264d1' };

function OptionGroup<T extends string>(props: {
    label: string;
    values: readonly T[];
    options: Record<T, { label: string; text: string; icon: LucideIcon }>;
    selected: T;
    disabled: boolean;
    onPick: (value: T) => void;
}) {
    return (
        <div role={'radiogroup'} aria-label={props.label} className={'gb-option-list'}>
            {props.values.map((value) => {
                const { label, text, icon: Icon } = props.options[value];
                const on = props.selected === value;

                return (
                    <button
                        key={value}
                        type={'button'}
                        role={'radio'}
                        aria-checked={on}
                        disabled={props.disabled}
                        className={'gb-option' + (on ? ' selected' : '')}
                        onClick={() => props.onPick(value)}
                    >
                        <span className={'gb-file-icon'}>
                            <Icon aria-hidden />
                        </span>
                        <span style={{ flex: 1, minWidth: 0 }}>
                            <strong>{label}</strong>
                            <span>{text}</span>
                        </span>
                        {on && <Check aria-hidden className={'gb-option-check'} />}
                    </button>
                );
            })}
        </div>
    );
}

function ColorPicker(props: {
    label: string;
    hint: string;
    presets: [string, string | null][];
    fallback: string;
    value: string | null;
    onChange: (value: string | null) => void;
}) {
    const [text, setText] = useState(props.value ?? '');
    useEffect(() => setText(props.value ?? ''), [props.value]);

    return (
        <fieldset className={'gb-color-field'}>
            <legend>{props.label}</legend>
            <p className={'gb-hint'}>{props.hint}</p>
            <div className={'gb-swatches'}>
                {props.presets.map(([name, color]) => (
                    <button
                        key={name}
                        type={'button'}
                        className={'gb-swatch'}
                        style={{ background: color ?? props.fallback }}
                        aria-label={name}
                        aria-pressed={props.value === color}
                        title={name}
                        onClick={() => props.onChange(color)}
                    />
                ))}
            </div>
            <div className={'gb-color-custom'}>
                <input
                    type={'color'}
                    aria-label={`Custom ${props.label.toLowerCase()}`}
                    value={props.value ?? props.fallback}
                    onChange={(event) => props.onChange(event.currentTarget.value.toLowerCase())}
                />
                <input
                    className={'gb-input'}
                    aria-label={`${props.label} hex code`}
                    placeholder={'Theme default'}
                    spellCheck={false}
                    maxLength={7}
                    value={text}
                    onChange={(event) => {
                        const next = event.currentTarget.value.trim().toLowerCase();
                        setText(next);
                        if (next === '') props.onChange(null);
                        else if (isColor(next)) props.onChange(next);
                    }}
                />
            </div>
        </fieldset>
    );
}

function Section({ title, sub, children, wide }: { title: string; sub: string; children: ReactNode; wide?: boolean }) {
    return (
        <ContentBox title={title} style={wide ? { gridColumn: '1 / -1' } : undefined}>
            <p className={'gb-card-sub gb-section-sub'}>{sub}</p>
            {children}
        </ContentBox>
    );
}

const savedColors = (profile?: GobiaProfile): Colors => ({
    background: profile?.background_color ?? null,
    accent: profile?.accent_color ?? null,
});

export default function AppearanceScreen() {
    const queryClient = useQueryClient();
    const { setScheme } = useTheme();
    const { data } = useQuery({
        queryKey: profileQueryKey,
        queryFn: fetchProfile,
        staleTime: Infinity,
    });
    const store = (profile: GobiaProfile) => queryClient.setQueryData(profileQueryKey, profile);

    const scheme = useMutation({
        mutationFn: saveAppearance,
        onSuccess: (profile) => {
            store(profile);
            setScheme(profile.theme);
        },
        onError: () => toast.error('Could not save your theme.'),
    });
    const editor = useMutation({
        mutationFn: saveFileEditor,
        onSuccess: (profile) => {
            store(profile);
            publishFileEditor(profile.file_editor);
        },
        onError: () => toast.error('Could not save your file editor.'),
    });

    // Picked colours preview at once; Save keeps them, leaving the page without saving puts the saved ones back.
    const saved = savedColors(data);
    const [draft, setDraft] = useState<Colors | null>(null);
    const current = draft ?? saved;
    const dirty = draft !== null && (draft.background !== saved.background || draft.accent !== saved.accent);
    const savedRef = useRef(saved);
    savedRef.current = saved;
    useEffect(() => () => applyPalette(savedRef.current), []);
    const pick = (next: Colors) => {
        setDraft(next);
        applyPalette(next);
    };
    const colors = useMutation({
        mutationFn: saveColors,
        onSuccess: (profile) => {
            store(profile);
            setDraft(null);
            applyPalette(savedColors(profile));
            toast.success('Colours saved.');
        },
        onError: (error: Error) => toast.error(httpErrorToHuman(error)),
    });
    const isDefault = !current.background && !current.accent;

    return (
        <PageContentBlock title={'Appearance'}>
            <div className={'gb-page-head'}>
                <div style={{ minWidth: 0 }}>
                    <h1>Appearance</h1>
                    <p>Choose how the Panel looks. Saved to your account, so it follows you to every device.</p>
                </div>
            </div>
            <div className={'grid grid-cols-1 gap-6 xl:grid-cols-2'}>
                <Section title={'Theme'} sub={'Light, dark, or whatever your device is set to.'}>
                    <OptionGroup
                        label={'Theme'}
                        values={SCHEMES}
                        options={OPTIONS}
                        selected={data?.theme ?? 'system'}
                        disabled={scheme.isPending}
                        onPick={(value) => scheme.mutate(value)}
                    />
                </Section>
                <Section title={'File editor'} sub={'How server files open. Both use the same code editor.'}>
                    <OptionGroup
                        label={'File editor'}
                        values={FILE_EDITORS}
                        options={EDITORS}
                        selected={data?.file_editor ?? 'gobia'}
                        disabled={editor.isPending}
                        onPick={(value) => editor.mutate(value)}
                    />
                </Section>
                <Section
                    wide
                    title={'Colours'}
                    sub={
                        'Make the Panel yours. Text stays readable: colours that would be too faint are shifted just enough.'
                    }
                >
                    <div className={'gb-color-grid'}>
                        <ColorPicker
                            label={'Background'}
                            hint={'Used as picked in its own scheme; the other scheme gets a matching shade.'}
                            presets={BACKGROUNDS}
                            fallback={DEFAULT_SWATCH.background}
                            value={current.background}
                            onChange={(background) => pick({ ...current, background })}
                        />
                        <ColorPicker
                            label={'Main colour'}
                            hint={'Buttons, links, selections and focus rings.'}
                            presets={ACCENTS}
                            fallback={DEFAULT_SWATCH.accent}
                            value={current.accent}
                            onChange={(accent) => pick({ ...current, accent })}
                        />
                    </div>
                    <div className={'gb-color-actions'}>
                        <Button.Text
                            type={'button'}
                            disabled={isDefault || colors.isPending}
                            onClick={() => {
                                pick({ background: null, accent: null });
                                colors.mutate({
                                    background: null,
                                    accent: null,
                                });
                            }}
                        >
                            Reset to default
                        </Button.Text>
                        <Button
                            type={'button'}
                            disabled={!dirty}
                            isLoading={colors.isPending}
                            onClick={() => colors.mutate(current)}
                        >
                            Save colours
                        </Button>
                    </div>
                </Section>
            </div>
        </PageContentBlock>
    );
}
