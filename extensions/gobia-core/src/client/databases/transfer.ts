/** The file name from a Content-Disposition header, or the fallback when it has none. */
export function fileNameFromDisposition(header: string | null | undefined, fallback: string): string {
    const match = /filename\*?=(?:UTF-8'')?"?([^";]+)"?/i.exec(header ?? '');

    return match ? decodeURIComponent(match[1].trim()) : fallback;
}

/** What the import accepts. The server checks the content; this only keeps the picker honest. */
export function isDumpFileName(name: string): boolean {
    return /\.sql(\.gz)?$/i.test(name);
}

export function confirmationText(database: string): string {
    return `This replaces data in ${database}. Continue?`;
}

interface ApiErrorBody {
    errors?: Array<{ detail?: string }>;
    message?: string;
}

/** The message of an API error whose body arrived as text (a download asks for a blob, errors included). */
export function errorTextMessage(text: string, fallback: string): string {
    try {
        const body: ApiErrorBody = JSON.parse(text);

        return body.errors?.[0]?.detail || body.message || fallback;
    } catch {
        return fallback;
    }
}

export function percent(loaded: number, total: number | undefined): number | null {
    return total ? Math.min(100, Math.round((loaded / total) * 100)) : null;
}
