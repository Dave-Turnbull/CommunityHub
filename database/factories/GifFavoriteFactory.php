<?php

namespace Database\Factories;

use App\Models\User;
use Illuminate\Database\Eloquent\Factories\Factory;

class GifFavoriteFactory extends Factory
{
    public function definition(): array
    {
        return [
            'user_id'         => User::factory(),
            'path'            => 'gif-favorites/' . $this->faker->uuid() . '.gif',
            'mime_type'       => 'image/gif',
            'width'           => 480,
            'height'          => 270,
            'source_url'      => 'https://media.giphy.com/' . $this->faker->uuid() . '.gif',
            'source_provider' => 'giphy',
            'title'           => $this->faker->words(2, true),
        ];
    }
}
