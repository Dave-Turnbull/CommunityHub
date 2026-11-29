<?php

namespace Tests\Feature\Broadcasting;

use App\Events\UserStateChanged;
use App\Models\Channel;
use App\Models\Conversation;
use App\Models\ConversationParticipant;
use App\Models\Role;
use App\Models\RoleAssignment;
use App\Models\Room;
use App\Models\RoomMember;
use App\Models\User;
use App\Support\Permission;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Event;
use Tests\TestCase;

class UserStateChangedTest extends TestCase
{
    use RefreshDatabase;

    private function memberWithManageRoles(Room $room, int $position = 50): User
    {
        $user = User::factory()->create();
        RoomMember::factory()->for($room)->for($user)->create();

        $role = Role::factory()->for($room)->create(['position' => $position]);
        $role->grant(Permission::ManageRoles);
        $role->grant(Permission::ManageChannels);
        $role->grant(Permission::ManageModChannels);
        $role->grant(Permission::ManageMessages);
        RoleAssignment::factory()->for($role)->for($user)->create();

        return $user;
    }

    private function plainMember(Room $room): User
    {
        $user = User::factory()->create();
        RoomMember::factory()->for($room)->for($user)->create();

        $default = $room->roles()->where('is_default', true)->first();
        if ($default) {
            RoleAssignment::factory()->for($default)->for($user)->create();
        }

        return $user;
    }

    // ── role_changed ─────────────────────────────────────────────────────

    public function test_adding_a_member_to_a_role_broadcasts_role_changed_to_the_target(): void
    {
        Event::fake([UserStateChanged::class]);

        $room = Room::factory()->create();
        $user = $this->memberWithManageRoles($room);
        $target = $this->plainMember($room);
        $role = Role::factory()->for($room)->create(['position' => 10]);

        $this->actingAs($user)->postJson("/api/roles/{$role->id}/members", [
            'user_id' => $target->id,
        ])->assertCreated();

        Event::assertDispatched(UserStateChanged::class, function (UserStateChanged $event) use ($target, $room) {
            return $event->userId === $target->id
                && $event->reason === 'role_changed'
                && $event->roomId === $room->id;
        });
    }

    public function test_removing_a_member_from_a_role_broadcasts_role_changed_to_the_target(): void
    {
        $room = Room::factory()->create();
        $user = $this->memberWithManageRoles($room);
        $target = $this->plainMember($room);
        $role = Role::factory()->for($room)->create(['position' => 10]);
        RoleAssignment::factory()->for($role)->for($target)->create();

        Event::fake([UserStateChanged::class]);

        $this->actingAs($user)->deleteJson("/api/roles/{$role->id}/members/{$target->id}")->assertOk();

        Event::assertDispatched(UserStateChanged::class, function (UserStateChanged $event) use ($target) {
            return $event->userId === $target->id && $event->reason === 'role_changed';
        });
    }

    public function test_updating_a_roles_permissions_broadcasts_role_changed_to_every_assignee(): void
    {
        $room = Room::factory()->create();
        $user = $this->memberWithManageRoles($room);
        $role = Role::factory()->for($room)->create(['position' => 10]);
        $assignee = $this->plainMember($room);
        RoleAssignment::factory()->for($role)->for($assignee)->create();

        Event::fake([UserStateChanged::class]);

        $this->actingAs($user)->patchJson("/api/roles/{$role->id}", [
            'permissions' => ['manage_channels'],
        ])->assertOk();

        Event::assertDispatched(UserStateChanged::class, function (UserStateChanged $event) use ($assignee) {
            return $event->userId === $assignee->id && $event->reason === 'role_changed';
        });
        // The actor also holds a role (their own ManageRoles-granting role), but
        // it was not updated — only $role's assignee should hear about this change.
        Event::assertDispatched(UserStateChanged::class, 1);
    }

    public function test_updating_a_role_without_an_actual_permission_or_category_change_does_not_broadcast(): void
    {
        $room = Room::factory()->create();
        $user = $this->memberWithManageRoles($room);
        $role = Role::factory()->for($room)->create(['position' => 10, 'name' => 'Old']);
        $assignee = $this->plainMember($room);
        RoleAssignment::factory()->for($role)->for($assignee)->create();

        Event::fake([UserStateChanged::class]);

        $this->actingAs($user)->patchJson("/api/roles/{$role->id}", [
            'name' => 'New',
        ])->assertOk();

        Event::assertNotDispatched(UserStateChanged::class);
    }

