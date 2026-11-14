<?php

declare(strict_types=1);

return [
    // Largest .sql or .sql.gz file accepted by a server database import, in MiB (PHP's upload_max_filesize and post_max_size must allow it too).
    'database_import_max_mb' => (int) env('GOBIA_DATABASE_IMPORT_MAX_MB', 512),
];
