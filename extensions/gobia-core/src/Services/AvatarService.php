<?php

declare(strict_types=1);

namespace GobiaCore\Services;

use GobiaCore\Support\PngImageProcessor;
use Illuminate\Http\UploadedFile;
use Pterodactyl\Contracts\Users\ReplacesUserAvatars;
use Pterodactyl\Models\User;

/**
 * Avatars have one source of truth: the panel's own user avatar (`users.avatar`, the field Admin, Users and the account
 * API change). Gobia only normalises its uploads to a 256 px square PNG first. Every replacement stores a new randomly
 * named file, so its URL changes and no browser or proxy can keep showing the old picture.
 */
class AvatarService
{
    public const int SIZE = 256;

    public function __construct(private readonly PngImageProcessor $processor, private readonly ReplacesUserAvatars $avatars) {}

    public static function url(User $user): ?string
    {
        return $user->avatar_url;
    }

    public function store(User $user, UploadedFile $upload): User
    {
        $bytes = $this->processor->normalize($upload->getRealPath(), self::SIZE, self::SIZE, true);

        $temporary = tempnam(sys_get_temp_dir(), 'gbav');
        file_put_contents($temporary, $bytes);
        try {
            return $this->avatars->replace($user, new UploadedFile($temporary, 'avatar.png', 'image/png', null, true));
        } finally {
            @unlink($temporary);
        }
    }

    public function remove(User $user): User
    {
        return $this->avatars->replace($user, null);
    }
}
