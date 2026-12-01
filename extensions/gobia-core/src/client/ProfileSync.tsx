import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect } from 'react';
import { useCurrentUser } from '@pterodactyl/sdk';
import { useTheme } from '@pterodactyl/sdk/theme';
import { parseScheme, publishFileEditor, SCHEME_REQUEST_EVENT } from './appearance';
import { applyAvatar } from './branding';
import { applyPalette } from './palette';
import { fetchProfile, profileQueryKey, saveAppearance } from './api';

/**
 * Headless: applies the signed in user's saved scheme, colours, file editor and avatar, and saves a scheme chosen from the Gobia theme's
 * profile menu. Rendered in the authenticated navigation.
 */
export default function ProfileSync() {
    const { data } = useQuery({ queryKey: profileQueryKey, queryFn: fetchProfile, staleTime: Infinity });
    const queryClient = useQueryClient();
    const { setScheme } = useTheme();
    const theme = data?.theme;
    const fileEditor = data?.file_editor;
    const background = data?.background_color;
    const accent = data?.accent_color;
    // One picture per user: the panel's own avatar, which Admin, Users and the account page change as well.
    const avatar = useCurrentUser().avatar ?? null;
    const save = useMutation({
        mutationFn: saveAppearance,
        onSuccess: (profile) => queryClient.setQueryData(profileQueryKey, profile),
    });
    const { mutate } = save;

    useEffect(() => {
        if (theme) {
            setScheme(theme);
        }
    }, [theme, setScheme]);

    // The file editor the person chose, for gobia-files.
    useEffect(() => {
        if (fileEditor) {
            publishFileEditor(fileEditor);
        }
    }, [fileEditor]);

    // The person's own colours (Account, Appearance), or the theme's once the profile says there are none.
    useEffect(() => {
        if (background !== undefined && accent !== undefined) {
            applyPalette({ background, accent });
        }
    }, [background, accent]);

    useEffect(() => {
        const onRequest = (event: Event) => mutate(parseScheme(String((event as CustomEvent<unknown>).detail)));

        window.addEventListener(SCHEME_REQUEST_EVENT, onRequest);

        return () => window.removeEventListener(SCHEME_REQUEST_EVENT, onRequest);
    }, [mutate]);

    useEffect(() => {
        applyAvatar(avatar);
    }, [avatar]);

    return null;
}
