<?php

namespace Database\Factories;

use App\Models\User;
use Illuminate\Database\Eloquent\Factories\Factory;
use Illuminate\Support\Str;

class PushSubscriptionFactory extends Factory
{
    public function definition(): array
    {
        return [
            'user_id'          => User::factory(),
            'endpoint'         => 'https://push.example.com/'.Str::random(32),
            'p256dh'           => Str::random(87),
            'auth'             => Str::random(22),
            'content_encoding' => 'aesgcm',
        ];
    }
}