    public function test_deleting_a_role_broadcasts_role_changed_to_every_former_assignee(): void
    {
        $room = Room::factory()->create();
        $user = $this->memberWithManageRoles($room);
        $target = User::factory()->create();
        RoomMember::factory()->for($room)->for($target)->create();
        $custom = Role::factory()->for($room)->create(['position' => 10]);
        RoleAssignment::factory()->for($custom)->for($target)->create();

        Event::fake([UserStateChanged::class]);

        $this->actingAs($user)->deleteJson("/api/roles/{$custom->id}")->assertOk();

        Event::assertDispatched(UserStateChanged::class, function (UserStateChanged $event) use ($target) {
            return $event->userId === $target->id && $event->reason === 'role_changed';
        });
    }

    public function test_reordering_roles_broadcasts_role_changed_to_every_assignee_of_the_affected_roles(): void
    {
        $room = Room::factory()->create();
        $user = $this->memberWithManageRoles($room, position: 50);
        $actorRole = Role::where('room_id', $room->id)
            ->whereHas('assignments', fn ($q) => $q->where('user_id', $user->id))
            ->firstOrFail();
        $other = Role::factory()->for($room)->create(['position' => 10]);
        $otherAssignee = $this->plainMember($room);
        RoleAssignment::factory()->for($other)->for($otherAssignee)->create();
        $moderator = $room->roles()->where('name', 'Moderator')->firstOrFail();

        Event::fake([UserStateChanged::class]);

        $this->actingAs($user)->patchJson("/api/rooms/{$room->id}/roles/reorder", [
            'role_ids' => [$other->id, $actorRole->id, $moderator->id],
        ])->assertOk();

        Event::assertDispatched(UserStateChanged::class, function (UserStateChanged $event) use ($otherAssignee) {
            return $event->userId === $otherAssignee->id && $event->reason === 'role_changed';
        });
        Event::assertDispatched(UserStateChanged::class, function (UserStateChanged $event) use ($user) {
            return $event->userId === $user->id && $event->reason === 'role_changed';
        });
    }

    public function test_updating_a_global_roles_room_permission_ceiling_broadcasts_role_changed_to_its_assignees(): void
    {
        $owner = User::factory()->create();
        $globalRole = Role::factory()->global()->create(['name' => 'Administrator', 'position' => 100, 'is_system' => true]);
        $globalRole->grant(Permission::Administrator);
        RoleAssignment::factory()->for($globalRole)->for($owner)->create();

        $targetRole = Role::factory()->global()->create(['position' => 5]);
        $assignee = User::factory()->create();
        RoleAssignment::factory()->for($targetRole)->for($assignee)->create();

        Event::fake([UserStateChanged::class]);

        $this->actingAs($owner)->patchJson("/api/settings/roles/{$targetRole->id}/room-ceiling", [
            'has_ceiling' => true,
            'permissions' => [],
        ])->assertOk();

        Event::assertDispatched(UserStateChanged::class, function (UserStateChanged $event) use ($assignee) {
            return $event->userId === $assignee->id && $event->reason === 'role_changed';
        });
    }

    // ── channel_visibility ───────────────────────────────────────────────

    public function test_restricting_a_channels_visibility_broadcasts_channel_visibility_to_every_room_member(): void
    {
        $room = Room::factory()->create();
        $user = $this->memberWithManageRoles($room);
        $user->fresh();
        $actingRole = Role::where('room_id', $room->id)
            ->whereHas('assignments', fn ($q) => $q->where('user_id', $user->id))
            ->firstOrFail();
        $actingRole->grant(Permission::ManageChannelVisibility);
        $other = $this->plainMember($room);
        $channel = Channel::factory()->for($room)->create();
        // Owner (rank INF) and the seeded Moderator role both outrank a
        // default-position room-scoped actor and must be included — see
        // ChannelVisibilityHierarchyTest.
        $ownerRoleId = $room->roles()->where('is_system', true)->where('is_default', false)->first()->id;
        $moderatorRoleId = $room->roles()->where('name', 'Moderator')->first()->id;

        Event::fake([UserStateChanged::class]);

        $this->actingAs($user)->patchJson("/api/channels/{$channel->id}", [
            'visibility_role_ids' => [$actingRole->id, $ownerRoleId, $moderatorRoleId],
        ])->assertOk();

        Event::assertDispatched(UserStateChanged::class, function (UserStateChanged $event) use ($other, $room) {
            return $event->userId === $other->id && $event->reason === 'channel_visibility' && $event->roomId === $room->id;
        });
        Event::assertDispatched(UserStateChanged::class, function (UserStateChanged $event) use ($user) {
            return $event->userId === $user->id && $event->reason === 'channel_visibility';
        });
    }

    public function test_updating_a_channels_other_fields_does_not_broadcast_channel_visibility(): void
    {
        $room = Room::factory()->create();
        $user = $this->memberWithManageRoles($room);
        $channel = Channel::factory()->for($room)->create();

        Event::fake([UserStateChanged::class]);

        $this->actingAs($user)->patchJson("/api/channels/{$channel->id}", [
            'name' => 'renamed-channel',
        ])->assertOk();

        Event::assertNotDispatched(UserStateChanged::class);
    }

