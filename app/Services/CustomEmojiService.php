<?php

namespace App\Services;

use App\Models\CustomEmoji;
use App\Models\Room;
use App\Models\User;
use App\Support\Permission;
use App\Support\PermissionChecker;

/**
 * A room's custom emoji set — see docs/roles-and-permissions.md's
 * ManageEmojis entry. No read method: the room's emojis are already
 * eager-loaded as part of the channel page props
 * (Web\ChannelController::show's custom_emojis), so this only covers the
 * write surface.
 */
class CustomEmojiService
{
    public function store(User $actor, Room $room, array $validated): CustomEmoji
    {
        abort_unless(PermissionChecker::can($actor, Permission::ManageEmojis, $room), 403);

        return CustomEmoji::create([
            'room_id'    => $room->id,
            'name'       => $validated['name'],
            'image_url'  => $validated['image_url'],
            'created_by' => $actor->id,
        ]);
    }

    public function destroy(User $actor, CustomEmoji $emoji): void
    {
        abort_unless(PermissionChecker::can($actor, Permission::ManageEmojis, $emoji->room), 403);

        $emoji->delete();
    }
}
