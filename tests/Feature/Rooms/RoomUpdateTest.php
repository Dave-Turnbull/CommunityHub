<?php

namespace Tests\Feature\Rooms;

class RoomUpdateTest extends RoomSettingsTestCase
{
    public function test_a_manage_room_holder_can_rename_the_room(): void
    {
        [$room] = $this->roomWithOwner();
        $mod = $this->manageRoomMember($room);

        $response = $this->actingAs($mod)->patchJson("/api/rooms/{$room->id}", [
            'name' => 'Renamed',
        ]);

        $response->assertOk()->assertJson([
            'id'   => $room->id,
            'name' => 'Renamed',
        ]);
        $this->assertDatabaseHas('rooms', ['id' => $room->id, 'name' => 'Renamed']);
    }

    public function test_icon_url_is_not_accepted_through_the_update_endpoint(): void
    {
        [$room, $owner] = $this->roomWithOwner();
        $room->update(['icon_url' => 'https://example.com/icon.png']);

        $response = $this->actingAs($owner)->patchJson("/api/rooms/{$room->id}", [
            'icon_url' => 'https://evil.example.com/pwn.png',
        ]);

        $response->assertOk();
        $this->assertSame('https://example.com/icon.png', $room->fresh()->icon_url);
    }

    public function test_the_owner_can_rename_the_room(): void
    {
        [$room, $owner] = $this->roomWithOwner();

        $this->actingAs($owner)->patchJson("/api/rooms/{$room->id}", ['name' => 'Owner Renamed'])->assertOk();

        $this->assertSame('Owner Renamed', $room->fresh()->name);
    }

    public function test_a_plain_member_cannot_edit_the_room(): void
    {
        [$room] = $this->roomWithOwner();
        $member = $this->plainMember($room);
        $original = $room->name;

        $this->actingAs($member)->patchJson("/api/rooms/{$room->id}", ['name' => 'Nope'])->assertForbidden();

        $this->assertSame($original, $room->fresh()->name);
    }

    public function test_a_non_member_cannot_edit_the_room(): void
    {
        [$room] = $this->roomWithOwner();
        $stranger = \App\Models\User::factory()->create();

        $this->actingAs($stranger)->patchJson("/api/rooms/{$room->id}", ['name' => 'Nope'])->assertForbidden();
    }

    public function test_validation_rejects_a_blank_name_and_an_overlong_name(): void
    {
        [$room, $owner] = $this->roomWithOwner();

        $this->actingAs($owner)->patchJson("/api/rooms/{$room->id}", ['name' => ''])
            ->assertStatus(422)->assertJsonValidationErrors('name');
        $this->actingAs($owner)->patchJson("/api/rooms/{$room->id}", ['name' => str_repeat('a', 101)])
            ->assertStatus(422)->assertJsonValidationErrors('name');
    }

    public function test_a_guest_is_rejected(): void
    {
        [$room] = $this->roomWithOwner();

        $this->patchJson("/api/rooms/{$room->id}", ['name' => 'x'])->assertUnauthorized();
    }
}
