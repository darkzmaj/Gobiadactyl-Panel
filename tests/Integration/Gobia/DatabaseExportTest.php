<?php

declare(strict_types=1);

namespace Pterodactyl\Tests\Pest\Integration\Gobia\DatabaseExportTest;

use GobiaCore\Services\DatabaseTransfer;
use GobiaCore\Support\DatabaseProcess;
use GobiaCore\Updater\ProcessResult;
use Illuminate\Http\UploadedFile;
use Illuminate\Routing\Middleware\ThrottleRequests;
use Illuminate\Support\Facades\Crypt;
use Illuminate\Support\Facades\Route;
use Pterodactyl\Facades\Hashids;
use Pterodactyl\Models\ActivityLog;
use Pterodactyl\Models\Database;
use Pterodactyl\Models\DatabaseHost;
use Pterodactyl\Models\Server;
use Pterodactyl\Tests\Integration\Api\Client\ClientApiIntegrationTestCase;
use Pterodactyl\Tests\Integration\Gobia\InstallsGobiaExtensions;

uses(ClientApiIntegrationTestCase::class, InstallsGobiaExtensions::class);

const DUMP = "-- MariaDB dump 10.19\nCREATE TABLE `t` (`id` int);\nINSERT INTO `t` VALUES (1);\n-- Dump completed on 2026-11-14 12:00:00\n";

/** Stands in for mariadb-dump and mariadb: records each call and what the option file held while it ran. */
function fakeProcess(): DatabaseProcess
{
    // Built on demand: the extension's classes only autoload once it is installed.
    return new class extends DatabaseProcess
    {
        /** @var list<array{command: list<string>, options: string, file: string, stdin: string}> */
        public array $calls = [];

        public ?string $binary = null;

        public int $exitCode = 0;

        public string $stderr = '';

        public function find(mixed $configured, array $names): ?string
        {
            return $this->binary === null ? null : $this->binary.'-for-'.$names[0];
        }

        public function run(array $command, ?callable $stdout = null, ?iterable $stdin = null): ProcessResult
        {
            $file = mb_substr($command[1], mb_strlen('--defaults-extra-file='));
            $this->calls[] = ['command' => $command, 'options' => (string) file_get_contents($file), 'file' => $file, 'stdin' => $stdin === null ? '' : implode('', [...$stdin])];
            // Several small chunks, like a real pipe.
            if ($stdout !== null && $this->exitCode === 0) {
                foreach (mb_str_split(DUMP, 7) as $chunk) {
                    $stdout($chunk);
                }
            }

            return new ProcessResult($this->exitCode, '', $this->stderr);
        }
    };
}

beforeEach(function (): void {
    $this->installGobia(['gobia-core']);
    $this->process = fakeProcess();
    $this->process->binary = 'mariadb';
    $this->app->instance(DatabaseProcess::class, $this->process);

    [$this->owner, $this->server] = $this->generateTestAccount();
    $this->host = DatabaseHost::factory()->create(['node_id' => $this->server->node_id, 'username' => 'hostadmin', 'password' => Crypt::encrypt('host-secret-pw')]);
    $this->database = Database::factory()->create(['server_id' => $this->server->id, 'database_host_id' => $this->host->id, 'database' => 's1_world', 'username' => 'u1_abc', 'password' => Crypt::encrypt('db-secret-pw')]);
});
afterEach(fn () => $this->uninstallGobia());

function base(Server $server): string
{
    return '/api/client/servers/'.$server->uuid.'/extensions/gobia-core/databases/';
}

function sqlFile(string $content, string $name = 'dump.sql'): UploadedFile
{
    return UploadedFile::fake()->createWithContent($name, $content);
}

