<?php

declare(strict_types=1);

namespace GobiaCore\Support;

use GobiaCore\Updater\ProcessResult;
use RuntimeException;
use Symfony\Component\Process\ExecutableFinder;

/**
 * Runs the MariaDB/MySQL command line tools for database export and import. The command is always an argument
 * array (proc_open without a shell). Output and input move in chunks, so a dump of any size uses bounded memory.
 * Tests swap this class in the container to check the exact command without a database.
 */
class DatabaseProcess
{
    public const int CHUNK = 65536;

    /**
     * An explicitly configured program, or the first of $names found on PATH.
     *
     * @param  list<string>  $names
     */
    public function find(mixed $configured, array $names): ?string
    {
        if (is_string($configured) && $configured !== '') {
            return is_file($configured) ? $configured : null;
        }

        $finder = new ExecutableFinder;
        foreach ($names as $name) {
            if (($found = $finder->find($name)) !== null) {
                return $found;
            }
        }

        return null;
    }

    /**
     * @param  list<string>  $command
     * @param  (callable(string): void)|null  $stdout  receives standard output chunk by chunk
     * @param  iterable<string>|null  $stdin  chunks fed to the program
     */
    public function run(array $command, ?callable $stdout = null, ?iterable $stdin = null): ProcessResult
    {
        // stderr (and stdout when nobody reads it) go to temporary files, so a chatty program never blocks on a full pipe.
        $error = tmpfile();
        $output = $stdout === null ? tmpfile() : ['pipe', 'w'];
        $process = proc_open($command, [0 => $stdin === null ? ['file', PHP_OS_FAMILY === 'Windows' ? 'NUL' : '/dev/null', 'r'] : ['pipe', 'r'], 1 => $output, 2 => $error], $pipes);
        if (! is_resource($process)) {
            throw new RuntimeException('The database program could not be started.');
        }

        if ($stdin !== null) {
            foreach ($stdin as $chunk) {
                // The program stopped reading (it failed): its exit code and error output say why.
                if (@fwrite($pipes[0], $chunk) === false) {
                    break;
                }
            }
            fclose($pipes[0]);
        }

        if ($stdout !== null) {
            while (! feof($pipes[1]) && ($chunk = fread($pipes[1], self::CHUNK)) !== false) {
                if ($chunk !== '') {
                    $stdout($chunk);
                }
            }
            fclose($pipes[1]);
        }

        $exitCode = proc_close($process);
        if (is_resource($output)) {
            fclose($output);
        }
        rewind($error);
        $message = (string) stream_get_contents($error, 65536);
        fclose($error);

        return new ProcessResult($exitCode, '', $message);
    }
}
