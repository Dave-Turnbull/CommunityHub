<?php

namespace Database\Factories;

use App\Models\User;
use Illuminate\Database\Eloquent\Factories\Factory;

class GifCustomUrlFactory extends Factory
{
    public function definition(): array
    {
        return [
            'user_id'  => User::factory(),
            'url'      => 'https://example.com/' . $this->faker->uuid() . '.gif',
            'position' => 0,
        ];
    }
}
