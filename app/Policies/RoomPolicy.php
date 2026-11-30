<?php

namespace App\Policies;

use App\Models\Room;
use App\Models\User;
use App\Support\Permission;
use App\Support\PermissionChecker;

class RoomPolicy
{
    /**
     * Whether $user can invite people into $room. Membership remains
     * sufficient (unchanged, non-breaking) — any member could always invite,
     * and nothing in this change narrows that. InviteMembers is added as an
     * explicit override so instance-wide/room staff who hold it can invite
     * even into a room they haven't joined. Split from ManageMembers (which
     * now means "kick" only) — see Permission::InviteMembers's docblock.
     */
    public function invite(User $user, Room $room): bool
    {
        return $room->hasMember($user->id) || PermissionChecker::can($user, Permission::InviteMembers, $room);
    }

    /**
     * Whether $user may create a new room — see Web\RoomController. Room
     * creation had no gate at all before CreateRoom existed; granted to the
     * global Member role by default (see Role::seedGlobalDefaults) so
     * ordinary users keep the ability they already have today.
     */
    public function create(User $user): bool
    {
        return PermissionChecker::can($user, Permission::CreateRoom, null);
    }

    public function update(User $user, Room $room): bool
    {
        return PermissionChecker::can($user, Permission::ManageRoom, $room);
    }

    /**
     * Whether $user may set this room's notification defaults (see
     * RoomNotificationDefault, docs/notifications.md's "Preference
     * layers") — same ManageRoom gate as update(), kept as its own method
     * (mirroring invite()'s split from create()) since a future role could
     * plausibly delegate "manage notification defaults" independently of
     * full room edit rights.
     */
    public function manageNotificationDefaults(User $user, Room $room): bool
    {
        return PermissionChecker::can($user, Permission::ManageRoom, $room);
    }

    /** Owner only — deliberately not ManageRoom or global Administrator, since deletion is irreversible. */
    public function delete(User $user, Room $room): bool
    {
        return $room->owner_id === $user->id;
    }

    /**
     * Whether $user may reapply $room's Owner's current server-role ceiling
     * onto the room (see Room::reapplyPermissionCeiling/RoomService::
     * reapplyCeiling) — the room's current Owner, or a server admin in the
     * same sense RolePolicy::manage/create uses for global role management
     * (ManageRoles at the global tier). Deliberately not ManageRoom, which
     * is a per-room grant and not evidence of server-wide staff status.
     */
    public function reapplyCeiling(User $user, Room $room): bool
    {
        return $room->owner_id === $user->id || PermissionChecker::can($user, Permission::ManageRoles, null);
    }
}
