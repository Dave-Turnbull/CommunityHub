<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::table('room_notification_defaults', function (Blueprint $table) {
            $table->boolean('push')->default(false)->after('in_app');
        });

        Schema::table('channel_notification_preferences', function (Blueprint $table) {
            $table->boolean('push')->nullable()->after('in_app');
        });
    }

    public function down(): void
    {
        Schema::table('room_notification_defaults', function (Blueprint $table) {
            $table->dropColumn('push');
        });

        Schema::table('channel_notification_preferences', function (Blueprint $table) {
            $table->dropColumn('push');
        });
    }
};