test('the export streams a gzip dump of only this database, with the password only in a deleted option file', function (): void {
    $response = $this->actingAs($this->owner)->get(base($this->server).$this->database->id.'/export')->assertOk();

    expect($response->headers->get('Content-Type'))->toBe('application/gzip');
    expect($response->headers->get('Content-Disposition'))->toMatch('/^attachment; filename=.+-s1_world-\d{8}-\d{6}\.sql\.gz$/');
    expect(gzdecode($response->streamedContent()))->toBe(DUMP);

    [$call] = $this->process->calls;
    expect($call['command'])->toBe([
        'mariadb-for-mariadb-dump',
        '--defaults-extra-file='.$call['file'],
        '--single-transaction',
        '--quick',
        '--routines',
        '--triggers',
        '--no-tablespaces',
        '--skip-lock-tables',
        '--default-character-set=utf8mb4',
        's1_world',
    ]);
    expect(implode(' ', $call['command']))->not->toContain('host-secret-pw')->not->toContain('db-secret-pw');
    expect($call['options'])->toContain('user="hostadmin"')->toContain('password="host-secret-pw"')->toContain('host="'.$this->host->host.'"');
    expect(file_exists($call['file']))->toBeFalse();

    $log = ActivityLog::query()->where('event', 'server:database.export')->firstOrFail();
    expect($log->properties->get('name'))->toBe('s1_world');
});

test('the database id the client API hands out (a hashid) works like on core routes', function (): void {
    $this->actingAs($this->owner)->get(base($this->server).Hashids::encode($this->database->id).'/export')->assertOk();
});

test('a failed dump is an error, never a broken download, and leaks no credentials', function (): void {
    $this->process->exitCode = 2;
    $this->process->stderr = "mariadb-dump: Got error: 1045: Access denied for user 'hostadmin'@'10.0.0.1' (using password: host-secret-pw)";

    $body = $this->actingAs($this->owner)->getJson(base($this->server).$this->database->id.'/export')->assertUnprocessable()->getContent();
    expect($body)->toContain('The database export failed')->not->toContain('host-secret-pw')->not->toContain('hostadmin');
    expect(file_exists($this->process->calls[0]['file']))->toBeFalse();
});

test('a missing dump tool is reported plainly', function (): void {
    $this->process->binary = null;

    $this->actingAs($this->owner)->getJson(base($this->server).$this->database->id.'/export')
        ->assertStatus(503)
        ->assertSee('The database dump tool (mariadb-dump or mysqldump) is not installed on the panel');
});

test('subusers need view_password to export and update too to import, and other servers\' databases do not exist here', function (): void {
    [$reader, $shared] = $this->generateTestAccount(['database.read']);
    $database = Database::factory()->create(['server_id' => $shared->id, 'database_host_id' => $this->host->id]);
    $this->actingAs($reader)->get(base($shared).$database->id.'/export')->assertForbidden();

    [$viewer, $viewed] = $this->generateTestAccount(['database.read', 'database.view_password']);
    $database = Database::factory()->create(['server_id' => $viewed->id, 'database_host_id' => $this->host->id]);
    $this->actingAs($viewer)->get(base($viewed).$database->id.'/export')->assertOk();
    $this->actingAs($viewer)->post(base($viewed).$database->id.'/import', ['file' => sqlFile(DUMP), 'confirm' => true])->assertForbidden();

    // The owner of this server asks for a database of someone else's server through their own server.
    $this->actingAs($this->owner)->get(base($this->server).$database->id.'/export')->assertNotFound();
    $this->actingAs($this->owner)->post(base($this->server).$database->id.'/import', ['file' => sqlFile(DUMP), 'confirm' => true])->assertNotFound();
    expect($this->process->calls)->toHaveCount(1);
});

test('both routes are rate limited', function (): void {
    $middleware = fn (string $name): array => Route::getRoutes()->getByName('extensions.gobia-core.server.databases.'.$name)->gatherMiddleware();

    expect($middleware('export'))->toContain('throttle:6,1');
    expect($middleware('import'))->toContain('throttle:3,1');
});

test('an import runs the sandboxed client as the database user and feeds it plain or gzipped SQL', function (): void {
    $url = base($this->server).$this->database->id.'/import';
    $this->actingAs($this->owner);

    $this->postJson($url, ['file' => sqlFile(DUMP), 'confirm' => true])->assertOk()->assertExactJson(['imported' => true, 'bytes' => mb_strlen(DUMP, '8bit')]);
    // Named .sql but gzipped: the content decides.
    $this->postJson($url, ['file' => sqlFile(gzencode(DUMP), 'renamed.sql'), 'confirm' => true])->assertOk()->assertJsonPath('bytes', mb_strlen(DUMP, '8bit'));

    foreach ($this->process->calls as $call) {
        expect($call['command'])->toBe(['mariadb-for-mariadb', '--defaults-extra-file='.$call['file'], '--sandbox', '--local-infile=0', 's1_world']);
        expect($call['stdin'])->toBe(DUMP);
        expect($call['options'])->toContain('user="u1_abc"')->toContain('password="db-secret-pw"')->not->toContain('host-secret-pw');
        expect(file_exists($call['file']))->toBeFalse();
    }
    expect(ActivityLog::query()->where('event', 'server:database.import')->count())->toBe(2);
});

