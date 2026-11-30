<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::table('room_notification_defaults', function (Blueprint $table) {
            $table->dropColumn('email');
        });

        Schema::table('channel_notification_preferences', function (Blueprint $table) {
            $table->dropColumn('email');
        });
    }

    public function down(): void
    {
        Schema::table('room_notification_defaults', function (Blueprint $table) {
            $table->boolean('email')->after('category');
        });

        Schema::table('channel_notification_preferences', function (Blueprint $table) {
            $table->boolean('email')->nullable()->after('category');
        });
    }
};