    // ── conversation_added ───────────────────────────────────────────────

    private function shareARoom(User ...$users): void
    {
        $room = Room::factory()->create();
        foreach ($users as $user) {
            RoomMember::factory()->for($room)->for($user)->create();
        }
    }

    public function test_starting_a_new_dm_broadcasts_conversation_added_to_the_other_participant(): void
    {
        $alice = User::factory()->create();
        $bob = User::factory()->create();
        $this->shareARoom($alice, $bob);

        Event::fake([UserStateChanged::class]);

        $response = $this->actingAs($alice)->postJson('/api/conversations', [
            'user_ids' => [$bob->id],
            'content'  => 'hey',
        ]);

        $response->assertCreated();
        $conversationId = $response->json('conversation.id');

        Event::assertDispatched(UserStateChanged::class, function (UserStateChanged $event) use ($bob, $conversationId) {
            return $event->userId === $bob->id
                && $event->reason === 'conversation_added'
                && $event->scopeType === 'conversation'
                && $event->scopeId === $conversationId;
        });
        Event::assertNotDispatched(UserStateChanged::class, function (UserStateChanged $event) use ($alice) {
            return $event->userId === $alice->id;
        });
    }

    public function test_reusing_an_existing_dm_does_not_rebroadcast_conversation_added(): void
    {
        $alice = User::factory()->create();
        $bob = User::factory()->create();
        $this->shareARoom($alice, $bob);

        $conversation = Conversation::factory()->create(['type' => 'dm']);
        ConversationParticipant::factory()->for($conversation)->for($alice)->create();
        ConversationParticipant::factory()->for($conversation)->for($bob)->create();

        Event::fake([UserStateChanged::class]);

        $this->actingAs($alice)->postJson('/api/conversations', [
            'user_ids' => [$bob->id],
            'content'  => 'hey again',
        ])->assertCreated();

        Event::assertNotDispatched(UserStateChanged::class);
    }

    public function test_adding_participants_broadcasts_conversation_added_to_new_and_existing_participants_but_not_the_actor(): void
    {
        $alice = User::factory()->create();
        $bob = User::factory()->create();
        $dave = User::factory()->create();
        $this->shareARoom($alice, $bob, $dave);

        $group = Conversation::factory()->create(['type' => 'group']);
        ConversationParticipant::factory()->for($group)->for($alice)->create();
        ConversationParticipant::factory()->for($group)->for($bob)->create();

        Event::fake([UserStateChanged::class]);

        $this->actingAs($alice)->postJson("/api/conversations/{$group->id}/participants", [
            'user_ids' => [$dave->id],
        ])->assertOk();

        Event::assertDispatched(UserStateChanged::class, function (UserStateChanged $event) use ($dave, $group) {
            return $event->userId === $dave->id && $event->reason === 'conversation_added' && $event->scopeId === $group->id;
        });
        Event::assertDispatched(UserStateChanged::class, function (UserStateChanged $event) use ($bob) {
            return $event->userId === $bob->id && $event->reason === 'conversation_added';
        });
        Event::assertNotDispatched(UserStateChanged::class, function (UserStateChanged $event) use ($alice) {
            return $event->userId === $alice->id;
        });
    }

    // ── read ──────────────────────────────────────────────────────────────

    public function test_marking_a_channel_read_broadcasts_read_to_the_acting_user(): void
    {
        $room = Room::factory()->create();
        $channel = Channel::factory()->for($room)->create();
        $user = $this->plainMember($room);

        Event::fake([UserStateChanged::class]);

        $this->actingAs($user)->postJson("/api/channels/{$channel->id}/read")->assertNoContent();

        Event::assertDispatched(UserStateChanged::class, function (UserStateChanged $event) use ($user, $channel, $room) {
            return $event->userId === $user->id
                && $event->reason === 'read'
                && $event->scopeType === 'channel'
                && $event->scopeId === $channel->id
                && $event->roomId === $room->id;
        });
    }

    public function test_marking_a_conversation_read_broadcasts_read_to_the_acting_user(): void
    {
        $conversation = Conversation::factory()->create();
        $user = User::factory()->create();
        ConversationParticipant::factory()->for($conversation)->for($user)->create();

        Event::fake([UserStateChanged::class]);

        $this->actingAs($user)->postJson("/api/conversations/{$conversation->id}/read")->assertNoContent();

        Event::assertDispatched(UserStateChanged::class, function (UserStateChanged $event) use ($user, $conversation) {
            return $event->userId === $user->id
                && $event->reason === 'read'
                && $event->scopeType === 'conversation'
                && $event->scopeId === $conversation->id;
        });
    }
}
