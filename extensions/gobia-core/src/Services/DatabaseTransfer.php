<?php

declare(strict_types=1);

namespace GobiaCore\Services;

use Closure;
use GobiaCore\Support\DatabaseProcess;
use GobiaCore\Updater\ProcessResult;
use GobiaCore\Updater\Redactor;
use Illuminate\Support\Facades\Crypt;
use Pterodactyl\Models\Database;
use Symfony\Component\HttpKernel\Exception\ServiceUnavailableHttpException;
use Symfony\Component\HttpKernel\Exception\UnprocessableEntityHttpException;

/**
 * Exports one server database as a gzip-compressed SQL dump and imports a dump back into it. Passwords only ever
 * reach the programs through a temporary 0600 option file that is deleted right after, never the command line.
 */
final class DatabaseTransfer
{
    /** Decompressed bytes inspected before an import to refuse files that are not SQL text. */
    private const int SNIFF_BYTES = 65536;

    public function __construct(private readonly DatabaseProcess $process) {}

    /**
     * The SQL in chunks of at most one line, with DEFINER clauses removed from CREATE lines: views, triggers and
     * routines then belong to the database user running the import, which may not create objects for another user.
     *
     * @param  resource  $input
     * @return iterable<string>
     */
    public static function withoutDefiners($input): iterable
    {
        $lineStart = true;
        while (($chunk = fgets($input, DatabaseProcess::CHUNK)) !== false) {
            // Only whole statements are touched (they start a line); data in INSERT lines never is.
            if ($lineStart && preg_match('#^(/\*M?!\d+ ?)?(CREATE|DEFINER)#', $chunk) === 1) {
                $definer = 'DEFINER\s*=\s*(`[^`]*`|\'[^\']*\'|[^\s@]+)@(`[^`]*`|\'[^\']*\'|[^\s*/]+)';
                // A versioned comment holding only the clause goes entirely, otherwise just the clause.
                $chunk = (string) preg_replace(['#/\*M?!\d+ '.$definer.'\s*\*/ ?#', '#'.$definer.'\s*#'], '', $chunk);
            }
            $lineStart = str_ends_with($chunk, "\n");

            yield $chunk;
        }
    }

    /**
     * Dumps the database with the host's credentials (the arguments are fixed, so only this database is read)
     * into a gzip spool that spills to disk. A failed dump is reported instead of handing out a broken file.
     *
     * @return resource the gzip data, rewound
     */
    public function export(Database $database)
    {
        $binary = $this->binary('mysqldump', ['mariadb-dump', 'mysqldump'], 'The database dump tool (mariadb-dump or mysqldump) is not installed on the panel.');
        $host = $database->host;
        $password = Crypt::decrypt($host->password);

        $spool = fopen('php://temp/maxmemory:'.(8 * 1024 * 1024), 'w+b');
        $deflate = deflate_init(ZLIB_ENCODING_GZIP, ['level' => 6]);
        $result = $this->withCredentials($host->host, $host->port, $host->username, $password, fn (string $file): ProcessResult => $this->process->run([
            $binary,
            '--defaults-extra-file='.$file,
            '--single-transaction',
            '--quick',
            '--routines',
            '--triggers',
            '--no-tablespaces',
            '--skip-lock-tables',
            '--default-character-set=utf8mb4',
            $database->database,
        ], function (string $chunk) use ($spool, $deflate): void {
            fwrite($spool, deflate_add($deflate, $chunk, ZLIB_NO_FLUSH));
        }));

        if (! $result->successful()) {
            fclose($spool);

            throw new UnprocessableEntityHttpException('The database export failed: '.$this->sanitize($result->error, [$password, $host->username, $host->host]));
        }

        fwrite($spool, deflate_add($deflate, '', ZLIB_FINISH));
        rewind($spool);

        return $spool;
    }

    /**
     * Feeds a .sql or .sql.gz file into the database. It runs as the database's own user, so the SQL cannot reach
     * other databases on the host, in sandbox mode with LOCAL INFILE off, so it cannot run commands or read files
     * on the panel.
     *
     * @return int the SQL bytes imported
     */
    public function import(Database $database, string $path): int
    {
        // compress.zlib detects gzip by its magic bytes and reads anything else unchanged.
        $sniff = fopen('compress.zlib://'.$path, 'rb');
        $head = $sniff === false ? false : fread($sniff, self::SNIFF_BYTES);
        if ($sniff !== false) {
            fclose($sniff);
        }
        // SQL dumps are text: mysqldump escapes NUL bytes, so a raw one means an image, archive or other binary file.
        if ($head === false || str_contains($head, "\0") || mb_trim($head) === '') {
            throw new UnprocessableEntityHttpException('The file is not a SQL dump (.sql or .sql.gz).');
        }

        $binary = $this->binary('mysql', ['mariadb', 'mysql'], 'The database client (mariadb or mysql) is not installed on the panel.');
        $host = $database->host;
        $password = Crypt::decrypt($database->password);

        $input = fopen('compress.zlib://'.$path, 'rb');
        try {
            $result = $this->withCredentials($host->host, $host->port, $database->username, $password, fn (string $file): ProcessResult => $this->process->run([
                $binary,
                '--defaults-extra-file='.$file,
                '--sandbox',
                '--local-infile=0',
                $database->database,
            ], null, self::withoutDefiners($input)));
            $bytes = (int) ftell($input);
        } finally {
            fclose($input);
        }

        if (! $result->successful()) {
            throw new UnprocessableEntityHttpException('The database import failed: '.$this->sanitize($result->error, [$password, $database->username, $host->host]));
        }

        return $bytes;
    }

    /** @param list<string> $names */
    private function binary(string $config, array $names, string $missing): string
    {
        return $this->process->find(config('gobia_updater.'.$config), $names) ?? throw new ServiceUnavailableHttpException(null, $missing);
    }

    /**
     * @template T
     *
     * @param  Closure(string): T  $callback  receives the option file path
     * @return T
     */
    private function withCredentials(string $host, int $port, string $user, string $password, Closure $callback): mixed
    {
        $file = tempnam(sys_get_temp_dir(), 'gobia-db-');
        try {
            @chmod($file, 0600);
            $quote = fn (string $value): string => '"'.str_replace(['\\', '"', "\n", "\r"], ['\\\\', '\\"', '\\n', '\\r'], $value).'"';
            file_put_contents($file, "[client]\nhost={$quote($host)}\nport={$port}\nuser={$quote($user)}\npassword={$quote($password)}\n");

            return $callback($file);
        } finally {
            @unlink($file);
        }
    }

    /** @param list<string> $secrets */
    private function sanitize(string $error, array $secrets): string
    {
        $error = str_replace(array_filter($secrets, fn (string $secret): bool => $secret !== ''), '[redacted]', $error);
        $error = mb_trim(Redactor::scrub($error));

        return $error === '' ? 'the database program gave no reason.' : mb_strimwidth($error, 0, 500, '...');
    }
}
