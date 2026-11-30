<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        // Unlike notification_preferences/room_notification_defaults, email
        // and in_app are nullable INDEPENDENTLY — this is the one layer with
        // a real per-delivery tri-state: null means "inherit from the layer
        // below" (the user's own global row, then the room default, then
        // NotificationPreference::DEFAULTS), true/false overrides just that
        // one delivery. See NotificationPreference::forChannel().
        Schema::create('channel_notification_preferences', function (Blueprint $table) {
            $table->uuid('id')->primary();
            $table->foreignUuid('user_id')->constrained()->cascadeOnDelete();
            $table->foreignUuid('channel_id')->constrained()->cascadeOnDelete();
            $table->string('category');
            $table->boolean('email')->nullable();
            $table->boolean('in_app')->nullable();
            $table->timestamps();

            $table->unique(['user_id', 'channel_id', 'category']);
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('channel_notification_preferences');
    }
};
