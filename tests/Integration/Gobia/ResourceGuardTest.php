<?php

declare(strict_types=1);

use GobiaCore\Services\NodeStatsService;
use GobiaCore\Services\ResourceGuard;
use GuzzleHttp\Client;
use GuzzleHttp\Handler\MockHandler;
use GuzzleHttp\HandlerStack;
use GuzzleHttp\Psr7\Response;
use Illuminate\Support\Facades\Http;
use Illuminate\Validation\ValidationException;
use Pterodactyl\Contracts\Servers\CreatesServers;
use Pterodactyl\Contracts\Servers\UpdatesServerBuild;
use Pterodactyl\Models\Node;
use Pterodactyl\Models\User;
use Pterodactyl\Services\Extensions\ExtensionRepository;
use Pterodactyl\Tests\Integration\Api\Client\ClientApiIntegrationTestCase;
use Pterodactyl\Tests\Integration\Gobia\InstallsGobiaExtensions;

uses(ClientApiIntegrationTestCase::class, InstallsGobiaExtensions::class);

beforeEach(function (): void {
    // A build change tells Wings; nothing here should reach a real daemon.
    Http::fake();
    $this->installGobia(['gobia-core']);
});
afterEach(fn () => $this->uninstallGobia());

function guardSettings(array $values): void
{
    app(ExtensionRepository::class)->settings('gobia-core')->setMany($values);
}

test('the protector is off by default and only advises', function (): void {
    $guard = app(ResourceGuard::class);

    expect($guard->enabled())->toBeFalse();
    expect($guard->summary()['reserve_percent'])->toBe(ResourceGuard::DEFAULT_RESERVE);
    // Off: nothing is refused, however large.
    $guard->assertFits(PHP_INT_MAX, PHP_INT_MAX);
});

test('switched on, an allocation that would eat into the reserve is refused and one that fits is not', function (): void {
    $server = $this->createServerModel(['owner_id' => User::factory()->create()->id, 'memory' => 1024, 'disk' => 1024]);
    $server->node->forceFill(['memory' => 100_000, 'disk' => 100_000])->save();
    guardSettings([ResourceGuard::ENABLED => true, ResourceGuard::RESERVE => 20]);
    $guard = app(ResourceGuard::class);

    $summary = $guard->summary();
    expect($summary['enabled'])->toBeTrue();
    expect($summary['memory']['reserved'])->toBe((int) ceil($summary['memory']['total'] * 0.2));
    expect($summary['memory']['safe'])->toBe(max(0, $summary['memory']['total'] - $summary['memory']['reserved'] - $summary['memory']['allocated']));

    $guard->assertFits($summary['memory']['safe'], 0);
    expect(fn () => $guard->assertFits($summary['memory']['safe'] + 1, 0))->toThrow(ValidationException::class);

    // It sits in front of the core actions, whoever calls them.
    $grow = $server->memory + $summary['memory']['safe'] + 1;
    try {
        app(UpdatesServerBuild::class)->update($server, ['memory' => $grow]);
        $this->fail('Growing past the reserve was allowed.');
    } catch (ValidationException $exception) {
        expect($exception->errors())->toHaveKey('memory');
    }

    try {
        app(CreatesServers::class)->create(['memory' => 0, 'disk' => $summary['disk']['safe'] + 1]);
        $this->fail('Creating past the reserve was allowed.');
    } catch (ValidationException $exception) {
        expect($exception->errors())->toHaveKey('disk');
    }

    // Shrinking is always allowed, and an out of range reserve is clamped.
    expect(app(UpdatesServerBuild::class)->update($server, ['memory' => 512])->memory)->toBe(512);
    guardSettings([ResourceGuard::RESERVE => 500]);
    expect(app(ResourceGuard::class)->reserve())->toBe(90);
});

test('capacity is what the machine really has, not the size the node advertises', function (): void {
    $server = $this->createServerModel(['owner_id' => User::factory()->create()->id, 'memory' => 1024, 'disk' => 1024]);
    $server->node->forceFill(['memory' => 4096, 'disk' => 10_000])->save();
    $gib = 1024 * 1024 * 1024;
    // Every other node stays unreachable, so it counts with its configured size.
    app()->instance(NodeStatsService::class, new NodeStatsService(function (Node $node) use ($server, $gib): Client {
        $queue = $node->id === $server->node_id ? [
            new Response(200, [], json_encode(['version' => '1', 'system' => ['cpu_threads' => 2, 'memory_bytes' => 8 * $gib, 'disk_total_bytes' => 100 * $gib, 'disk_used_bytes' => 20 * $gib]])),
            new Response(200, [], json_encode([['state' => 'running', 'utilization' => ['memory_bytes' => 0, 'disk_bytes' => 5 * $gib, 'cpu_absolute' => 0]]])),
        ] : [];

        return new Client(['handler' => HandlerStack::create(new MockHandler($queue)), 'base_uri' => 'http://node.invalid']);
    }));
    NodeStatsService::forgetCache();
    app()->forgetInstance(ResourceGuard::class);

    $others = Node::query()->whereKeyNot($server->node_id)->get();
    $summary = app(ResourceGuard::class)->summary();
    // 8 GiB of RAM, and the 100 GiB disk minus the 15 GiB the system uses (20 used, 5 of it by instances).
    expect($summary['memory']['total'])->toBe(8192 + (int) $others->sum('memory'));
    expect($summary['disk']['total'])->toBe(85 * 1024 + (int) $others->sum('disk'));
});
