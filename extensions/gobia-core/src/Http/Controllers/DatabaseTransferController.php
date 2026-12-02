<?php

declare(strict_types=1);

namespace GobiaCore\Http\Controllers;

use GobiaCore\Services\DatabaseTransfer;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Str;
use Knuckles\Scribe\Attributes\Endpoint;
use Knuckles\Scribe\Attributes\Group;
use Pterodactyl\Enum\Permissions;
use Pterodactyl\Facades\Activity;
use Pterodactyl\Models\Database;
use Pterodactyl\Models\Server;
use Symfony\Component\HttpFoundation\StreamedResponse;
use Symfony\Component\HttpKernel\Exception\AccessDeniedHttpException;

/**
 * Export and import of one server database. The route stack already checks the person can open the server and
 * that the database belongs to it (ResourceBelongsToServer); each action checks its own permissions.
 */
#[Group('Gobia databases')]
class DatabaseTransferController
{
    public function __construct(private readonly DatabaseTransfer $transfer) {}

    #[Endpoint('Export a database', 'A gzip-compressed SQL dump of this one database. Needs `database.view_password`.')]
    public function export(Request $request, Server $server, Database $database): StreamedResponse
    {
        $this->authorize($request, $server, [Permissions::DatabaseViewPassword]);
        @set_time_limit(0);
        $spool = $this->transfer->export($database);
        $size = fstat($spool)['size'];

        Activity::event('server:database.export')->subject($server, $database)->property('name', $database->database)->log();

        $name = (Str::slug($server->name) ?: $server->uuidShort).'-'.$database->database.'-'.gmdate('Ymd-His').'.sql.gz';

        return response()->streamDownload(function () use ($spool): void {
            while (! feof($spool)) {
                echo fread($spool, 65536);
                flush();
            }
            fclose($spool);
        }, $name, ['Content-Type' => 'application/gzip', 'Content-Length' => (string) $size]);
    }

    #[Endpoint('Import into a database', 'Runs a .sql or .sql.gz file against this database, replacing what it changes. Needs `database.update` and `database.view_password`, and `confirm`.')]
    public function import(Request $request, Server $server, Database $database): JsonResponse
    {
        $this->authorize($request, $server, [Permissions::DatabaseUpdate, Permissions::DatabaseViewPassword]);
        $request->validate([
            'file' => ['required', 'file', 'max:'.((int) config('gobia_core.database_import_max_mb') * 1024)],
            'confirm' => ['required', 'accepted'],
        ]);
        @set_time_limit(0);

        $bytes = $this->transfer->import($database, (string) $request->file('file')->getRealPath());

        Activity::event('server:database.import')->subject($server, $database)->property('name', $database->database)->log();

        return new JsonResponse(['imported' => true, 'bytes' => $bytes]);
    }

    /** @param list<Permissions> $permissions */
    private function authorize(Request $request, Server $server, array $permissions): void
    {
        foreach ($permissions as $permission) {
            throw_unless($request->user()->can($permission->value, $server), AccessDeniedHttpException::class, 'You do not have permission to do this on this server.');
        }
    }
}
