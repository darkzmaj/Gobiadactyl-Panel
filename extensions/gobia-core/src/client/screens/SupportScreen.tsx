import { Button, ContentBox, PageContentBlock, httpErrorToHuman, http, toast } from '@pterodactyl/sdk';
import { useMutation, useQuery } from '@tanstack/react-query';
import { BookOpen, ExternalLink, Globe, MessageCircle } from 'lucide-react';
import { useState } from 'react';
import { currentSupportSettings, SUPPORT_SETTINGS } from '../support';
import type { UpdateCheck } from '../updates/types';

const BASE = '/api/admin/extensions/gobia-core';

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
        { label: content.discordLabel, url: content.discordUrl, icon: MessageCircle },
        { label: content.siteLabel, url: content.siteUrl, icon: Globe },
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
