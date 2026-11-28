<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/**
 * Per-user, per-channel overrides of NotificationPreference, scoped to the
 * two channel-scoped categories (room_message, mention) — see
 * docs/notifications.md's "Preferences" resolution chain.
 */
return new class extends Migration
{
    public function up(): void
    {
        Schema::create('channel_notification_settings', function (Blueprint $table) {
            $table->uuid('id')->primary();
            $table->foreignUuid('user_id')->constrained()->cascadeOnDelete();
            $table->foreignUuid('channel_id')->constrained()->cascadeOnDelete();
            $table->string('category', 32);
            $table->boolean('email');
            $table->boolean('in_app');
            $table->timestamps();

            $table->unique(['user_id', 'channel_id', 'category']);
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('channel_notification_settings');
    }
};
