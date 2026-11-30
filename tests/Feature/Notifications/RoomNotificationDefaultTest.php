<?php

namespace Tests\Feature\Notifications;

use App\Models\Role;
use App\Models\RoleAssignment;
use App\Models\Room;
use App\Models\RoomNotificationDefault;
use App\Models\User;
use App\Support\Permission;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Tests\TestCase;

class RoomNotificationDefaultTest extends TestCase
{
    use RefreshDatabase;

    private function roomWithOwner(): array
    {
        $owner = User::factory()->create();
        $room = Room::factory()->create(['owner_id' => $owner->id]);
        $room->addMember($owner, asOwner: true);

        return [$room, $owner];
    }

    private function plainMember(Room $room): User
    {
        $user = User::factory()->create();
        $room->addMember($user);

        return $user;
    }

    private function manageRoomMember(Room $room): User
    {
        $user = $this->plainMember($room);
        $role = Role::factory()->for($room)->create(['position' => 50]);
        $role->grant(Permission::ManageRoom);
        RoleAssignment::factory()->for($role)->for($user)->create();

        return $user;
    }

    public function test_a_room_member_can_list_the_effective_room_defaults(): void
    {
        [$room, $owner] = $this->roomWithOwner();

        $response = $this->actingAs($owner)->getJson("/api/rooms/{$room->id}/notification-defaults");

        $response->assertOk();
        $response->assertJsonFragment(['category' => 'room_message', 'email' => null, 'in_app' => null, 'push' => null]);
        $response->assertJsonFragment(['category' => 'mention', 'email' => null, 'in_app' => null, 'push' => null]);
    }

    public function test_manage_room_holder_can_set_a_room_defaults_push(): void
    {
        [$room, $owner] = $this->roomWithOwner();

        $response = $this->actingAs($owner)->putJson("/api/rooms/{$room->id}/notification-defaults", [
            'category' => 'room_message',
            'email'    => true,
            'in_app'   => true,
            'push'     => true,
        ]);

        $response->assertOk();
        $this->assertDatabaseHas('room_notification_defaults', [
            'room_id'  => $room->id,
            'category' => 'room_message',
            'email'    => true,
            'in_app'   => true,
            'push'     => true,
        ]);
    }

    public function test_a_non_member_cannot_list_room_defaults(): void
    {
        [$room] = $this->roomWithOwner();
        $outsider = User::factory()->create();

        $this->actingAs($outsider)->getJson("/api/rooms/{$room->id}/notification-defaults")->assertForbidden();
    }

    public function test_manage_room_holder_can_set_a_room_default(): void
    {
        [$room, $owner] = $this->roomWithOwner();

        $response = $this->actingAs($owner)->putJson("/api/rooms/{$room->id}/notification-defaults", [
            'category' => 'room_message',
            'email'    => true,
            'in_app'   => true,
        ]);

        $response->assertOk();
        $this->assertDatabaseHas('room_notification_defaults', [
            'room_id'  => $room->id,
            'category' => 'room_message',
            'email'    => true,
            'in_app'   => true,
        ]);
    }

    public function test_a_plain_member_without_manage_room_cannot_set_a_room_default(): void
    {
        [$room] = $this->roomWithOwner();
        $member = $this->plainMember($room);

        $this->actingAs($member)->putJson("/api/rooms/{$room->id}/notification-defaults", [
            'category' => 'room_message',
            'email'    => true,
            'in_app'   => true,
        ])->assertForbidden();
    }

    public function test_a_room_role_granted_manage_room_can_set_a_room_default(): void
    {
        [$room] = $this->roomWithOwner();
        $manager = $this->manageRoomMember($room);

        $this->actingAs($manager)->putJson("/api/rooms/{$room->id}/notification-defaults", [
            'category' => 'mention',
            'email'    => false,
            'in_app'   => true,
        ])->assertOk();

        $this->assertDatabaseHas('room_notification_defaults', [
            'room_id' => $room->id, 'category' => 'mention', 'email' => false, 'in_app' => true,
        ]);
    }

    public function test_setting_one_delivery_while_the_other_is_default_seeds_it_from_the_hardcoded_default(): void
    {
        [$room, $owner] = $this->roomWithOwner();

        $this->actingAs($owner)->putJson("/api/rooms/{$room->id}/notification-defaults", [
            'category' => 'mention',
            'email'    => null,
            'in_app'   => false,
        ])->assertOk();

        $this->assertDatabaseHas('room_notification_defaults', [
            'room_id'  => $room->id,
            'category' => 'mention',
            'email'    => false, // mention's DEFAULTS email is false
            'in_app'   => false,
        ]);
    }

    public function test_setting_all_three_deliveries_to_default_clears_the_row(): void
    {
        [$room, $owner] = $this->roomWithOwner();
        RoomNotificationDefault::factory()->create(['room_id' => $room->id, 'category' => 'room_message']);

        $this->actingAs($owner)->putJson("/api/rooms/{$room->id}/notification-defaults", [
            'category' => 'room_message',
            'email'    => null,
            'in_app'   => null,
            'push'     => null,
        ])->assertOk();

        $this->assertDatabaseMissing('room_notification_defaults', ['room_id' => $room->id, 'category' => 'room_message']);
    }

    public function test_setting_only_push_to_default_keeps_the_row(): void
    {
        [$room, $owner] = $this->roomWithOwner();
        RoomNotificationDefault::factory()->create([
            'room_id' => $room->id, 'category' => 'room_message', 'email' => true, 'in_app' => true, 'push' => true,
        ]);

        $this->actingAs($owner)->putJson("/api/rooms/{$room->id}/notification-defaults", [
            'category' => 'room_message',
            'email'    => true,
            'in_app'   => true,
            'push'     => null,
        ])->assertOk();

        $this->assertDatabaseHas('room_notification_defaults', [
            'room_id' => $room->id, 'category' => 'room_message', 'email' => true, 'in_app' => true,
        ]);
    }

    public function test_an_unknown_category_is_rejected(): void
    {
        [$room, $owner] = $this->roomWithOwner();

        $this->actingAs($owner)->putJson("/api/rooms/{$room->id}/notification-defaults", [
            'category' => 'direct_message',
            'email'    => true,
            'in_app'   => true,
        ])->assertUnprocessable();
    }

    public function test_a_guest_cannot_view_or_update_room_defaults(): void
    {
        [$room] = $this->roomWithOwner();

        $this->getJson("/api/rooms/{$room->id}/notification-defaults")->assertUnauthorized();
        $this->putJson("/api/rooms/{$room->id}/notification-defaults", [
            'category' => 'room_message', 'email' => true, 'in_app' => true,
        ])->assertUnauthorized();
    }
}
