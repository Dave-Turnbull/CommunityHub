<?php

namespace Tests\Feature\Notifications;

use App\Events\NotificationCreated;
use App\Models\Channel;
use App\Models\ChannelRoleVisibility;
use App\Models\Conversation;
use App\Models\ConversationParticipant;
use App\Models\Message;
use App\Models\Role;
use App\Models\RoleAssignment;
use App\Models\Room;
use App\Models\User;
use App\Support\ChannelFocus;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Facades\Event;
use Tests\TestCase;

class MentionTest extends TestCase
{
    use RefreshDatabase;

    protected function setUp(): void
    {
        parent::setUp();
        Cache::flush();
    }

    private function member(Room $room): User
    {
        $user = User::factory()->create();
        $room->addMember($user);

        return $user;
    }

    public function test_mentioning_a_room_member_notifies_them_with_the_room_message_payload_shape(): void
    {
        Event::fake([NotificationCreated::class]);

        $room = Room::factory()->create();
        $channel = Channel::factory()->for($room)->create();
        $sender = $this->member($room);
        $recipient = $this->member($room);

        $this->actingAs($sender)
            ->postJson("/api/channels/{$channel->id}/messages", ['content' => "hey @{$recipient->username} check this out"])
            ->assertCreated();

        $this->assertDatabaseHas('user_notifications', [
            'user_id' => $recipient->id,
            'type'    => 'mention',
        ]);

        Event::assertDispatched(
            NotificationCreated::class,
            fn ($e) => $e->notification->user_id === $recipient->id
                && $e->notification->data['room_id'] === $room->id
                && $e->notification->data['room_name'] === $room->name
                && $e->notification->data['channel_id'] === $channel->id
                && $e->notification->data['channel_name'] === $channel->name
                && $e->notification->data['sender_id'] === $sender->id
                && $e->notification->data['sender_name'] === $sender->display_name
                && array_key_exists('message_id', $e->notification->data)
                && array_key_exists('preview', $e->notification->data)
        );
    }

    public function test_self_mention_does_not_notify(): void
    {
        $room = Room::factory()->create();
        $channel = Channel::factory()->for($room)->create();
        $sender = $this->member($room);

        $this->actingAs($sender)
            ->postJson("/api/channels/{$channel->id}/messages", ['content' => "hey @{$sender->username}"])
            ->assertCreated();

        $this->assertDatabaseMissing('user_notifications', ['type' => 'mention']);
    }

    public function test_mentioning_a_non_member_username_does_not_notify(): void
    {
        $room = Room::factory()->create();
        $channel = Channel::factory()->for($room)->create();
        $sender = $this->member($room);
        $outsider = User::factory()->create();

        $this->actingAs($sender)
            ->postJson("/api/channels/{$channel->id}/messages", ['content' => "hey @{$outsider->username}"])
            ->assertCreated();

        $this->assertDatabaseMissing('user_notifications', ['user_id' => $outsider->id]);
    }

    public function test_a_focused_mentioned_recipient_is_not_notified(): void
    {
        $room = Room::factory()->create();
        $channel = Channel::factory()->for($room)->create();
        $sender = $this->member($room);
        $recipient = $this->member($room);
        ChannelFocus::focus($recipient->id, $channel->id);

        $this->actingAs($sender)
            ->postJson("/api/channels/{$channel->id}/messages", ['content' => "hey @{$recipient->username}"])
            ->assertCreated();

        $this->assertDatabaseMissing('user_notifications', ['user_id' => $recipient->id]);
    }

    public function test_a_mentioned_recipient_is_excluded_from_room_message(): void
    {
        $room = Room::factory()->create();
        $channel = Channel::factory()->for($room)->create();
        $sender = $this->member($room);
        $recipient = $this->member($room);
        \App\Models\NotificationPreference::factory()->for($recipient)->create([
            'category' => 'room_message', 'email' => false, 'in_app' => true,
        ]);

        $this->actingAs($sender)
            ->postJson("/api/channels/{$channel->id}/messages", ['content' => "hey @{$recipient->username}"])
            ->assertCreated();

        $this->assertDatabaseHas('user_notifications', [
            'user_id' => $recipient->id,
            'type'    => 'mention',
        ]);
        $this->assertDatabaseMissing('user_notifications', [
            'user_id' => $recipient->id,
            'type'    => 'room_message',
        ]);
    }

    public function test_a_mentioned_recipient_the_channel_is_invisible_to_is_not_notified_and_still_excluded_from_room_message(): void
    {
        $room = Room::factory()->create();
        $channel = Channel::factory()->for($room)->create();
        $sender = $this->member($room);
        $recipient = $this->member($room);
        \App\Models\NotificationPreference::factory()->for($recipient)->create([
            'category' => 'room_message', 'email' => false, 'in_app' => true,
        ]);

        $restrictedRole = Role::factory()->for($room)->create();
        ChannelRoleVisibility::create(['channel_id' => $channel->id, 'role_id' => $restrictedRole->id]);
        RoleAssignment::factory()->for($restrictedRole)->for($sender)->create();

        $this->actingAs($sender)
            ->postJson("/api/channels/{$channel->id}/messages", ['content' => "hey @{$recipient->username}"])
            ->assertCreated();

        $this->assertDatabaseMissing('user_notifications', ['user_id' => $recipient->id, 'type' => 'mention']);
        $this->assertDatabaseMissing('user_notifications', ['user_id' => $recipient->id, 'type' => 'room_message']);
    }

    public function test_a_comment_mention_skips_the_parent_author(): void
    {
        $room = Room::factory()->create();
        $channel = Channel::factory()->for($room)->create(['settings' => ['comments_enabled' => true]]);
        $parentAuthor = $this->member($room);
        $commenter = $this->member($room);
        $parent = Message::factory()->for($channel)->create(['author_id' => $parentAuthor->id]);

        $this->actingAs($commenter)
            ->postJson("/api/messages/{$parent->id}/comments", ['content' => "thanks @{$parentAuthor->username}"])
            ->assertCreated();

        $this->assertDatabaseMissing('user_notifications', ['user_id' => $parentAuthor->id, 'type' => 'mention']);
        $this->assertDatabaseHas('user_notifications', ['user_id' => $parentAuthor->id, 'type' => 'comment_reply']);
    }

    public function test_at_sign_preceded_by_a_letter_is_not_a_mention(): void
    {
        $room = Room::factory()->create();
        $channel = Channel::factory()->for($room)->create();
        $sender = $this->member($room);
        $recipient = $this->member($room);

        $this->actingAs($sender)
            ->postJson("/api/channels/{$channel->id}/messages", ['content' => "contact me at foo@{$recipient->username}"])
            ->assertCreated();

        $this->assertDatabaseMissing('user_notifications', ['type' => 'mention']);
    }

    public function test_dm_messages_never_fire_mention(): void
    {
        $conversation = Conversation::factory()->create();
        $sender = User::factory()->create();
        ConversationParticipant::factory()->for($conversation)->for($sender)->create();
        $recipient = User::factory()->create();
        ConversationParticipant::factory()->for($conversation)->for($recipient)->create();

        $this->actingAs($sender)
            ->postJson("/api/conversations/{$conversation->id}/messages", ['content' => "hey @{$recipient->username}"])
            ->assertCreated();

        $this->assertDatabaseMissing('user_notifications', ['type' => 'mention']);
    }
}
