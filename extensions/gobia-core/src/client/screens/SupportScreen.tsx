import { Button, ContentBox, PageContentBlock, httpErrorToHuman, http, toast } from '@pterodactyl/sdk';
import { useMutation, useQuery } from '@tanstack/react-query';
import { BookOpen, ExternalLink } from 'lucide-react';
import { useState, type SVGProps } from 'react';
import { currentSupportSettings, SUPPORT_SETTINGS } from '../support';
import type { UpdateCheck } from '../updates/types';

const BASE = '/api/admin/extensions/gobia-core';

/** The Discord mark (Lucide has no brand icons). */
function DiscordIcon({ size = 16, ...props }: SVGProps<SVGSVGElement> & { size?: number }) {
    return (
        <svg viewBox={'0 0 24 24'} width={size} height={size} fill={'currentColor'} {...props}>
            <path
                d={
                    'M20.317 4.37a19.79 19.79 0 0 0-4.885-1.515.074.074 0 0 0-.079.037c-.21.375-.444.864-.608 1.25a18.27 18.27 0 0 0-5.487 0 12.64 12.64 0 0 0-.617-1.25.077.077 0 0 0-.079-.037A19.74 19.74 0 0 0 3.677 4.37a.07.07 0 0 0-.032.027C.533 9.046-.32 13.58.099 18.057a.082.082 0 0 0 .031.057 19.9 19.9 0 0 0 5.993 3.03.078.078 0 0 0 .084-.028c.462-.63.874-1.295 1.226-1.994a.076.076 0 0 0-.041-.106 13.1 13.1 0 0 1-1.872-.892.077.077 0 0 1-.008-.128c.126-.094.252-.192.372-.291a.074.074 0 0 1 .077-.01c3.928 1.793 8.18 1.793 12.062 0a.074.074 0 0 1 .078.009c.12.099.246.198.373.292a.077.077 0 0 1-.006.127 12.3 12.3 0 0 1-1.873.892.077.077 0 0 0-.041.107c.36.698.772 1.362 1.225 1.993a.076.076 0 0 0 .084.029 19.84 19.84 0 0 0 6.002-3.03.077.077 0 0 0 .032-.054c.5-5.177-.838-9.674-3.549-13.66a.061.061 0 0 0-.031-.03zM8.02 15.33c-1.183 0-2.157-1.085-2.157-2.419 0-1.333.956-2.418 2.157-2.418 1.21 0 2.176 1.095 2.157 2.418 0 1.334-.956 2.419-2.157 2.419zm7.975 0c-1.183 0-2.157-1.085-2.157-2.419 0-1.333.955-2.418 2.157-2.418 1.21 0 2.176 1.095 2.157 2.418 0 1.334-.946 2.419-2.157 2.419z'
                }
            />
        </svg>
    );
}

/** Admin, System, Support: what this panel is, who made it, the running version, and where to get help. */
export default function SupportScreen() {
    const { show, content } = currentSupportSettings();
    const hidden = !show;
    const [confirming, setConfirming] = useState(false);
    const version = useQuery({
        queryKey: ['gobia-core', 'support', 'version'],
        queryFn: async () => (await http.get<UpdateCheck>(`${BASE}/updates/check`)).data,
        staleTime: 60_000,
    });
    const reset = useMutation({
        mutationFn: () =>
            http.patch(`${BASE}/settings`, {
                settings: Object.fromEntries(SUPPORT_SETTINGS.map((key) => [key, null])),
            }),
        onSuccess: () => {
            toast.success('The Support page is back to its defaults.');
            // The texts arrive with the page, so a reload shows them.
            window.location.reload();
        },
        onError: (error: Error) => toast.error(httpErrorToHuman(error)),
    });

    const buttons = [
        { label: content.discordLabel, url: content.discordUrl, icon: DiscordIcon },
        { label: content.docsLabel, url: content.docsUrl, icon: BookOpen },
    ];

    return (
        <PageContentBlock title={'Support'}>
            <div className={'gb-page-head'}>
                <div style={{ minWidth: 0 }}>
                    <h1>Support</h1>
                    <p>About this panel, who makes it, and where to get help.</p>
                </div>
            </div>
            {hidden && (
                <p className={'gb-hint'} role={'status'} style={{ marginBottom: 16 }}>
                    This page is hidden from the menu. Show it again in Settings, Extensions, Gobia Core, Support.
                </p>
            )}
            <div className={'gb:grid gb:gap-6 gb:lg:grid-cols-2'}>
                <ContentBox title={content.title}>
                    <p style={{ whiteSpace: 'pre-line' }}>{content.description}</p>
                    <p className={'gb-secondary'} style={{ marginTop: 12, whiteSpace: 'pre-line' }}>
                        {content.credits}
                    </p>
                    <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, marginTop: 16 }}>
                        {buttons.map(({ label, url, icon: Icon }) => (
                            <a
                                key={label}
                                href={url}
                                target={'_blank'}
                                rel={'noopener noreferrer'}
                                className={'gb-btn gb-btn-primary'}
                            >
                                <Icon size={16} aria-hidden />
                                {label}
                                <ExternalLink size={14} aria-hidden />
                            </a>
                        ))}
                    </div>
                </ContentBox>
                <ContentBox title={'This installation'}>
                    {version.isPending ? (
                        <div className={'gb-skeleton'} style={{ height: 48 }} />
                    ) : (
                        <dl className={'gb:grid gb:grid-cols-[auto_1fr] gb:gap-x-4 gb:gap-y-2 gb:text-sm'}>
                            <dt className={'gb-secondary'}>Gobiadactyl</dt>
                            <dd>{version.data?.current.gobia ?? 'Unknown'}</dd>
                            <dt className={'gb-secondary'}>Based on</dt>
                            <dd>Pterodactyl {version.data?.current.pterodactyl_base ?? '2.0'}</dd>
                        </dl>
                    )}
                    <div style={{ marginTop: 16 }}>
                        {confirming ? (
                            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, alignItems: 'center' }}>
                                <span className={'gb:text-sm'}>Restore the shipped texts and links?</span>
                                <Button.Danger
                                    type={'button'}
                                    isLoading={reset.isPending}
                                    onClick={() => reset.mutate()}
                                >
                                    Reset
                                </Button.Danger>
                                <Button.Text type={'button'} onClick={() => setConfirming(false)}>
                                    Cancel
                                </Button.Text>
                            </div>
                        ) : (
                            <Button.Text type={'button'} onClick={() => setConfirming(true)}>
                                Reset to default
                            </Button.Text>
                        )}
                    </div>
                </ContentBox>
            </div>
        </PageContentBlock>
    );
}
