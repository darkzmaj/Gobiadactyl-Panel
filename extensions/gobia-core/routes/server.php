<?php

declare(strict_types=1);

use GobiaCore\Http\Controllers\DatabaseTransferController;
use Illuminate\Support\Facades\Route;

// Mounted at /api/client/servers/{server}/extensions/gobia-core, behind the same server access checks as core routes.
// {database} binds like core's database routes (id or hashid); ResourceBelongsToServer 404s a database of another server.
Route::get('/databases/{database}/export', [DatabaseTransferController::class, 'export'])->withoutScopedBindings()->middleware('throttle:6,1')->name('databases.export');
Route::post('/databases/{database}/import', [DatabaseTransferController::class, 'import'])->withoutScopedBindings()->middleware('throttle:3,1')->name('databases.import');
