<?php

declare(strict_types=1);

namespace Pterodactyl\Actions\Users;

use Exception;
use Illuminate\Contracts\Encryption\DecryptException;
use Illuminate\Support\Facades\Crypt;
use Pterodactyl\Contracts\Users\SetsUpTwoFactor;
use Pterodactyl\Models\User;
use RuntimeException;

final readonly class SetupTwoFactor implements SetsUpTwoFactor
{
    public const string VALID_BASE32_CHARACTERS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';

    public function setup(User $user): array
    {
        // Every disable path clears the secret, so a stored one on an account without two-factor is the pending
        // setup secret: keep it, or a second request (a reopened dialog, a refetch) would invalidate the code
        // already scanned.
        $secret = $this->pendingSecret($user) ?? $this->newSecret($user);

        $issuer = rawurlencode(config()->string('app.name'));

        return [
            'image_url_data' => sprintf(
                'otpauth://totp/%1$s:%2$s?secret=%3$s&issuer=%1$s&algorithm=SHA1&digits=6&period=30',
                $issuer,
                rawurlencode($user->email),
                $secret,
            ),
            'secret' => $secret,
        ];
    }

    private function pendingSecret(User $user): ?string
    {
        if ($user->use_totp || $user->totp_secret === null) {
            return null;
        }

        try {
            $secret = Crypt::decrypt($user->totp_secret);
        } catch (DecryptException) {
            return null;
        }

        return is_string($secret) && preg_match('/^['.self::VALID_BASE32_CHARACTERS.']{16,}$/', $secret) === 1 ? $secret : null;
    }

    private function newSecret(User $user): string
    {
        $secret = '';
        try {
            for ($i = 0; $i < config()->integer('pterodactyl.auth.2fa.bytes', 16); $i++) {
                $secret .= mb_substr(self::VALID_BASE32_CHARACTERS, random_int(0, 31), 1);
            }
        } catch (Exception $exception) {
            throw new RuntimeException($exception->getMessage(), 0, $exception);
        }

        $user->update(['totp_secret' => Crypt::encrypt($secret)]);

        return $secret;
    }
}
