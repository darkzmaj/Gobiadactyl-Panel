import { http } from '@pterodactyl/sdk';
import type { FileEditor, Scheme } from './appearance';
import type { Colors } from './palette';

const BASE = '/api/client/extensions/gobia-core';

export interface GobiaProfile {
    theme: Scheme;
    file_editor: FileEditor;
    background_color: string | null;
    accent_color: string | null;
    avatar_url: string | null;
    username: string;
}

export const profileQueryKey = ['gobia-core', 'profile'] as const;

export async function fetchProfile(): Promise<GobiaProfile> {
    return (await http.get<GobiaProfile>(`${BASE}/profile`)).data;
}

export async function saveAppearance(theme: Scheme): Promise<GobiaProfile> {
    return (await http.put<GobiaProfile>(`${BASE}/profile/appearance`, { theme })).data;
}

export async function saveFileEditor(fileEditor: FileEditor): Promise<GobiaProfile> {
    return (await http.put<GobiaProfile>(`${BASE}/profile/appearance`, { file_editor: fileEditor })).data;
}

export async function saveColors(colors: Colors): Promise<GobiaProfile> {
    const body = { background_color: colors.background, accent_color: colors.accent };

    return (await http.put<GobiaProfile>(`${BASE}/profile/colors`, body)).data;
}

export async function uploadAvatar(png: Blob): Promise<GobiaProfile> {
    const body = new FormData();
    body.append('avatar', png, 'avatar.png');
    return (await http.post<GobiaProfile>(`${BASE}/profile/avatar`, body)).data;
}

export async function removeAvatar(): Promise<GobiaProfile> {
    return (await http.delete<GobiaProfile>(`${BASE}/profile/avatar`)).data;
}

export async function changeUsername(username: string, password: string): Promise<GobiaProfile> {
    return (await http.put<GobiaProfile>(`${BASE}/profile/username`, { username, password })).data;
}
