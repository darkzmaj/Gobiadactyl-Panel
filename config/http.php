<?php

declare(strict_types=1);

return [
    /*
    |--------------------------------------------------------------------------
    | API Rate Limits
    |--------------------------------------------------------------------------
    |
    | Defines the rate limit for the number of requests per minute that can be
    | executed against both the client and internal (application) APIs over the
    | defined period (by default, 1 minute).
    |
    */
    'rate_limit' => [
        'client_period' => 1,
        // Gobia: 720 (upstream 256). The SPA, file manager and dashboard polling all count here; a person clicking around
        // with a few tabs open hit 256. Login, two-factor, password reset and Access grants keep their own strict limits.
        'client' => (int) env('APP_API_CLIENT_RATELIMIT', 720),

        'application_period' => 1,
        'application' => (int) env('APP_API_APPLICATION_RATELIMIT', 256),

        'admin_period' => 1,
        'admin' => (int) env('APP_API_ADMIN_RATELIMIT', 720),

        // Gobia: websocket credentials per server and minute (upstream 5). Several tabs and reconnects need more.
        'websocket' => (int) env('APP_API_WEBSOCKET_RATELIMIT', 30),
    ],
];
