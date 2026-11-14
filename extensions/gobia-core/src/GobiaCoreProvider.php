<?php

declare(strict_types=1);

namespace GobiaCore;

use DateTimeZone;
use GobiaCore\Actions\GuardedCreateServer;
use GobiaCore\Actions\GuardedUpdateServerBuild;
use GobiaCore\Console\ImportLegacyCommand;
use GobiaCore\Console\UpdateCommands;
use GobiaCore\Services\ResourceGuard;
use GobiaCore\Updater\Exceptions\UpdateException;
use GobiaCore\Updater\ProcessRunner;
use GobiaCore\Updater\Providers\DirectoryReleaseProvider;
use GobiaCore\Updater\Providers\GitHubReleaseProvider;
use GobiaCore\Updater\Providers\ReleaseProvider;
use GobiaCore\Updater\ReleaseVerifier;
use GobiaCore\Updater\Runners\DeploymentRunner;
use GobiaCore\Updater\Runners\ImageRunner;
use GobiaCore\Updater\Runners\InPlaceRunner;
use GobiaCore\Updater\Runners\ReleaseDirectoryRunner;
use GobiaCore\Updater\RunStore;
use GobiaCore\Updater\SafeTarExtractor;
use Illuminate\Foundation\Http\Middleware\PreventRequestsDuringMaintenance;
use Illuminate\Support\Facades\Event;
use Pterodactyl\Contracts\Servers\CreatesServers;
use Pterodactyl\Contracts\Servers\UpdatesServerBuild;
use Pterodactyl\Events\Extensions\ExtensionDisabled;
use Pterodactyl\Events\Extensions\ExtensionEnabled;
use Pterodactyl\Extensions\ExtensionProvider;
use Pterodactyl\Services\Extensions\ExtensionSettingDefinition;
use Pterodactyl\Services\Extensions\ExtensionSettingsDefinition;

class GobiaCoreProvider extends ExtensionProvider
{
    /** Gobia brand images are static files in public/gobia/img (tracked, so every release ships them). */
    public const string DEFAULT_LOGO = '/gobia/img/icon-256.png';

    public const string DEFAULT_FAVICON = '/gobia/img/favicon-32.png';

    public const string DEFAULT_FAVICON_ICO = '/gobia/img/favicon.ico';

    public const string DEFAULT_CONSOLE_PROMPT = 'panel@gobia~';

    public function register(): void
    {
        $this->mergeConfigFrom($this->extensionPath('config', 'gobia_updater.php'), 'gobia_updater');
        $this->mergeConfigFrom($this->extensionPath('config', 'gobia_core.php'), 'gobia_core');

        $this->app->singleton(RunStore::class, fn (): RunStore => new RunStore((string) config('gobia_updater.state_path')));
        $this->app->singleton(ProcessRunner::class);
        $this->app->singleton(ReleaseVerifier::class, fn (): ReleaseVerifier => new ReleaseVerifier(
            config('gobia_updater.public_key') ?: null,
            (bool) config('gobia_updater.allow_unsigned'),
        ));
        $this->app->singleton(SafeTarExtractor::class, fn (): SafeTarExtractor => new SafeTarExtractor(
            (int) config('gobia_updater.max_extracted_bytes'),
            (int) config('gobia_updater.max_archive_entries'),
        ));

        // The source and the way code goes live are chosen by the operator. There is deliberately no way to pick them per request.
        $this->app->singleton(ReleaseProvider::class, fn (): ReleaseProvider => match (config('gobia_updater.provider')) {
            'github' => new GitHubReleaseProvider(
                (string) config('gobia_updater.repository'),
                config('gobia_updater.github_token') ?: null,
                (int) config('gobia_updater.max_download_bytes'),
                (bool) config('gobia_updater.prerelease'),
            ),
            'directory' => new DirectoryReleaseProvider((string) config('gobia_updater.directory'), (bool) config('gobia_updater.prerelease')),
            default => throw new UpdateException('The configured update provider is not supported.'),
        });
        $this->app->singleton(DeploymentRunner::class, fn ($app): DeploymentRunner => match (config('gobia_updater.runner')) {
            'image' => new ImageRunner($app->make(ProcessRunner::class)),
            'in-place' => new InPlaceRunner($app->make(ProcessRunner::class), null, config('gobia_updater.helper') ?: null),
            'release-directory' => new ReleaseDirectoryRunner(
                $app->make(ProcessRunner::class),
                (string) config('gobia_updater.install_root'),
                (string) config('gobia_updater.helper'),
            ),
            default => throw new UpdateException('The configured update runner is not supported.'),
        });
    }

