<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        // Sparse like notification_preferences — a row exists only once a
        // room's ManageRoom holder has set a default for that category. No
        // row means "fall through to NotificationPreference::DEFAULTS" (or
        // to the member's own global override, which outranks this layer
        // anyway — see NotificationPreference::forChannel()).
        Schema::create('room_notification_defaults', function (Blueprint $table) {
            $table->uuid('id')->primary();
            $table->foreignUuid('room_id')->constrained()->cascadeOnDelete();
            $table->string('category');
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
