<?php

declare(strict_types=1);

namespace GobiaCore\Http\Controllers;

use GobiaCore\Models\UserProfile;
use GobiaCore\Services\AvatarService;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Hash;
use Illuminate\Support\Facades\RateLimiter;
use Illuminate\Validation\Rule;
use Illuminate\Validation\ValidationException;
use Knuckles\Scribe\Attributes\Endpoint;
use Knuckles\Scribe\Attributes\Group;
use Pterodactyl\Actions\Users\CreateUser;
use Pterodactyl\Exceptions\Http\Base\InvalidPasswordProvidedException;
use Pterodactyl\Facades\Activity;
use Pterodactyl\Models\User;
use Symfony\Component\HttpKernel\Exception\TooManyRequestsHttpException;

#[Group('Gobia profile')]
class ProfileController
{
    /** Wrong passwords accepted per fifteen minutes before the username change stops answering. */
    private const int PASSWORD_ATTEMPTS = 5;

    private const int CHANGES_PER_DAY = 3;

    public function __construct(private readonly AvatarService $avatars) {}

    #[Endpoint('Get the Gobia profile', 'Returns the signed in user\'s Gobia profile: appearance, avatar and username.')]
    public function show(Request $request): JsonResponse
    {
        return new JsonResponse($this->payload($request->user(), UserProfile::forUser($request->user())));
    }

    #[Endpoint('Update appearance', 'Stores the signed in user\'s colour scheme and file editor preferences; send either or both.')]
    public function updateAppearance(Request $request): JsonResponse
    {
        $data = $request->validate([
            'theme' => ['required_without:file_editor', 'string', Rule::in(UserProfile::THEMES)],
            'file_editor' => ['required_without:theme', 'string', Rule::in(UserProfile::FILE_EDITORS)],
        ]);
        $profile = UserProfile::forUser($request->user());
        $profile->update(array_intersect_key($data, array_flip(['theme', 'file_editor'])));

        return new JsonResponse($this->payload($request->user(), $profile));
    }

    #[Endpoint('Update colours', 'Stores the signed in user\x27s background and main colour (#rrggbb). Null for either restores the theme\x27s own.')]
    public function updateColors(Request $request): JsonResponse
    {
        $request->merge(array_map(fn ($v) => is_string($v) ? mb_strtolower($v) : $v, $request->only(['background_color', 'accent_color'])));
        $data = $request->validate([
            'background_color' => ['present', 'nullable', 'string', 'regex:'.UserProfile::COLOR_PATTERN],
            'accent_color' => ['present', 'nullable', 'string', 'regex:'.UserProfile::COLOR_PATTERN],
        ]);
        $profile = UserProfile::forUser($request->user());
        $profile->update($data);

        return new JsonResponse($this->payload($request->user(), $profile));
    }

    #[Endpoint('Upload an avatar', 'Replaces the signed in user\'s avatar with a PNG, normalised to a 256 pixel square.')]
    public function updateAvatar(Request $request): JsonResponse
    {
        $request->validate(['avatar' => ['required', 'file', 'max:2048']]);
        $user = $this->avatars->store($request->user(), $request->file('avatar'));
        Activity::event('gobia:profile.avatar-changed')->log();

        return new JsonResponse($this->payload($user, UserProfile::forUser($user)));
    }

    #[Endpoint('Remove the avatar', 'Removes the signed in user\'s avatar so the generated one is shown again.')]
    public function deleteAvatar(Request $request): JsonResponse
    {
        $user = $this->avatars->remove($request->user());
        Activity::event('gobia:profile.avatar-removed')->log();

        return new JsonResponse($this->payload($user, UserProfile::forUser($user)));
    }

    #[Endpoint('Change username', 'Changes the signed in user\'s username after confirming their password.')]
    public function updateUsername(Request $request): JsonResponse
    {
        $user = $request->user();
        $data = $request->validate([
            'username' => CreateUser::rules($user)['username'],
            'password' => ['required', 'string'],
        ]);
        // This endpoint confirms a password, so without its own limit an API key could be used to guess it.
        $guesses = 'gobia:username-password:'.$user->id;
        if (RateLimiter::tooManyAttempts($guesses, self::PASSWORD_ATTEMPTS)) {
            throw new TooManyRequestsHttpException(RateLimiter::availableIn($guesses), 'Too many attempts. Try again later.');
        }
        if (! Hash::check($data['password'], $user->password)) {
            RateLimiter::hit($guesses, 900);

            throw new InvalidPasswordProvidedException(trans('validation.internal.invalid_password'));
        }
        RateLimiter::clear($guesses);

        $original = $user->username;
        if ($original !== mb_strtolower($data['username'])) {
            $changes = 'gobia:username-changes:'.$user->id;
            if (RateLimiter::tooManyAttempts($changes, self::CHANGES_PER_DAY)) {
                throw ValidationException::withMessages(['username' => 'You can change your username '.self::CHANGES_PER_DAY.' times a day. Try again later.']);
            }
            RateLimiter::hit($changes, 86400);
            $user->forceFill(['username' => $data['username']])->save();
            Activity::event('gobia:profile.username-changed')->property(['old' => $original, 'new' => $user->username])->log();
        }

        return new JsonResponse($this->payload($user, UserProfile::forUser($user)));
    }

    /** @return array{theme: string, file_editor: string, background_color: string|null, accent_color: string|null, avatar_url: string|null, username: string} */
    private function payload(User $user, UserProfile $profile): array
    {
        return ['theme' => $profile->theme, 'file_editor' => $profile->file_editor, 'background_color' => $profile->background_color, 'accent_color' => $profile->accent_color, 'avatar_url' => AvatarService::url($user), 'username' => $user->username];
    }
}
