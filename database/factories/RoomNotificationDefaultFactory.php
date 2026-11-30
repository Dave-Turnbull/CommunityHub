<?php

namespace Database\Factories;

use App\Models\Room;
use App\Models\RoomNotificationDefault;
use Illuminate\Database\Eloquent\Factories\Factory;

class RoomNotificationDefaultFactory extends Factory
{
    public function definition(): array
    {
        return [
            'room_id'  => Room::factory(),
            'category' => 'room_message',
            'email'    => false,
            'in_app'   => true,
            'push'     => false,
        ];
    }

    public function forCategory(string $category): static
    {
        return $this->state(fn () => ['category' => $category]);
    }
}
