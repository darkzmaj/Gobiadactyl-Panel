<?php

declare(strict_types=1);

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/** A person's own background and main colour (#rrggbb); null keeps the theme's palette. */
return new class extends Migration
{
    public function up(): void
    {
        Schema::table('gobia_user_profiles', function (Blueprint $table) {
            $table->char('background_color', 7)->nullable()->after('file_editor');
            $table->char('accent_color', 7)->nullable()->after('background_color');
        });
    }

    public function down(): void
    {
        Schema::table('gobia_user_profiles', function (Blueprint $table) {
            $table->dropColumn(['background_color', 'accent_color']);
        });
    }
};
