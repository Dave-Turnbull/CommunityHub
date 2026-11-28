<?php

namespace Database\Factories;

use App\Models\Channel;
use App\Models\User;
use Illuminate\Database\Eloquent\Factories\Factory;

class ChannelNotificationSettingFactory extends Factory
{
    public function definition(): array
    {
        return [
            'user_id'    => User::factory(),
            'channel_id' => Channel::factory(),
            'category'   => 'room_message',
            'email'      => false,
            'in_app'     => true,
        ];
    }
}
