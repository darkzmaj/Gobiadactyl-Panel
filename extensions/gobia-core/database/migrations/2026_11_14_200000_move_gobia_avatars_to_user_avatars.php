<?php

declare(strict_types=1);

use Illuminate\Database\Migrations\Migration;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Log;
use Pterodactyl\Contracts\Users\ReplacesUserAvatars;
use Pterodactyl\Models\User;
use Pterodactyl\Services\Extensions\ExtensionSettingFiles;

/**
 * Avatars now live in one place: the panel's user avatar. Pictures uploaded through Gobia's profile page before that
 * are copied there, unless the user already has a panel avatar (that one was set later, from Admin, Users or the
 * account API, and wins). The Gobia copy is deleted only after the panel avatar is saved. Safe to run again.
 */
return new class extends Migration
{
    public function up(): void
    {
        $files = app(ExtensionSettingFiles::class);
        $avatars = app(ReplacesUserAvatars::class);

        DB::table('gobia_user_profiles')->whereNotNull('avatar_file')->orderBy('user_id')->get(['user_id', 'avatar_file'])->each(function (object $row) use ($files, $avatars): void {
            $user = User::query()->find($row->user_id);
            $name = (string) $row->avatar_file;
            if ($user !== null && $user->avatar === null) {
                $file = $files->read('gobia-core', $name);
                if ($file === null) {
                    Log::warning('A Gobia avatar file is missing and was not moved.', ['user' => $row->user_id]);
                } else {
                    $temporary = (string) tempnam(sys_get_temp_dir(), 'gbav');
                    file_put_contents($temporary, $file['contents']);
                    try {
                        $avatars->replace($user, new UploadedFile($temporary, 'avatar.png', $file['mime'], null, true));
                    } catch (Throwable $exception) {
                        // Keep the Gobia copy so nothing is lost; the next run tries again.
                        Log::warning('A Gobia avatar could not be moved.', ['user' => $row->user_id, 'exception' => $exception]);

                        return;
                    } finally {
                        @unlink($temporary);
                    }
                }
            }
            DB::table('gobia_user_profiles')->where('user_id', $row->user_id)->update(['avatar_file' => null]);
            rescue(fn () => $files->delete('gobia-core', $name), report: false);
        });
    }

    public function down(): void
    {
        // Nothing to undo: the pictures stay with the users.
    }
};
