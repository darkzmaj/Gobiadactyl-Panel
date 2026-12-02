# Changelog

Gobiadactyl Panel releases. Versions follow [Semantic Versioning](https://semver.org). Changes inherited from Pterodactyl are
listed in [Pterodactyl's changelog](https://github.com/pterodactyl/panel/blob/2.0-develop/CHANGELOG.md); each release below names
the upstream commit it is based on.

## 2.1.5 (unreleased)

Based on Pterodactyl `v2.0.0-beta.4` (security release).

### Security
* Pterodactyl v2.0.0-beta.4: statements run against database hosts quote names and passwords correctly.
* The container image builds on Alpine 3.24 (nginx 1.30.7).

### Added
* Resource protector: capacity is what the machines really have (Wings: RAM, data disk minus what the system uses), the
  configured node size only while a node does not report; the same numbers the admin overview shows. Overview cards lead
  with what is allocated (with the bar), then in use now, then usable (after the reserve / total while the reserve is on).
* Admin overview: every RAM and Storage card (all nodes and each node) shows four numbers against what the machine really has,
  not the size configured in the panel: Usable (RAM from Wings; storage = data disk minus what the system already uses),
  Safe to allocate (keeping the reserve free), Allocated (used / total) and In use now.
* Admin overview: RAM and Storage cards lead with what is available to allocate, show one bar split into allocated,
  safe reserve and free, and a small badge when the safe reserve is on; the Instances card is gone. Node cards show the
  machine's real RAM and disk (Wings v1.13.6-gobia.2 reports the data disk) next to what is allocated and safe to
  allocate. The activity log below has its own heading, and dropdowns use the Gobia field style.
* Support: the Discord button has the Discord logo; the website button and its two settings are gone.
* Account, Appearance, Colours: each person picks their own background and main colour (presets or any colour),
  previewed live, saved to their account and reset with one click. Light and dark each get a full palette derived from
  them; a main colour too faint on the background is shifted just enough to stay readable (3:1), and button text picks
  black or white for contrast. The Appearance page is laid out in titled cards with spacing like the other account pages.
* Admin, System, Support: what the panel is, who made it, the running version and its Pterodactyl base, and three buttons
  (Discord, the Gobiadactyl page and the documentation). Every text and link can be changed in Gobia Core, Support, the page
  can be hidden, and "Reset to default" restores the shipped texts.
* Server, Databases, Backup and restore: export a database as a gzip-compressed SQL dump and import a .sql or .sql.gz
  dump back into it, after an in-page confirmation. Export needs the "view password" database permission, import also
  "update"; the import runs sandboxed as the database's own user, so it can only change that database. The panel needs
  mariadb-dump/mariadb (or mysqldump/mysql); the Docker image ships them. Imports are capped at 512 MiB
  (`GOBIA_DATABASE_IMPORT_MAX_MB`). See docs/gobia-database-backups.md.
* Templates, Instances, Adopt a server: an existing server with the template's egg becomes a following instance at the
  current revision, without reinstalling or changing anything on it; the next sync sends only what changes after that, so
  its synced files should already match the template.
* Template secret files can be extended with `GOBIA_TEMPLATE_SECRET_FILES` (comma-separated patterns). `profile-secret`,
  `lp-db-password` and `redis-password` are now secret by default, so "From a server" and following never copy them.

### Changed
* Friendlier rate limits for people using the panel: 720 API requests a minute per person (upstream 256) for the client
  and admin APIs, and 30 console credential requests a minute per instance (upstream 5), so several tabs and reconnects
  no longer hit "too many requests". Set them in Admin, Settings, Extensions, Gobia Core, Limits, or with
  `APP_API_CLIENT_RATELIMIT`, `APP_API_ADMIN_RATELIMIT` and `APP_API_WEBSOCKET_RATELIMIT`. Sign-in, two-step
  verification, password resets, account creation and Access grants keep their strict limits.

### Fixed
* Admin overview: live CPU works again; Wings' system endpoint v2 reports cores as cpu_threads, which the overview never read.
* Two-step verification setup: the QR code had no quiet zone, so on a dark theme the card around it made it
  unscannable; it now has a white border of its own. Every request for the setup also made a new secret, so reopening
  the dialog or a refetch silently replaced the secret already scanned or typed in and its codes were rejected; the
  secret now stays the same until two-step verification is enabled (disabling it still clears it). The setup link also
  names the algorithm, digits and period, and the panel name in it is encoded once.
* File editor no longer shows or saves an old copy of a file that changed on the server. Every save checks the file's
  version right before writing (it skipped the check for 8 seconds after the last one), so a stale tab gets "changed
  on the server" with Reload, Compare or Overwrite instead of writing over newer content. The open file is checked when
  its tab becomes active, when the window gets focus and every 5 seconds, and reloads by itself when it has no unsaved
  changes. Opening a file, and tabs restored from the last visit, always read it from the server.
* Profile pictures have one source: the panel's user avatar. A picture set in Account (Gobia profile or the account API) or
  by an administrator in Admin, Users is the same picture everywhere, and every change gets a new address so no cached
  copy is shown. Pictures uploaded through the Gobia profile before are moved over once; a newer panel avatar wins.

## 2.1.4 (2026-11-14)

Based on Pterodactyl `2.0-develop` at `3d93cd07d`.

### Added
* Panel time zone (Admin, Settings, Extensions, Gobia Core, Time): every time the panel shows (activity, schedules,
  backups, updates, templates) is shown in the chosen IANA zone instead of each browser's, and schedules run at its local
  time, also across daylight saving changes. Stored timestamps stay in `APP_TIMEZONE`, so changing it is safe at any time.

## 2.1.3 (2026-11-14)

Based on Pterodactyl `2.0-develop` at `3d93cd07d`.

### Security
* Templates: "From a server" no longer copies, and following servers are never sent, files that usually hold secrets
  (`config/paper-global.yml` with the Velocity forwarding secret, `forwarding.secret`, `*.secret`, `.env`). The list is
  `secret_files` in the gobia-templates configuration.

## 2.1.2 (2026-11-14)

Based on Pterodactyl `2.0-develop` at `3d93cd07d`.

### Added
* Following servers (hub sync): a template lists synced paths (Lifecycle tab, for example `plugins` and `config`; never
  worlds), and servers created from it can follow it (Instances tab). Each new published revision is rolled out to the
  following servers one at a time: only changed and new files under the synced paths are written and removed ones deleted,
  a running server is restarted and must report running again, and a server that fails gets its previous files back and
  stops the rollout. "Sync now" repeats a rollout. The template is the source of truth; servers never sync with each other.

### Fixed
* The browser tab on the sign-in pages showed "Pterodactyl"; it now shows the panel name (Gobia while the name is still
  upstream's default).

## 2.1.1 (2026-11-14)

Based on Pterodactyl `2.0-develop` at `3d93cd07d`.

### Added
* Templates can be created from a live server (Admin, Templates, From a server): software, image, startup, resources,
  variable values and a copy of its files, minus what you leave out. The new template is disabled and unpublished.
* Container installs (`GOBIA_UPDATE_RUNNER=image`, the default in the release image): the Updates screen reports and verifies
  the next signed release and explains that the update is deploying its image, instead of only saying "not ready".

### Security
* A file transfer with `resume` could overwrite existing files on the destination without `file.update`; it now needs it.
* Account, Access: granting access is limited to 10 requests a minute (each grant can create accounts and send mail).
* Offsite backups: server users see a generic failure message instead of the storage error, which could name the storage host.
* Account, Access no longer changes shares of suspended servers.

## 2.1.0 (2026-11-12)

Based on Pterodactyl `2.0-develop` at `3d93cd07d`.

### Added
* The Gobia look is now a theme extension (`gobia-theme`) on Pterodactyl's theme platform, activated by the update.
* Admin customisation of branding, footer, sidebar card and console prompt.
* Per person choice of file editor: the Gobia workspace or Legacy (the classic file pages with the Monaco editor).
* Resource protector: server creation and resource changes keep a safety reserve per node; the admin overview shows what is
  safe to allocate.
* Container image built only from a signed release package (`deploy/docker`).

### Fixed
* Scheduled offsite backups were skipped when several servers existed.

### Changed
* Releases come from `darkzmaj/Gobiadactyl-Panel` (formerly `Cryvex-Dev/panel.gobia.cloud`; the old address still redirects).

## 2.0.0 (2026-10-10)

First Gobia release on Pterodactyl 2.0: Gobia interface and navigation, instance list with views, categories and live status,
Monaco file workspace with dual server editing and verified transfers between servers, Access in one place, templates and
provisioning, offsite backups, and signed one click updates with preflight, database backup and automatic rollback.
