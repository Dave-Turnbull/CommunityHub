<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/**
 * A per-user custom GIF list — URLs only, nothing fetched or stored server
 * side (the browser renders each URL directly). See App\Models\GifCustomUrl
 * and docs/gif-picker.md's "Custom lists" section.
 */
return new class extends Migration
{
    public function up(): void
    {
        Schema::create('gif_custom_urls', function (Blueprint $table) {
            $table->uuid('id')->primary();
            $table->foreignUuid('user_id')->constrained('users')->cascadeOnDelete();
            $table->string('url', 2048);
            $table->integer('position')->default(0);
            $table->timestamps();

            $table->index('user_id');
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('gif_custom_urls');
    }
};
