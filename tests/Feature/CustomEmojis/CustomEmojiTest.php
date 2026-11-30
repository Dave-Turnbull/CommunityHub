<?php

namespace Tests\Feature\CustomEmojis;

use App\Models\CustomEmoji;
use App\Models\Role;
use App\Models\RoleAssignment;
use App\Models\Room;
use App\Models\RoomMember;
use App\Models\User;
use App\Support\Permission;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Tests\TestCase;

class CustomEmojiTest extends TestCase
{
    use RefreshDatabase;

    private function memberWithPermission(Room $room, ?Permission $permission = null): User
    {
        $user = User::factory()->create();
        RoomMember::factory()->for($room)->for($user)->create();

        if ($permission) {
            $role = Role::factory()->for($room)->create();
            $role->grant($permission);
            RoleAssignment::factory()->for($role)->for($user)->create();
        }

        return $user;
    }

    public function test_a_user_with_manage_emojis_can_create_a_custom_emoji(): void
    {
        $room = Room::factory()->create();
        $manager = $this->memberWithPermission($room, Permission::ManageEmojis);

        $response = $this->actingAs($manager)->postJson("/api/rooms/{$room->id}/emojis", [
            'name'      => 'party_parrot',
            'image_url' => 'https://example.com/parrot.gif',
        ]);

        $response->assertCreated();
        $this->assertDatabaseHas('custom_emojis', [
            'room_id'    => $room->id,
            'name'       => 'party_parrot',
            'image_url'  => 'https://example.com/parrot.gif',
            'created_by' => $manager->id,
        ]);
    }

    public function test_a_user_without_manage_emojis_cannot_create_a_custom_emoji(): void
    {
        $room = Room::factory()->create();
        $plain = $this->memberWithPermission($room);

        $response = $this->actingAs($plain)->postJson("/api/rooms/{$room->id}/emojis", [
            'name'      => 'party_parrot',
            'image_url' => 'https://example.com/parrot.gif',
        ]);

        $response->assertForbidden();
        $this->assertDatabaseMissing('custom_emojis', ['room_id' => $room->id, 'name' => 'party_parrot']);
    }

    public function test_a_user_with_manage_emojis_can_delete_a_custom_emoji(): void
    {
        $room = Room::factory()->create();
        $manager = $this->memberWithPermission($room, Permission::ManageEmojis);
        $emoji = CustomEmoji::factory()->for($room)->create();

        $response = $this->actingAs($manager)->deleteJson("/api/rooms/{$room->id}/emojis/{$emoji->id}");

        $response->assertOk();
        $this->assertDatabaseMissing('custom_emojis', ['id' => $emoji->id]);
    }

    public function test_a_user_without_manage_emojis_cannot_delete_a_custom_emoji(): void
    {
        $room = Room::factory()->create();
        $plain = $this->memberWithPermission($room);
        $emoji = CustomEmoji::factory()->for($room)->create();

        $response = $this->actingAs($plain)->deleteJson("/api/rooms/{$room->id}/emojis/{$emoji->id}");

        $response->assertForbidden();
        $this->assertDatabaseHas('custom_emojis', ['id' => $emoji->id]);
    }

    public function test_name_must_be_lowercase_letters_numbers_and_underscores(): void
    {
        $room = Room::factory()->create();
        $manager = $this->memberWithPermission($room, Permission::ManageEmojis);

        $response = $this->actingAs($manager)->postJson("/api/rooms/{$room->id}/emojis", [
            'name'      => 'Party Parrot!',
            'image_url' => 'https://example.com/parrot.gif',
        ]);

        $response->assertStatus(422);
        $response->assertJsonValidationErrors('name');
    }

    public function test_name_must_be_at_most_32_characters(): void
    {
        $room = Room::factory()->create();
        $manager = $this->memberWithPermission($room, Permission::ManageEmojis);

        $response = $this->actingAs($manager)->postJson("/api/rooms/{$room->id}/emojis", [
            'name'      => str_repeat('a', 33),
            'image_url' => 'https://example.com/parrot.gif',
        ]);

        $response->assertStatus(422);
        $response->assertJsonValidationErrors('name');
    }

    public function test_name_must_be_unique_per_room(): void
    {
        $room = Room::factory()->create();
        $manager = $this->memberWithPermission($room, Permission::ManageEmojis);
        CustomEmoji::factory()->for($room)->create(['name' => 'party_parrot']);

        $response = $this->actingAs($manager)->postJson("/api/rooms/{$room->id}/emojis", [
            'name'      => 'party_parrot',
            'image_url' => 'https://example.com/other.gif',
        ]);

        $response->assertStatus(422);
        $response->assertJsonValidationErrors('name');
    }

    public function test_the_same_name_is_allowed_in_a_different_room(): void
    {
        $roomA = Room::factory()->create();
        $roomB = Room::factory()->create();
        CustomEmoji::factory()->for($roomA)->create(['name' => 'party_parrot']);
        $manager = $this->memberWithPermission($roomB, Permission::ManageEmojis);

        $response = $this->actingAs($manager)->postJson("/api/rooms/{$roomB->id}/emojis", [
            'name'      => 'party_parrot',
            'image_url' => 'https://example.com/parrot.gif',
        ]);

        $response->assertCreated();
    }

    public function test_image_url_must_be_a_valid_http_url(): void
    {
        $room = Room::factory()->create();
        $manager = $this->memberWithPermission($room, Permission::ManageEmojis);

        $response = $this->actingAs($manager)->postJson("/api/rooms/{$room->id}/emojis", [
            'name'      => 'party_parrot',
            'image_url' => 'javascript:alert(1)',
        ]);

        $response->assertStatus(422);
        $response->assertJsonValidationErrors('image_url');
    }

    public function test_image_url_cannot_exceed_2048_characters(): void
    {
        $room = Room::factory()->create();
        $manager = $this->memberWithPermission($room, Permission::ManageEmojis);

        $response = $this->actingAs($manager)->postJson("/api/rooms/{$room->id}/emojis", [
            'name'      => 'party_parrot',
            'image_url' => 'https://example.com/' . str_repeat('a', 2048),
        ]);

        $response->assertStatus(422);
        $response->assertJsonValidationErrors('image_url');
    }

    public function test_name_and_image_url_are_required(): void
    {
        $room = Room::factory()->create();
        $manager = $this->memberWithPermission($room, Permission::ManageEmojis);

        $response = $this->actingAs($manager)->postJson("/api/rooms/{$room->id}/emojis", []);

        $response->assertStatus(422);
        $response->assertJsonValidationErrors(['name', 'image_url']);
    }

    public function test_deleting_an_emoji_from_a_different_room_404s(): void
    {
        $roomA = Room::factory()->create();
        $roomB = Room::factory()->create();
        $manager = $this->memberWithPermission($roomA, Permission::ManageEmojis);
        $emoji = CustomEmoji::factory()->for($roomB)->create();

        $response = $this->actingAs($manager)->deleteJson("/api/rooms/{$roomA->id}/emojis/{$emoji->id}");

        $response->assertNotFound();
        $this->assertDatabaseHas('custom_emojis', ['id' => $emoji->id]);
    }

    public function test_a_guest_cannot_create_a_custom_emoji(): void
    {
        $room = Room::factory()->create();

        $response = $this->postJson("/api/rooms/{$room->id}/emojis", [
            'name'      => 'party_parrot',
            'image_url' => 'https://example.com/parrot.gif',
        ]);

        $response->assertUnauthorized();
    }
}
