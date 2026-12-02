import {
    Button,
    ContentBox,
    Spinner,
    http,
    httpErrorToHuman,
    toast,
    useCurrentServerUuid,
    useServerPermission,
} from '@pterodactyl/sdk';
import { useQuery } from '@tanstack/react-query';
import { useRef, useState } from 'react';
import { confirmationText, errorTextMessage, fileNameFromDisposition, isDumpFileName, percent } from './transfer';

interface DatabaseList {
    data: Array<{ attributes: { id: string; name: string } }>;
}

interface Pending {
    id: string;
    name: string;
    file: File;
}

const base = (uuid: string, id: string) => `/api/client/servers/${uuid}/extensions/gobia-core/databases/${id}`;

async function download(uuid: string, id: string, name: string): Promise<void> {
    // Every status resolves, so an error body (a blob too) can be read and shown.
    const response = await http.get<Blob>(`${base(uuid, id)}/export`, {
        responseType: 'blob',
        validateStatus: () => true,
    });
    if (response.status !== 200) {
        throw new Error(errorTextMessage(await response.data.text(), 'The export failed.'));
    }

    const header = response.headers['content-disposition'];
    const url = URL.createObjectURL(response.data);
    const link = document.createElement('a');
    link.href = url;
    link.download = fileNameFromDisposition(header ? String(header) : null, `${name}.sql.gz`);
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 60_000);
}

/** Server, Databases: export each database as a .sql.gz dump and import one back. */
export default function DatabaseBackupCard() {
    const uuid = useCurrentServerUuid();
    const canExport = useServerPermission('database.view_password');
    const canImport = useServerPermission(['database.update', 'database.view_password']);
    const databases = useQuery({
        queryKey: ['gobia-core', 'databases', uuid],
        queryFn: async () => (await http.get<DatabaseList>(`/api/client/servers/${uuid}/databases`)).data.data,
        enabled: Boolean(uuid) && canExport,
    });
    const picker = useRef<HTMLInputElement>(null);
    const [target, setTarget] = useState<{ id: string; name: string } | null>(null);
    const [pending, setPending] = useState<Pending | null>(null);
    const [busy, setBusy] = useState<string | null>(null);
    const [progress, setProgress] = useState<number | null>(null);

    if (!uuid || !canExport) return null;

    const exportDatabase = async (id: string, name: string) => {
        setBusy(id);
        try {
            await download(uuid, id, name);
        } catch (error) {
            toast.error(error instanceof Error ? error.message : 'The export failed.');
        } finally {
            setBusy(null);
        }
    };

    const importDatabase = async ({ id, name, file }: Pending) => {
        setPending(null);
        setBusy(id);
        setProgress(0);
        const body = new FormData();
        body.append('file', file);
        body.append('confirm', '1');
        try {
            const { data } = await http.post<{ imported: boolean; bytes: number }>(`${base(uuid, id)}/import`, body, {
                onUploadProgress: (event) => setProgress(percent(event.loaded, event.total)),
            });
            toast.success(`Imported ${data.bytes.toLocaleString()} bytes of SQL into ${name}.`);
        } catch (error) {
            toast.error(httpErrorToHuman(error));
        } finally {
            setBusy(null);
            setProgress(null);
        }
    };

    return (
        <ContentBox title={'Backup and restore'} className={'gb:mt-6'}>
            <p className={'gb:mb-3 gb:text-sm gb:text-muted-foreground'}>
                Download a database as a compressed SQL dump, or import a .sql or .sql.gz dump into it.
            </p>
            <input
                ref={picker}
                type={'file'}
                accept={'.sql,.gz,.sql.gz'}
                className={'gb:hidden'}
                onChange={(event) => {
                    const file = event.target.files?.[0];
                    event.target.value = '';
                    if (!file || !target) return;
                    if (!isDumpFileName(file.name)) {
                        toast.error('Choose a .sql or .sql.gz file.');
                        return;
                    }
                    setPending({ ...target, file });
                }}
            />
            {databases.isPending ? (
                <Spinner centered />
            ) : databases.isError ? (
                <p className={'gb:text-sm gb:text-destructive'}>{httpErrorToHuman(databases.error)}</p>
            ) : databases.data.length === 0 ? (
                <p className={'gb:text-sm gb:text-muted-foreground'}>This server has no databases yet.</p>
            ) : (
                <ul className={'gb:flex gb:flex-col gb:divide-y gb:divide-border'}>
                    {databases.data.map(({ attributes: { id, name } }) => (
                        <li key={id} className={'gb:flex gb:flex-col gb:gap-2 gb:py-3'}>
                            <div className={'gb:flex gb:flex-wrap gb:items-center gb:justify-between gb:gap-3'}>
                                <span className={'gb:font-medium gb:break-all'}>{name}</span>
                                <div className={'gb:flex gb:gap-2'}>
                                    <Button
                                        type={'button'}
                                        disabled={busy !== null}
                                        isLoading={busy === id && progress === null}
                                        onClick={() => exportDatabase(id, name)}
                                    >
                                        Export
                                    </Button>
                                    {canImport && (
                                        <Button
                                            type={'button'}
                                            disabled={busy !== null}
                                            onClick={() => {
                                                setTarget({ id, name });
                                                picker.current?.click();
                                            }}
                                        >
                                            {busy === id && progress !== null ? `Importing ${progress}%` : 'Import'}
                                        </Button>
                                    )}
                                </div>
                            </div>
                            {pending?.id === id && (
                                <div
                                    role={'alert'}
                                    className={
                                        'gb:flex gb:flex-wrap gb:items-center gb:justify-between gb:gap-3 gb:rounded-md gb:border gb:border-destructive gb:px-3 gb:py-2 gb:text-sm'
                                    }
                                >
                                    <span>
                                        {confirmationText(name)}{' '}
                                        <span className={'gb:text-muted-foreground'}>({pending.file.name})</span>
                                    </span>
                                    <div className={'gb:flex gb:gap-2'}>
                                        <Button type={'button'} onClick={() => setPending(null)}>
                                            Cancel
                                        </Button>
                                        <Button type={'button'} onClick={() => importDatabase(pending)}>
                                            Replace data
                                        </Button>
                                    </div>
                                </div>
                            )}
                        </li>
                    ))}
                </ul>
            )}
        </ContentBox>
    );
}
