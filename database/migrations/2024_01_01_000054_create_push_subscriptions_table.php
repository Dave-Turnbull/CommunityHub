<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('push_subscriptions', function (Blueprint $table) {
            $table->uuid('id')->primary();
            $table->foreignUuid('user_id')->constrained()->cascadeOnDelete();
            // Unique, not user-scoped — a browser can reassign the same
            // endpoint to a different user (e.g. a shared/kiosk device
            // logging in as someone else), so a new subscribe for an
            // existing endpoint re-owns the row rather than erroring.
            $table->text('endpoint')->unique();
            $table->string('p256dh');
            $table->string('auth');
            $table->string('content_encoding')->nullable();
            $table->timestamps();
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('push_subscriptions');
    }
};
