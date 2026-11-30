<?php

namespace Tests\Feature\Rooms;

use App\Models\ChannelPermissionOverride;
use App\Models\Role;
use App\Models\RoleAssignment;
use App\Models\RoleRoomPermissionCeiling;
use App\Models\Room;
use App\Models\User;
use App\Support\Permission;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Tests\TestCase;

/**
 * POST /api/rooms/{room}/reapply-ceiling — Room::reapplyPermissionCeiling(),
 * sourced from the room's current Owner, with cascading revocation (unlike
 * every other ceiling edit — see docs/roles-and-permissions.md's "Room
 * permission ceilings" and "Revocation does not cascade").
 */
class RoomReapplyCeilingTest extends TestCase
{
    use RefreshDatabase;

    private function restrictedOwnerRoom(): array
    {
        $owner = User::factory()->create();
        RoleAssignment::where('user_id', $owner->id)->delete();

        $restricted = Role::factory()->global()->create(['has_room_permission_ceiling' => true]);
        $restricted->grant(Permission::CreateRoom);
        RoleAssignment::factory()->for($restricted)->for($owner)->create();
        RoleRoomPermissionCeiling::create(['role_id' => $restricted->id, 'permission' => Permission::ManageChannels->value]);
        RoleRoomPermissionCeiling::create(['role_id' => $restricted->id, 'permission' => Permission::ManageMembers->value]);

        $room = Room::factory()->create(['owner_id' => $owner->id]);
        $room->addMember($owner, asOwner: true);

        return [$room, $owner, $restricted];
    }

    public function test_the_owner_may_reapply_the_ceiling(): void
    {
        [$room, $owner] = $this->restrictedOwnerRoom();

        $response = $this->actingAs($owner)->postJson("/api/rooms/{$room->id}/reapply-ceiling");

        $response->assertOk();
    }

    public function test_a_global_administrator_in_a_role_management_sense_may_reapply_the_ceiling(): void
    {
        [$room] = $this->restrictedOwnerRoom();

        $admin = User::factory()->create();
        $adminRole = Role::factory()->global()->create();
        $adminRole->grant(Permission::ManageRoles);
        RoleAssignment::factory()->for($adminRole)->for($admin)->create();

        $response = $this->actingAs($admin)->postJson("/api/rooms/{$room->id}/reapply-ceiling");

        $response->assertOk();
    }

    public function test_an_ordinary_member_may_not_reapply_the_ceiling(): void
    {
        [$room] = $this->restrictedOwnerRoom();

        $member = User::factory()->create();
        $room->addMember($member);

        $response = $this->actingAs($member)->postJson("/api/rooms/{$room->id}/reapply-ceiling");

        $response->assertForbidden();
    }

    public function test_reapplying_recaps_a_restricted_rooms_ceiling_and_revokes_over_ceiling_grants(): void
    {
        [$room, $owner, $restricted] = $this->restrictedOwnerRoom();

        // Widen the room's ceiling beyond what the owner's global role now
        // allows, and grant a room role (including Owner) something outside
        // the owner's current capacity, simulating drift since creation.
        $ownerRole = $room->roles()->where('is_system', true)->where('is_default', false)->firstOrFail();
        $ownerRole->grant(Permission::BanMembers);
        $ownerRole->grant(Permission::ManageChannelVisibility);
        $channel = $room->channels()->first() ?? \App\Models\Channel::factory()->for($room)->create(['type' => 'text']);
        ChannelPermissionOverride::create([
            'channel_id' => $channel->id,
            'role_id'    => $ownerRole->id,
            'permission' => Permission::ManageChannelVisibility->value,
            'allowed'    => true,
        ]);

        $response = $this->actingAs($owner)->postJson("/api/rooms/{$room->id}/reapply-ceiling");

        $response->assertOk()->assertJson([
            'permission_ceiling_unrestricted' => false,
        ]);

        $room->refresh();
        $this->assertEqualsCanonicalizing(
            [Permission::ManageChannels->value, Permission::ManageMembers->value],
            $room->permissionCeilings->pluck('permission')->map(fn ($p) => $p->value)->all()
        );

        $ownerRole->refresh();
        $this->assertFalse($ownerRole->hasPermission(Permission::BanMembers));
        $this->assertEqualsCanonicalizing(
            [Permission::ManageChannels->value, Permission::ManageMembers->value],
            $ownerRole->rolePermissions->pluck('permission')->map(fn ($p) => $p->value)->all()
        );

        $this->assertDatabaseMissing('channel_permission_overrides', [
            'role_id'    => $ownerRole->id,
            'permission' => Permission::ManageChannelVisibility->value,
        ]);
    }

    public function test_reapplying_from_an_unrestricted_owner_makes_the_room_unrestricted_and_revokes_nothing(): void
    {
        [$room, $owner, $restricted] = $this->restrictedOwnerRoom();

        $ownerRole = $room->roles()->where('is_system', true)->where('is_default', false)->firstOrFail();
        $this->assertEqualsCanonicalizing(
            [Permission::ManageChannels->value, Permission::ManageMembers->value],
            $ownerRole->rolePermissions->pluck('permission')->map(fn ($p) => $p->value)->all()
        );

        // Owner later also picks up the (unrestricted-by-default) global
        // Member role — see Role::seedGlobalDefaults — which is now enough
        // on its own to make the room unrestricted, same "any unrestricted
        // global role wins" rule snapshotPermissionCeiling() uses at
        // creation.
        $globalMember = Role::where('room_id', null)->where('is_default', true)->firstOrFail();
        RoleAssignment::firstOrCreate(['role_id' => $globalMember->id, 'user_id' => $owner->id]);

        $response = $this->actingAs($owner)->postJson("/api/rooms/{$room->id}/reapply-ceiling");

        $response->assertOk()->assertJson([
            'permission_ceiling_unrestricted' => true,
            'permissions'                     => [],
            'channel_categories'              => [],
        ]);

        $room->refresh();
        $this->assertTrue($room->permission_ceiling_unrestricted);
        $this->assertCount(0, $room->permissionCeilings);

        // No-op cascade — becoming unrestricted revokes nothing already granted.
        $ownerRole->refresh();
        $this->assertEqualsCanonicalizing(
            [Permission::ManageChannels->value, Permission::ManageMembers->value],
            $ownerRole->rolePermissions->pluck('permission')->map(fn ($p) => $p->value)->all()
        );
    }

    public function test_the_ceiling_row_replacement_is_exact(): void
    {
        [$room, $owner, $restricted] = $this->restrictedOwnerRoom();

        // Change the owner's ceiling capacity between creation and reapply.
        RoleRoomPermissionCeiling::where('role_id', $restricted->id)->delete();
        RoleRoomPermissionCeiling::create(['role_id' => $restricted->id, 'permission' => Permission::PostAnnouncements->value]);

        $this->actingAs($owner)->postJson("/api/rooms/{$room->id}/reapply-ceiling")->assertOk();

        $room->refresh();
        $this->assertSame(
            [Permission::PostAnnouncements->value],
            $room->permissionCeilings->pluck('permission')->map(fn ($p) => $p->value)->all()
        );
    }
}
