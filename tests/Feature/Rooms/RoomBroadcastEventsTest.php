<?php

namespace Tests\Feature\Rooms;

use App\Events\ChannelsReordered;
use App\Events\RoomDeleted;
use App\Events\RoomMemberJoined;
use App\Events\RoomMemberLeft;
use App\Events\RoomUpdated;
use App\Models\Channel;
use App\Models\Room;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\Event;
use Illuminate\Support\Facades\Storage;
use Tests\TestCase;

class RoomBroadcastEventsTest extends TestCase
{
    use RefreshDatabase;

    public function test_joining_a_room_broadcasts_room_member_joined(): void
    {
        Event::fake([RoomMemberJoined::class]);

        $room = Room::factory()->create(['invite_code' => 'abc12345']);
        $user = User::factory()->create();

        $room->addMember($user);

        Event::assertDispatched(RoomMemberJoined::class, function ($e) use ($room, $user) {
            return $e->member->room_id === $room->id
                && $e->member->user_id === $user->id;
        });
    }

    public function test_kicking_a_member_broadcasts_room_member_left(): void
    {
        Event::fake([RoomMemberLeft::class]);

        [$room, , $mod] = $this->roomWithOwnerAndMod();
        $target = User::factory()->create();
        $room->addMember($target);

        $this->actingAs($mod)->deleteJson("/api/rooms/{$room->id}/members/{$target->id}")->assertOk();

        Event::assertDispatched(RoomMemberLeft::class, fn ($e) => $e->roomId === $room->id && $e->userId === $target->id);
    }

    public function test_leaving_a_room_broadcasts_room_member_left(): void
    {
        Event::fake([RoomMemberLeft::class]);

        $owner = User::factory()->create();
        $room = Room::factory()->create(['owner_id' => $owner->id]);
        $room->addMember($owner, asOwner: true);
        $member = User::factory()->create();
        $room->addMember($member);

        $this->actingAs($member)->postJson("/api/rooms/{$room->id}/leave")->assertOk();

        Event::assertDispatched(RoomMemberLeft::class, fn ($e) => $e->roomId === $room->id && $e->userId === $member->id);
    }

    public function test_updating_a_room_broadcasts_room_updated(): void
    {
        Event::fake([RoomUpdated::class]);

        $owner = User::factory()->create();
        $room = Room::factory()->create(['owner_id' => $owner->id]);
        $room->addMember($owner, asOwner: true);

        $this->actingAs($owner)->patchJson("/api/rooms/{$room->id}", ['name' => 'Renamed'])->assertOk();

        Event::assertDispatched(RoomUpdated::class, fn ($e) => $e->room->id === $room->id);
    }

    public function test_uploading_a_room_icon_broadcasts_room_updated(): void
    {
        Event::fake([RoomUpdated::class]);
        Storage::fake('local');

        $owner = User::factory()->create();
        $room = Room::factory()->create(['owner_id' => $owner->id]);
        $room->addMember($owner, asOwner: true);

        $this->actingAs($owner)->postJson('/api/avatars', [
            'purpose'   => 'room',
            'target_id' => $room->id,
            'file'      => UploadedFile::fake()->image('icon.png', 600, 600),
        ])->assertCreated();

        Event::assertDispatched(RoomUpdated::class, fn ($e) => $e->room->id === $room->id);
    }

    public function test_deleting_a_room_broadcasts_room_deleted(): void
    {
        Event::fake([RoomDeleted::class]);

        $owner = User::factory()->create();
        $room = Room::factory()->create(['owner_id' => $owner->id]);
        $room->addMember($owner, asOwner: true);
        $roomId = $room->id;

        $this->actingAs($owner)->deleteJson("/api/rooms/{$room->id}")->assertOk();

        Event::assertDispatched(RoomDeleted::class, fn ($e) => $e->roomId === $roomId);
    }

    public function test_room_deleted_broadcast_fires_only_after_the_room_is_actually_deleted(): void
    {
        $owner = User::factory()->create();
        $room = Room::factory()->create(['owner_id' => $owner->id]);
        $room->addMember($owner, asOwner: true);
        $roomId = $room->id;

        $sawRoomStillPresentAtBroadcastTime = null;
        Event::listen(RoomDeleted::class, function () use ($roomId, &$sawRoomStillPresentAtBroadcastTime) {
            $sawRoomStillPresentAtBroadcastTime = Room::query()->whereKey($roomId)->exists();
        });

        $this->actingAs($owner)->deleteJson("/api/rooms/{$room->id}")->assertOk();

        $this->assertFalse(
            $sawRoomStillPresentAtBroadcastTime,
            'RoomDeleted must broadcast only after the room row is actually gone, not before the delete transaction runs.'
        );
    }

    public function test_reordering_channels_broadcasts_channels_reordered(): void
    {
        Event::fake([ChannelsReordered::class]);

        $owner = User::factory()->create();
        $room = Room::factory()->create(['owner_id' => $owner->id]);
        $room->addMember($owner, asOwner: true);
        $first = Channel::factory()->for($room)->create(['type' => 'text', 'position' => 0]);
        $second = Channel::factory()->for($room)->create(['type' => 'text', 'position' => 1]);

        $this->actingAs($owner)->patchJson("/api/rooms/{$room->id}/channels/reorder", [
            'channel_ids' => [$second->id, $first->id],
        ])->assertOk();

        Event::assertDispatched(ChannelsReordered::class, function ($e) use ($room, $second, $first) {
            return $e->roomId === $room->id
                && $e->order === [
                    ['id' => $second->id, 'position' => 0],
                    ['id' => $first->id, 'position' => 1],
                ];
        });
    }

    private function roomWithOwnerAndMod(): array
    {
        $owner = User::factory()->create();
        $room = Room::factory()->create(['owner_id' => $owner->id]);
        $room->addMember($owner, asOwner: true);

        $mod = User::factory()->create();
        $room->addMember($mod);
        $role = \App\Models\Role::factory()->for($room)->create(['position' => 90]);
        $role->grant(\App\Support\Permission::ManageMembers);
        \App\Models\RoleAssignment::factory()->for($role)->for($mod)->create();

        return [$room, $owner, $mod];
    }
}
