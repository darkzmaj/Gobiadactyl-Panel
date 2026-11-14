<?php

declare(strict_types=1);

namespace Pterodactyl\Tests\Pest\Integration\Gobia\RateLimitTest;

use Illuminate\Support\Facades\RateLimiter;
use Pterodactyl\Models\User;
use Pterodactyl\Services\Extensions\ExtensionRepository;
use Pterodactyl\Tests\Integration\Api\Client\ClientApiIntegrationTestCase;
use Pterodactyl\Tests\Integration\Gobia\InstallsGobiaExtensions;

uses(ClientApiIntegrationTestCase::class, InstallsGobiaExtensions::class);

beforeEach(fn () => $this->installGobia(['gobia-core']));
afterEach(fn () => $this->uninstallGobia());

test('people get generous defaults while the security limits stay strict', function (): void {
    expect(config('http.rate_limit.client'))->toBe(720);
    expect(config('http.rate_limit.admin'))->toBe(720);
    expect(config('http.rate_limit.websocket'))->toBe(30);
    // Unchanged: sign-in and password resets.
    expect(RateLimiter::limiter('authentication'))->not->toBeNull();
});

test('several tabs and reconnects can fetch console credentials (upstream allowed five a minute)', function (): void {
    [$user, $server] = $this->generateTestAccount();
    $this->actingAs($user);

    for ($i = 0; $i < 12; $i++) {
        $this->getJson("/api/client/servers/{$server->uuid}/websocket")->assertOk();
    }

    config(['http.rate_limit.websocket' => 5]);
    RateLimiter::clear('websocket');
    $other = $this->createServerModel(['owner_id' => $user->id]);
    for ($i = 0; $i < 5; $i++) {
        $this->getJson("/api/client/servers/{$other->uuid}/websocket")->assertOk();
    }
    $this->getJson("/api/client/servers/{$other->uuid}/websocket")->assertTooManyRequests();
});

test('administrators set the limits in the panel; values below the floor are refused', function (): void {
    $url = '/api/admin/extensions/gobia-core/settings';
    $this->actingAs(User::factory()->create(['root_admin' => true]));

    $this->patchJson($url, ['settings' => ['rate_limit_websocket' => 1]])->assertUnprocessable();
    $this->patchJson($url, ['settings' => ['rate_limit_client' => 2000, 'rate_limit_websocket' => 60]])->assertOk();

    $settings = app(ExtensionRepository::class)->settings('gobia-core');
    expect((int) $settings->get('rate_limit_client'))->toBe(2000);
    expect((int) $settings->get('rate_limit_websocket'))->toBe(60);
});
