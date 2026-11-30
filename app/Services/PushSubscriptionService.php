<?php

namespace App\Services;

use App\Models\PushSubscription;
use App\Models\User;

/**
 * Self-service only, no capability check beyond authentication (every call
 * site already only ever operates on $request->user()) — same shape as
 * UserSettingsService. See docs/notifications.md's "Push delivery".
 */
class PushSubscriptionService
{
    /**
     * Upsert on endpoint, re-owning it to $user if it already belongs to
     * someone else — browsers can reassign the same endpoint across logins
     * on a shared/kiosk device, so a re-subscribe must move the row rather
     * than fail.
     *
     * @throws PushNotConfiguredException if VAPID keys aren't set
     */
    public function subscribe(User $user, string $endpoint, string $p256dh, string $auth, ?string $contentEncoding = null): PushSubscription
    {
        throw_unless(config('push.enabled'), PushNotConfiguredException::class);

        return PushSubscription::updateOrCreate(
            ['endpoint' => $endpoint],
            [
                'user_id'          => $user->id,
                'p256dh'           => $p256dh,
                'auth'             => $auth,
                'content_encoding' => $contentEncoding,
            ],
        );
    }

    /** Only deletes the caller's own subscription for that endpoint — never anyone else's. */
    public function unsubscribe(User $user, string $endpoint): void
    {
        PushSubscription::where('user_id', $user->id)->where('endpoint', $endpoint)->delete();
    }
}
