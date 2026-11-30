<?php

namespace App\Services;

use App\Models\NotificationPreference;
use App\Models\Room;
use App\Models\RoomNotificationDefault;
use App\Models\User;
use Illuminate\Support\Facades\Gate;

/**
 * A room's default {in_app, push} per room-relevant category — the middle
 * layer between NotificationPreference::DEFAULTS and a member's own global
 * override. See docs/notifications.md's "Preference layers" and
 * RoomPolicy::manageNotificationDefaults. `email` isn't resolved at this
 * layer at all — neither room_message nor mention is in
 * NotificationPreference::EMAIL_SUPPORTED.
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
                'in_app'   => $rows[$category]->in_app ?? null,
                'push'     => $rows[$category]->push ?? null,
            ])
            ->values()
            ->all();
    }

    /**
     * $inApp/$push null means "Default" for that delivery. Both null clears
     * the room's default for this category entirely (back to sparse — no
     * row). A row is all-or-nothing per category once it exists, same as
     * NotificationPreference — setting just one delivery while the other is
     * still Default seeds it from NotificationPreference::DEFAULTS (or
     * whatever was already stored) rather than leaving it null, since the
     * schema has no per-delivery tri-state at this layer.
     */
    public function update(User $actor, Room $room, string $category, ?bool $inApp, ?bool $push): ?RoomNotificationDefault
    {
        Gate::forUser($actor)->authorize('manageNotificationDefaults', $room);

        abort_unless(in_array($category, RoomNotificationDefault::CATEGORIES, true), 422, 'Unknown category.');

        if ($inApp === null && $push === null) {
            RoomNotificationDefault::where('room_id', $room->id)->where('category', $category)->delete();

            return null;
        }

        $existing = RoomNotificationDefault::firstOrNew(['room_id' => $room->id, 'category' => $category]);
        $defaults = NotificationPreference::DEFAULTS[$category];

        $existing->in_app = $inApp ?? $existing->in_app ?? $defaults['in_app'];
        $existing->push = $push ?? $existing->push ?? $defaults['push'];
        $existing->save();

        return $existing;
    }
}
