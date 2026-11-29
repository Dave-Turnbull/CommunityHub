<?php

namespace App\Policies;

use App\Models\GifFavorite;
use App\Models\User;

/**
 * A favorite's raw bytes are viewable by any authenticated user — mirrors
 * the avatar serving approach, since a favorite is going to be sent as a
 * message attachment, which then has its own normal visibility rule; the
 * favorite row itself carries no secret. Deletion (owner-only) is enforced
 * inside GifFavoriteService::remove(), not here — see
 * docs/service-layer.md's "authorization lives inside the Service" rule.
 */
class GifFavoritePolicy
{
    public function view(User $user, GifFavorite $favorite): bool
    {
        return true;
    }
}
