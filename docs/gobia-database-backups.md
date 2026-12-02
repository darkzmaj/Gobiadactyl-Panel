# Database export and import

Part of `gobia-core`. On a server's Databases page, the **Backup and restore** card lists the server's databases with an
**Export** and an **Import** button each. Root administrators see it on every server.

## Export

Downloads `<server name or short uuid>-<database>-<UTC yyyymmdd-hhmmss>.sql.gz`: a gzip-compressed dump of that one database
(tables, data, routines and triggers; no `CREATE DATABASE`, so it can be imported into another database). It is made with
`mariadb-dump` (or `mysqldump`) using the database host's credentials and
`--single-transaction --quick --routines --triggers --no-tablespaces --skip-lock-tables`. The dump is compressed on the fly
into a temporary spool (memory up to 8 MiB, then disk) and only sent once it finished, so a failed dump is an error message,
never a truncated file.

## Import

Choose a `.sql` or `.sql.gz` file, confirm "This replaces data in <database>. Continue?", and it is uploaded and run. Gzip is
recognised by its content, not its name. Files that are not SQL text (images, archives, empty files) are refused before
anything runs. The SQL is fed to `mariadb` (or `mysql`) in chunks:

* as the **database's own user**, not the host's, so the SQL cannot touch other databases on the host. If that user's
  "connections from" does not allow the panel's address, the import fails with an access denied error;
* with `--sandbox` (no `system`, `source`, `tee` and similar client commands) and `--local-infile=0`, so a dump cannot run
  commands or read files on the panel. `--sandbox` needs a MariaDB client from 2024 or later (10.6.18, 10.11.8, 11.4.2 or newer); with Oracle's MySQL client
  every import fails with "unknown option";
* with `DEFINER=` clauses removed from views, triggers, routines and events, so they belong to the importing user.

The client stops at the first error; the error (credentials removed, at most 500 characters) is shown. Statements before
the failing one stay applied: export first if you may want to go back.

## Permissions and limits

| | Needs | Rate limit |
|---|---|---|
| Export | `database.view_password` | 6 a minute |
| Import | `database.update` and `database.view_password` | 3 a minute |

Owners and root administrators have every permission. A database of another server answers 404. Both are logged in the
server's activity (`server:database.export`, `server:database.import`).

Imports are capped at 512 MiB, set with `GOBIA_DATABASE_IMPORT_MAX_MB`; PHP's `upload_max_filesize` and `post_max_size` (and
the web server's body limit) must allow the size too.

## Requirements

The panel needs `mariadb-dump` and `mariadb` (or `mysqldump` and `mysql`) on its PATH, or their paths in
`GOBIA_UPDATE_MYSQLDUMP` and `GOBIA_UPDATE_MYSQL`. The Docker image ships the MariaDB client. Without the dump tool, export
answers 503 "The database dump tool (mariadb-dump or mysqldump) is not installed on the panel".

Passwords reach the programs only through a temporary `0600` option file (`--defaults-extra-file`) that is deleted right
after; they are never on a command line or in a log.

## API

Under `/api/client/servers/{server}/extensions/gobia-core`, `{database}` being the id the core databases API returns:

* `GET /databases/{database}/export`: `application/gzip` attachment.
* `POST /databases/{database}/import`: multipart `file` and `confirm=1`; answers `{"imported": true, "bytes": <SQL bytes>}`,
  or 422 with the client's error.
