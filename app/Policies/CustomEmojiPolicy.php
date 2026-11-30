<?php

namespace App\Policies;

use App\Models\CustomEmoji;
use App\Models\Room;
use App\Models\User;
use App\Support\Permission;
use App\Support\PermissionChecker;

class CustomEmojiPolicy
{
    /**
     * Create an emoji in $room — no CustomEmoji instance exists yet to
     * authorize against, mirroring RolePolicy::create/ChannelPolicy::create.
     */
    public function create(User $user, Room $room): bool
    {
        return PermissionChecker::can($user, Permission::ManageEmojis, $room);
    }

    public function delete(User $user, CustomEmoji $emoji): bool
    {
        return PermissionChecker::can($user, Permission::ManageEmojis, $emoji->room);
    }
}
