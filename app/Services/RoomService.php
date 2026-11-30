<?php

namespace App\Services;

use App\Events\RoomDeleted;
use App\Events\RoomUpdated;
use App\Models\ChannelPermissionOverride;
use App\Models\Message;
use App\Models\Notification;
use App\Models\Role;
use App\Models\RoleChannelCategory;
use App\Models\Room;
use App\Models\User;
use App\Services\AvatarService;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Gate;

/**
 * Edit/delete a room, per the service-layer convention (docs/service-layer.md):
 * authorization first (RoomPolicy, via Gate), then the operation.
 */
class RoomService
{
    public function __construct(private readonly AvatarService $avatars) {}

    public function update(Room $room, User $actor, array $attributes): Room
    {
        Gate::forUser($actor)->authorize('update', $room);

        $oldIconUrl = $room->icon_url;

        $room->update($attributes);

        broadcast(new RoomUpdated($room))->toOthers();

        if (array_key_exists('icon_url', $attributes)) {
            $this->avatars->cleanupReplaced('room', $room->id, $oldIconUrl, $attributes['icon_url']);
        }

        return $room;
    }

    /**
     * Channels, messages, memberships, roles, bans, invites, ceilings and
     * custom emoji go with the room via database-level cascades, and
     * instance_settings.default_room_id nulls itself. Attachment files,
     * the room's icon avatar, and room-keyed notifications are the things
     * the database can't reach, so they're cleared here first — files before
     * rows, same order as TextMessageService::deleteAttachments.
     */
    public function delete(Room $room, User $actor): void
    {
        Gate::forUser($actor)->authorize('delete', $room);

        $channelIds = $room->channels()->pluck('id');
        $roomId = $room->id;

        Message::withTrashed()
            ->whereIn('channel_id', $channelIds)
            ->whereHas('attachments')
            ->each(fn (Message $message) => TextMessageService::deleteAttachments($message));

        $this->avatars->deleteAllFor('room', $roomId);

        DB::transaction(function () use ($room) {
            Notification::whereIn('type', ['room_message', 'room_invite'])
                ->where('data->room_id', $room->id)
                ->delete();

            $room->delete();
        });

        broadcast(new RoomDeleted($roomId))->toOthers();
    }

    /**
     * Recomputes $room's permission ceiling from its *current* Owner (see
     * Room::reapplyPermissionCeiling), then — unlike every other ceiling
     * edit in this app, which only bounds future grants (see
     * docs/roles-and-permissions.md's "Revocation does not cascade") —
     * cascades: every one of the room's roles, Owner included, has any
     * permission or channel-creation category now outside the new ceiling
     * revoked immediately. No-op cascade when the room ends up unrestricted.
     *
     * A channel_permission_overrides row targeting a permission a role no
     * longer holds at room tier is deleted alongside it — PermissionChecker::
     * canInChannel() reads a role's override *instead of* its room-tier grant
     * when one exists, not as a derivative of it, so an `allowed: true` row
     * would otherwise keep granting a permission the ceiling just revoked.
     */
    public function reapplyCeiling(Room $room, User $actor): array
    {
        Gate::forUser($actor)->authorize('reapplyCeiling', $room);

        DB::transaction(function () use ($room) {
            $room->reapplyPermissionCeiling($room->owner);

            if ($room->permission_ceiling_unrestricted) {
                return;
            }

            $allowedPermissions = $room->permissionCeilings->pluck('permission')->map(fn ($p) => $p->value)->all();
            $allowedCategories = $room->channelCategoryCeilings->pluck('category')->all();

            $room->roles->each(function (Role $role) use ($allowedPermissions, $allowedCategories) {
                $revoked = $role->rolePermissions->reject(
                    fn ($rolePermission) => in_array($rolePermission->permission->value, $allowedPermissions, true)
                );

                foreach ($revoked as $rolePermission) {
                    ChannelPermissionOverride::where('role_id', $role->id)
                        ->where('permission', $rolePermission->permission->value)
                        ->delete();

                    $rolePermission->delete();
                }

                RoleChannelCategory::where('role_id', $role->id)
                    ->whereNotIn('category', $allowedCategories)
                    ->delete();
            });
        });

        $room->refresh()->load(['permissionCeilings', 'channelCategoryCeilings']);

        return [
            'permission_ceiling_unrestricted' => $room->permission_ceiling_unrestricted,
            'permissions' => $room->permission_ceiling_unrestricted
                ? []
                : $room->permissionCeilings->pluck('permission')->map(fn ($p) => $p->value)->all(),
            'channel_categories' => $room->permission_ceiling_unrestricted
                ? []
                : $room->channelCategoryCeilings->pluck('category')->all(),
        ];
    }
}
