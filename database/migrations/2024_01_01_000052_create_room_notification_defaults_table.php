<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/**
 * Room-level fallback for the two channel-scoped notification categories
 * (room_message, mention) — sits between a user's global
 * NotificationPreference and a per-channel ChannelNotificationSetting
 * override. See docs/notifications.md's "Preferences" resolution chain.
 */
return new class extends Migration
{
    public function up(): void
    {
        Schema::create('room_notification_defaults', function (Blueprint $table) {
            $table->uuid('id')->primary();
            $table->foreignUuid('room_id')->constrained()->cascadeOnDelete();
            $table->string('category', 32);
            $table->boolean('email');
            $table->boolean('in_app');
            $table->timestamps();

            $table->unique(['room_id', 'category']);
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('room_notification_defaults');
    }
};