test('an import needs confirmation, a SQL file and a size under the limit', function (): void {
    $url = base($this->server).$this->database->id.'/import';
    // More attempts than the 3 a minute the route allows (that limit is checked above).
    $this->withoutMiddleware(ThrottleRequests::class)->actingAs($this->owner);

    $this->postJson($url, ['file' => sqlFile(DUMP)])->assertUnprocessable()->assertJsonPath('errors.0.meta.source_field', 'confirm');
    $this->postJson($url, ['file' => sqlFile(DUMP), 'confirm' => false])->assertUnprocessable();
    $this->postJson($url, ['confirm' => true])->assertUnprocessable();

    // Binary files dressed up as SQL, plain or gzipped, are refused before the client runs.
    $png = base64_decode('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==', true);
    $this->postJson($url, ['file' => sqlFile($png, 'dump.sql'), 'confirm' => true])->assertUnprocessable()->assertSee('not a SQL dump');
    $this->postJson($url, ['file' => sqlFile(gzencode($png), 'dump.sql.gz'), 'confirm' => true])->assertUnprocessable();
    $this->postJson($url, ['file' => sqlFile('', 'dump.sql'), 'confirm' => true])->assertUnprocessable();

    config(['gobia_core.database_import_max_mb' => 1]);
    $this->postJson($url, ['file' => UploadedFile::fake()->create('big.sql', 1025), 'confirm' => true])->assertUnprocessable()->assertJsonPath('errors.0.meta.source_field', 'file');

    expect($this->process->calls)->toBe([]);
});

test('a failing import returns the client error without credentials', function (): void {
    $this->process->exitCode = 1;
    $this->process->stderr = "ERROR 1045 (28000): Access denied for user 'u1_abc'@'".$this->host->host."' (using password: db-secret-pw)";

    $body = $this->actingAs($this->owner)->postJson(base($this->server).$this->database->id.'/import', ['file' => sqlFile(DUMP), 'confirm' => true])
        ->assertUnprocessable()->getContent();
    expect($body)->toContain('The database import failed')->toContain('ERROR 1045')
        ->not->toContain('db-secret-pw')->not->toContain('u1_abc')->not->toContain($this->host->host);
});

test('DEFINER clauses of views, triggers and routines are dropped on import, data is left alone', function (): void {
    $sql = implode("\n", [
        '/*!50003 CREATE*/ /*!50017 DEFINER=`root`@`localhost`*/ /*!50003 TRIGGER tr BEFORE INSERT ON t FOR EACH ROW SET NEW.v = 1 */;;',
        'CREATE DEFINER=`u9_x`@`%` PROCEDURE `p`()',
        '/*!50013 DEFINER=`root`@`localhost` SQL SECURITY DEFINER */',
        '/*!50106 CREATE*/ /*!50117 DEFINER=`root`@`%`*/ /*!50106 EVENT `e` ON SCHEDULE EVERY 1 DAY DO SELECT 1 */ ;;',
        "INSERT INTO `t` VALUES (1,'DEFINER=`root`@`localhost`');",
        '',
    ]);
    $input = fopen('php://memory', 'w+b');
    fwrite($input, $sql);
    rewind($input);

    expect(implode('', [...DatabaseTransfer::withoutDefiners($input)]))->toBe(implode("\n", [
        '/*!50003 CREATE*/ /*!50003 TRIGGER tr BEFORE INSERT ON t FOR EACH ROW SET NEW.v = 1 */;;',
        'CREATE PROCEDURE `p`()',
        '/*!50013 SQL SECURITY DEFINER */',
        '/*!50106 CREATE*/ /*!50106 EVENT `e` ON SCHEDULE EVERY 1 DAY DO SELECT 1 */ ;;',
        "INSERT INTO `t` VALUES (1,'DEFINER=`root`@`localhost`');",
        '',
    ]));
});
