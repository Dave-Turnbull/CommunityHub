<?php

namespace Database\Factories;

use App\Models\Channel;
use App\Models\ChannelNotificationPreference;
use App\Models\User;
use Illuminate\Database\Eloquent\Factories\Factory;

class ChannelNotificationPreferenceFactory extends Factory
{
    public function definition(): array
    {
        return [
            'user_id'    => User::factory(),
            'channel_id' => Channel::factory(),
            'category'   => 'room_message',
            'email'      => null,
            'in_app'     => null,
            'push'       => null,
        ];
    }

    public function forCategory(string $category): static
    {
        return $this->state(fn () => ['category' => $category]);
    }
}
