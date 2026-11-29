<?php

namespace App\Services;

use App\Events\RoomMemberLeft;
use App\Events\RoomUpdated;
use App\Models\Role;
use App\Models\RoleAssignment;
use App\Models\Room;
use App\Models\RoomBan;
use App\Models\RoomMember;
use App\Models\User;
use App\Policies\RoomMemberPolicy;
use Illuminate\Database\Eloquent\Collection;
use Illuminate\Support\Facades\Gate;

/**
 * Kick/ban/leave a room member, per the service-layer convention (docs/
 * service-layer.md): authorization first (RoomMemberPolicy, via Gate), then
 * the operation. Both actions share the same "removing the room's Owner"
 * consequence — see removeMembership()'s owner-transfer handling.
 */
class RoomMembershipService
{
    /** @throws OwnerTransferRequiredException */
    public function kick(Room $room, User $actor, User $target, bool $confirmOwnerTransfer = false): void
    {
        Gate::authorize('kick', [RoomMember::class, $room, $target]);

        $this->removeMembership($room, $actor, $target, $confirmOwnerTransfer);
    }

    /** @throws OwnerTransferRequiredException */
    public function ban(Room $room, User $actor, User $target, bool $confirmOwnerTransfer = false): void
    {
        Gate::authorize('ban', [RoomMember::class, $room, $target]);

        $this->removeMembership($room, $actor, $target, $confirmOwnerTransfer);

        RoomBan::firstOrCreate(
            ['room_id' => $room->id, 'user_id' => $target->id],
            ['banned_by_id' => $actor->id],
        );
    }

    /**
     * Removes exactly what a kick removes (membership + this room's role
     * assignments) and nothing else — no ban, so the user can rejoin via the
     * invite link/code. A room's Owner can't leave: ownership has no
     * standalone transfer path, so the room has to be deleted instead.
     */
    public function leave(Room $room, User $user): void
    {
        abort_unless($room->hasMember($user->id), 403, 'You are not a member of this room.');
        abort_if($room->owner_id === $user->id, 422, 'Transfer ownership or delete the room first.');

        $this->detach($room, $user);
    }

    public function unban(Room $room, User $actor, User $target): void
    {
        Gate::authorize('ban', [RoomMember::class, $room, $target]);

        RoomBan::where('room_id', $room->id)->where('user_id', $target->id)->delete();
    }

    /** @return Collection<int, RoomBan> */
    public function bans(Room $room, User $actor): Collection
    {
        Gate::authorize('viewBans', [RoomMember::class, $room]);

        return RoomBan::where('room_id', $room->id)
            ->with(['user:id,username,display_name,avatar_url', 'bannedBy:id,username,display_name'])
            ->latest()
            ->get();
    }

    /**
     * Removing a room's Owner is only possible for a global Administrator
     * (see Role::effectiveModerationRank — nothing room-scoped ever outranks
     * Owner), and that action necessarily leaves the room without one. Rather
     * than auto-promoting some other member or silently transferring
     * ownership, the acting admin becomes the new Owner themselves — they
     * were the one capable of taking the room's Owner out, so they're the
     * one left holding it, and can hand it off again afterward via the
     * normal room role UI. This requires an explicit
     * confirm_owner_transfer flag rather than happening silently.
     */
    private function removeMembership(Room $room, User $actor, User $target, bool $confirmOwnerTransfer): void
    {
        $ownerRole = $room->roles()->where('is_system', true)->where('is_default', false)->first();
        $targetIsOwner = $ownerRole
            && RoleAssignment::where('role_id', $ownerRole->id)->where('user_id', $target->id)->exists();

        if ($targetIsOwner && ! $confirmOwnerTransfer) {
            throw new OwnerTransferRequiredException();
        }

        if ($targetIsOwner && $confirmOwnerTransfer) {
            $room->update(['owner_id' => $actor->id]);
            RoleAssignment::where('role_id', $ownerRole->id)->where('user_id', $target->id)->delete();
            RoleAssignment::firstOrCreate(['role_id' => $ownerRole->id, 'user_id' => $actor->id]);

            broadcast(new RoomUpdated($room))->toOthers();
        }

        $this->detach($room, $target);
    }

    private function detach(Room $room, User $user): void
    {
        RoleAssignment::whereIn('role_id', $room->roles()->pluck('id'))->where('user_id', $user->id)->delete();
        RoomMember::where('room_id', $room->id)->where('user_id', $user->id)->delete();

        broadcast(new RoomMemberLeft($room->id, $user->id))->toOthers();
    }
}
