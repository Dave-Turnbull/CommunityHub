<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/**
 * Per-user cap on saved GIF favorites, instance-wide — see
 * App\Models\InstanceSetting / App\Services\GifFavoriteService. 0 disables
 * favorites outright. Defaulted at the DB layer (rather than only in
 * InstanceSetting::current()'s lazy-seed array) so the single existing row
 * on an already-migrated instance also gets a sane value instead of null.
 */
return new class extends Migration
{
    public function up(): void
    {
        Schema::table('instance_settings', function (Blueprint $table) {
            $table->unsignedSmallInteger('max_gif_favorites')->default(50);
        });
    }

    public function down(): void
    {
        Schema::table('instance_settings', function (Blueprint $table) {
            $table->dropColumn('max_gif_favorites');
        });
    }
};
