<?php

namespace App\Services;

use App\Exceptions\UserFacingException;
use App\Models\GifCustomUrl;
use App\Models\User;

/**
 * A user's custom GIF list — URLs only, nothing fetched or stored
 * server-side (see docs/gif-picker.md's "Custom lists"). Self-service only,
 * no capability check beyond authentication/ownership — same shape as
 * UserSettingsService (docs/service-layer.md).
 */
class GifCustomUrlService
{
    private const MAX_PER_USER = 200;

    public function add(User $user, string $url): GifCustomUrl
    {
        $count = GifCustomUrl::where('user_id', $user->id)->count();
        if ($count >= self::MAX_PER_USER) {
            throw new UserFacingException('You have reached the limit of saved GIF URLs.');
        }

        $position = (int) GifCustomUrl::where('user_id', $user->id)->max('position');

        return GifCustomUrl::create([
            'user_id'  => $user->id,
            'url'      => $url,
            'position' => $position + 1,
        ]);
    }

    public function remove(User $user, GifCustomUrl $entry): void
    {
        abort_unless($entry->user_id === $user->id, 403);

        $entry->delete();
    }
}
