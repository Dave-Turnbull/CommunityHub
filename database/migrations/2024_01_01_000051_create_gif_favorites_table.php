<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/**
 * A per-user permanent copy of a chosen GIF's bytes — see
 * App\Models\GifFavorite / App\Services\GifFavoriteService and
 * docs/gif-picker.md's "Favorites" section. `source_provider` is null for a
 * favorite added from a custom-list URL rather than a provider result.
 */
return new class extends Migration
{
    public function up(): void
    {
        Schema::create('gif_favorites', function (Blueprint $table) {
            $table->uuid('id')->primary();
            $table->foreignUuid('user_id')->constrained('users')->cascadeOnDelete();
            $table->string('path');
            $table->string('mime_type');
            $table->unsignedInteger('width')->nullable();
            $table->unsignedInteger('height')->nullable();
            $table->string('source_url', 2048);
            $table->string('source_provider')->nullable();
            $table->string('title')->nullable();
            $table->timestamps();

            $table->index('user_id');
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('gif_favorites');
    }
};
