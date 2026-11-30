<?php

namespace Tests\Feature\Notifications;

use App\Models\Channel;
use App\Models\ChannelNotificationPreference;
use App\Models\NotificationPreference;
use App\Models\Room;
use App\Models\RoomNotificationDefault;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Tests\TestCase;

/**
 * End-to-end: a real channel message going through TextMessageService's
 * notifyOtherRoomMembers, with each layer of the chain actually deciding
 * whether the recipient gets an in-app notification. See
 * docs/notifications.md's "Preference layers".
 */
class NotificationPreferenceLayersTest extends TestCase
{
    use RefreshDatabase;

    private function roomWithChannel(): array
    {
        $room = Room::factory()->create();
        $channel = Channel::factory()->for($room)->create();
        $sender = User::factory()->create();
        $room->addMember($sender);

        return [$room, $channel, $sender];
    }

    private function member(Room $room): User
    {
        $user = User::factory()->create();
        $room->addMember($user);

        return $user;
    }

    public function test_room_message_with_no_rows_anywhere_follows_the_hardcoded_default_off(): void
    {
        [$room, $channel, $sender] = $this->roomWithChannel();
        $recipient = $this->member($room);

        $this->actingAs($sender)
            ->postJson("/api/channels/{$channel->id}/messages", ['content' => 'hello there'])
            ->assertCreated();

        $this->assertDatabaseMissing('user_notifications', ['user_id' => $recipient->id, 'type' => 'room_message']);
    }

    public function test_room_default_on_turns_room_message_on_for_a_member_with_no_rows_of_their_own(): void
    {
        [$room, $channel, $sender] = $this->roomWithChannel();
        $recipient = $this->member($room);

        RoomNotificationDefault::factory()->create([
            'room_id' => $room->id, 'category' => 'room_message', 'email' => false, 'in_app' => true,
        ]);

        $this->actingAs($sender)
            ->postJson("/api/channels/{$channel->id}/messages", ['content' => 'hello there'])
            ->assertCreated();

        $this->assertDatabaseHas('user_notifications', ['user_id' => $recipient->id, 'type' => 'room_message']);
    }

    public function test_room_default_off_suppresses_room_message_for_a_member_with_no_rows_of_their_own(): void
    {
        [$room, $channel, $sender] = $this->roomWithChannel();
        $recipient = $this->member($room);

        RoomNotificationDefault::factory()->create([
            'room_id' => $room->id, 'category' => 'room_message', 'email' => false, 'in_app' => false,
        ]);

        $this->actingAs($sender)
            ->postJson("/api/channels/{$channel->id}/messages", ['content' => 'hello there'])
            ->assertCreated();

        $this->assertDatabaseMissing('user_notifications', ['user_id' => $recipient->id, 'type' => 'room_message']);
    }

    public function test_the_users_own_global_row_beats_a_room_default(): void
    {
        [$room, $channel, $sender] = $this->roomWithChannel();
        $recipient = $this->member($room);

        RoomNotificationDefault::factory()->create([
            'room_id' => $room->id, 'category' => 'room_message', 'email' => false, 'in_app' => false,
        ]);
        NotificationPreference::factory()->for($recipient)->create([
            'category' => 'room_message', 'email' => false, 'in_app' => true,
        ]);

        $this->actingAs($sender)
            ->postJson("/api/channels/{$channel->id}/messages", ['content' => 'hello there'])
            ->assertCreated();

        $this->assertDatabaseHas('user_notifications', ['user_id' => $recipient->id, 'type' => 'room_message']);
    }

    public function test_a_channel_override_off_beats_the_users_own_global_row_on(): void
    {
        [$room, $channel, $sender] = $this->roomWithChannel();
        $recipient = $this->member($room);

        NotificationPreference::factory()->for($recipient)->create([
            'category' => 'room_message', 'email' => false, 'in_app' => true,
        ]);
        ChannelNotificationPreference::factory()->create([
            'user_id' => $recipient->id, 'channel_id' => $channel->id, 'category' => 'room_message',
            'email' => null, 'in_app' => false,
        ]);

        $this->actingAs($sender)
            ->postJson("/api/channels/{$channel->id}/messages", ['content' => 'hello there'])
            ->assertCreated();

        $this->assertDatabaseMissing('user_notifications', ['user_id' => $recipient->id, 'type' => 'room_message']);
    }

    public function test_a_channel_override_on_beats_a_room_default_off(): void
    {
        [$room, $channel, $sender] = $this->roomWithChannel();
        $recipient = $this->member($room);

        RoomNotificationDefault::factory()->create([
            'room_id' => $room->id, 'category' => 'room_message', 'email' => false, 'in_app' => false,
        ]);
        ChannelNotificationPreference::factory()->create([
            'user_id' => $recipient->id, 'channel_id' => $channel->id, 'category' => 'room_message',
            'email' => null, 'in_app' => true,
        ]);

        $this->actingAs($sender)
            ->postJson("/api/channels/{$channel->id}/messages", ['content' => 'hello there'])
            ->assertCreated();

        $this->assertDatabaseHas('user_notifications', ['user_id' => $recipient->id, 'type' => 'room_message']);
    }

    public function test_mention_notification_also_respects_the_chain(): void
    {
        [$room, $channel, $sender] = $this->roomWithChannel();
        $recipient = $this->member($room);

        ChannelNotificationPreference::factory()->create([
            'user_id' => $recipient->id, 'channel_id' => $channel->id, 'category' => 'mention',
            'email' => null, 'in_app' => false,
        ]);

        $this->actingAs($sender)
            ->postJson("/api/channels/{$channel->id}/messages", ['content' => "hey @{$recipient->username}"])
            ->assertCreated();

        $this->assertDatabaseMissing('user_notifications', ['user_id' => $recipient->id, 'type' => 'mention']);
    }
}