    public function boot(): void
    {
        // The resource protector around every server creation and build change, whoever calls it (it does nothing while off).
        $this->wrapAction(CreatesServers::class, fn (CreatesServers $inner): CreatesServers => new GuardedCreateServer($inner, $this->app->make(ResourceGuard::class)));
        $this->wrapAction(UpdatesServerBuild::class, fn (UpdatesServerBuild $inner): UpdatesServerBuild => new GuardedUpdateServerBuild($inner, $this->app->make(ResourceGuard::class)));
        $this->registerApiRoutes();
        $this->loadExtensionMigrations();
        $this->registerCommands([ImportLegacyCommand::class, ...UpdateCommands::ALL]);
        // The Updates screen keeps polling this while the Panel is in maintenance mode for the update. It still needs an administrator session.
        PreventRequestsDuringMaintenance::except(['api/admin/extensions/gobia-core/updates/progress/*']);
        // The Panel deletes its route snapshot whenever an extension is enabled or disabled. Where snapshots are
        // in use (the updater builds them), build a new one in the background instead of running without it.
        if ($this->app->routesAreCached()) {
            Event::listen([ExtensionEnabled::class, ExtensionDisabled::class], function (): void {
                rescue(fn () => ProcessRunner::detachArtisan('route:cache'), report: false);
            });
        }
        $definition = new ExtensionSettingsDefinition($this->settings(), [
            ExtensionSettingDefinition::make('logo', 'logo', self::DEFAULT_LOGO)
                ->label('Logo')
                ->help('PNG shown in the top bar instead of the Gobia wordmark. Leave empty to use the Gobia logo.')
                ->tab('Branding')
                ->file(['image/png'], 1024)
                ->frontend()
                ->public(),
            ExtensionSettingDefinition::make('favicon', 'favicon', self::DEFAULT_FAVICON)
                ->label('Favicon')
                ->help('PNG used as the browser tab icon. Leave empty to use the Gobia icon.')
                ->tab('Branding')
                ->file(['image/png'], 256)
                ->frontend()
                ->public(),
            ExtensionSettingDefinition::make('console_prompt', 'console_prompt', self::DEFAULT_CONSOLE_PROMPT, ['nullable', 'string', 'max:40'])
                ->label('Console prompt')
                ->help('Shown in blue in front of the panel\'s own lines in a server console. Leave empty for "panel@gobia~".')
                ->tab('Branding')
                ->frontend(),
            ExtensionSettingDefinition::make('timezone', 'timezone', null)
                ->label('Time zone')
                ->help('Times in the panel (activity, schedules, backups, updates) are shown in this zone, and schedules run at its local time across daylight saving changes. Empty: every person sees their browser\'s own time zone and schedules use the server time zone.')
                ->tab('Time')
                ->field('select', array_map(fn (string $zone): array => ['value' => $zone, 'label' => str_replace('_', ' ', $zone)], DateTimeZone::listIdentifiers())),
            ExtensionSettingDefinition::make('rate_limit_client', 'rate_limit_client', null, ['nullable', 'integer', 'min:60', 'max:100000'])
                ->label('Requests per minute (people)')
                ->help('How many API requests one person may make per minute while using the panel: pages, the file manager and live status all count. Empty uses the default (720). Sign-in, two-step verification, password resets and Access grants keep their own strict limits.')
                ->tab('Limits')
                ->field('number'),
            ExtensionSettingDefinition::make('rate_limit_admin', 'rate_limit_admin', null, ['nullable', 'integer', 'min:60', 'max:100000'])
                ->label('Requests per minute (administration)')
                ->help('The same for the admin area. Empty uses the default (720).')
                ->tab('Limits')
                ->field('number'),
            ExtensionSettingDefinition::make('rate_limit_websocket', 'rate_limit_websocket', null, ['nullable', 'integer', 'min:5', 'max:1000'])
                ->label('Console connections per minute (per instance)')
                ->help('How often an instance\'s console may fetch new connection credentials per minute: every open tab and every reconnect asks once. Empty uses the default (30).')
                ->tab('Limits')
                ->field('number'),
            ...$this->supportSettings(),
            ExtensionSettingDefinition::make(ResourceGuard::ENABLED, ResourceGuard::ENABLED, false, ['boolean'])
                ->label('Resource protector')
                ->help('Refuse to create or grow an instance when the memory or storage allocated across all nodes would eat into the reserve below.')
                ->tab('Resources')
                ->field('toggle'),
            ExtensionSettingDefinition::make(ResourceGuard::RESERVE, ResourceGuard::RESERVE, ResourceGuard::DEFAULT_RESERVE, ['integer', 'min:0', 'max:90'])
                ->label('Reserve (%)')
                ->help('The share of the total memory and storage of all nodes that must stay unallocated, so the machines are never pushed to their limit.')
                ->tab('Resources')
                ->field('number'),
        ]);
        $this->registerSettings($definition);
        // The panel's display and schedule time zone. Storage keeps APP_TIMEZONE: stored timestamps and the database
        // session offset depend on it, so only how times are shown and when cron fires follow this setting.
        $zone = rescue(fn () => $definition->get('timezone'), report: false);
        if (is_string($zone) && in_array($zone, DateTimeZone::listIdentifiers(), true)) {
            config(['app.display_timezone' => $zone]);
        }
        // Limits chosen in the panel replace the configured defaults; the core limiters read them per request.
        foreach (['rate_limit_client' => 'client', 'rate_limit_admin' => 'admin', 'rate_limit_websocket' => 'websocket'] as $setting => $key) {
            $limit = rescue(fn () => $definition->get($setting), report: false);
            if (is_numeric($limit) && (int) $limit > 0) {
                config(["http.rate_limit.{$key}" => (int) $limit]);
            }
        }
        // Every icon element the panel would render is replaced, so no Pterodactyl icon is left in the page head
        // (upstream skips its own default for each element an extension registers).
        $this->registerHeadTags(function () use ($definition): array {
            $favicon = $this->assetUrl($definition, 'favicon', self::DEFAULT_FAVICON);

            return [
                ['tag' => 'link', 'rel' => 'icon', 'type' => 'image/png', 'sizes' => '32x32', 'href' => $favicon],
                ['tag' => 'link', 'rel' => 'shortcut icon', 'href' => $favicon === self::DEFAULT_FAVICON ? self::DEFAULT_FAVICON_ICO : $favicon],
                ['tag' => 'link', 'rel' => 'apple-touch-icon', 'sizes' => '180x180', 'href' => $this->assetUrl($definition, 'logo', self::DEFAULT_LOGO)],
                ['tag' => 'link', 'rel' => 'manifest', 'href' => '/gobia/manifest.json'],
                ['tag' => 'link', 'rel' => 'mask-icon', 'href' => '/gobia/img/mask-icon.svg', 'color' => '#1264d1'],
                ['tag' => 'meta', 'name' => 'msapplication-config', 'content' => '/gobia/browserconfig.xml'],
            ];
        });
    }

