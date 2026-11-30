<?php

namespace App\Services;

use App\Models\NotificationPreference;
use App\Models\Room;
use App\Models\RoomNotificationDefault;
use App\Models\User;
use Illuminate\Support\Facades\Gate;

/**
 * A room's default {email, in_app} per room-relevant category — the middle
 * layer between NotificationPreference::DEFAULTS and a member's own global
 * override. See docs/notifications.md's "Preference layers" and
 * RoomPolicy::manageNotificationDefaults.
 */
class RoomNotificationDefaultsService
{
    /** Readable by any room member — authorization lives here, not the controller. */
    public function list(User $user, Room $room): array
    {
        abort_unless($room->hasMember($user->id), 403);

        $rows = RoomNotificationDefault::where('room_id', $room->id)->get()->keyBy('category');

        return collect(RoomNotificationDefault::CATEGORIES)
            ->map(fn ($category) => [
                'category' => $category,
                'email'    => $rows[$category]->email ?? null,
                'in_app'   => $rows[$category]->in_app ?? null,
                'push'     => $rows[$category]->push ?? null,
            ])
            ->values()
            ->all();
    }

    /**
     * $email/$inApp/$push null means "Default" for that delivery. All three
     * null clears the room's default for this category entirely (back to
     * sparse — no row). A row is all-or-nothing per category once it
     * exists, same as NotificationPreference — setting just one delivery
     * while the others are still Default seeds them from
     * NotificationPreference::DEFAULTS (or whatever was already stored)
     * rather than leaving them null, since the schema has no per-delivery
     * tri-state at this layer.
     */
    public function update(User $actor, Room $room, string $category, ?bool $email, ?bool $inApp, ?bool $push): ?RoomNotificationDefault
    {
        Gate::forUser($actor)->authorize('manageNotificationDefaults', $room);

        abort_unless(in_array($category, RoomNotificationDefault::CATEGORIES, true), 422, 'Unknown category.');

        if ($email === null && $inApp === null && $push === null) {
            RoomNotificationDefault::where('room_id', $room->id)->where('category', $category)->delete();

            return null;
        }

        $existing = RoomNotificationDefault::firstOrNew(['room_id' => $room->id, 'category' => $category]);
        $defaults = NotificationPreference::DEFAULTS[$category];

        $existing->email = $email ?? $existing->email ?? $defaults['email'];
        $existing->in_app = $inApp ?? $existing->in_app ?? $defaults['in_app'];
        $existing->push = $push ?? $existing->push ?? $defaults['push'];
        $existing->save();

        return $existing;
    }
}