    /**
     * Admin, System, Support: about the panel, its makers and where to get help. Every text and link can be changed or
     * left empty for the shipped default (the page's "Reset to default" clears them), and the page can be hidden.
     *
     * @return list<ExtensionSettingDefinition>
     */
    private function supportSettings(): array
    {
        $text = fn (string $key, string $label, string $help, int $max = 191): ExtensionSettingDefinition => ExtensionSettingDefinition::make($key, $key, null, ['nullable', 'string', 'max:'.$max])
            ->label($label)->help($help.' Leave empty for the default.')->tab('Support')->frontend();
        $link = fn (string $key, string $label): ExtensionSettingDefinition => ExtensionSettingDefinition::make($key, $key, null, ['nullable', 'string', 'max:255', 'url:https,http'])
            ->label($label)->help('An https:// address. Leave empty for the default.')->tab('Support')->frontend();

        return [
            ExtensionSettingDefinition::make('support_show', 'support_show', true, ['boolean'])
                ->label('Show the Support page')
                ->help('Admin, System, Support: about this panel and where to get help.')
                ->tab('Support')
                ->field('toggle')
                ->frontend(),
            $text('support_title', 'Title', 'The name shown at the top of the page.'),
            ExtensionSettingDefinition::make('support_description', 'support_description', '', ['nullable', 'string', 'max:2000'])
                ->label('Description')->help('What this panel is. Leave empty for the default.')->tab('Support')->textarea(2000)->frontend(),
            $text('support_credits', 'Made by', 'Who made and maintains it.', 500),
            $text('support_discord_label', 'First button', 'The label of the Discord button.', 60),
            $link('support_discord_url', 'First button link'),
            $text('support_site_label', 'Second button', 'The label of the website button.', 60),
            $link('support_site_url', 'Second button link'),
            $text('support_docs_label', 'Third button', 'The label of the documentation button.', 60),
            $link('support_docs_url', 'Third button link'),
        ];
    }

    /** A file setting reads as the public URL of its upload, or the default while nothing is uploaded. */
    private function assetUrl(ExtensionSettingsDefinition $definition, string $key, string $default): string
    {
        $value = $definition->get($key);

        return is_string($value) && $value !== '' ? $value : $default;
    }
}
