<?php

namespace Tests\Feature\Broadcasting;

use App\Events\ChannelActivity;
use App\Events\ConversationActivity;
use App\Models\Channel;
use App\Models\ChannelRoleVisibility;
use App\Models\Conversation;
use App\Models\ConversationParticipant;
use App\Models\Message;
use App\Models\Role;
use App\Models\RoleAssignment;
use App\Models\Room;
use App\Models\RoomMember;
use App\Models\User;
use App\Support\Permission;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Event;
use Tests\TestCase;

/**
 * ChannelActivity/ConversationActivity let sidebars bump unread badges live
 * without subscribing to every scope's own channel. Both only fire for a
 * top-level send (never a comment), matching ReadMarkerService's
 * channelUnreadCounts/conversationUnreadCounts, which exclude comments
 * (parent_message_id not null) from the count entirely — see
 * docs/unread-counts.md's "What counts as unread".
 */
class ActivityEventsTest extends TestCase
{
    use RefreshDatabase;

    private function member(Room $room): User
    {
        $user = User::factory()->create();
        $room->addMember($user);

        return $user;
    }

    private function participant(Conversation $conversation): User
    {
        $user = User::factory()->create();
        ConversationParticipant::factory()->for($conversation)->for($user)->create();

        return $user;
    }

    public function test_sending_a_channel_message_fires_channel_activity(): void
    {
        Event::fake([ChannelActivity::class]);

        $room = Room::factory()->create();
        $channel = Channel::factory()->for($room)->create();
        $user = $this->member($room);

        $this->actingAs($user)
            ->postJson("/api/channels/{$channel->id}/messages", ['content' => 'Hello!'])
            ->assertCreated();

        Event::assertDispatched(ChannelActivity::class, fn ($e) => $e->roomId === $room->id && $e->channelId === $channel->id);
    }

    public function test_posting_a_comment_does_not_fire_channel_activity(): void
    {
        Event::fake([ChannelActivity::class]);

        $room = Room::factory()->create();
        Role::seedDefaultsForRoom($room);
        $channel = Channel::factory()->for($room)->create([
            'settings' => ['comments_enabled' => true],
        ]);
        $user = $this->member($room);
        $post = Message::factory()->for($channel)->create();

        $this->actingAs($user)
            ->postJson("/api/messages/{$post->id}/comments", ['content' => 'nice!'])
            ->assertCreated();

        Event::assertNotDispatched(ChannelActivity::class);
    }

    public function test_sending_a_conversation_message_fires_conversation_activity_to_other_participants_only(): void
    {
        Event::fake([ConversationActivity::class]);

        $conversation = Conversation::factory()->create();
        $sender = $this->participant($conversation);
        $otherParticipant = $this->participant($conversation);

        $this->actingAs($sender)
            ->postJson("/api/conversations/{$conversation->id}/messages", ['content' => 'Hey!'])
            ->assertCreated();

        Event::assertDispatched(ConversationActivity::class, fn ($e) => $e->userId === $otherParticipant->id && $e->conversationId === $conversation->id);
        Event::assertNotDispatched(ConversationActivity::class, fn ($e) => $e->userId === $sender->id);
    }

    public function test_editing_a_conversation_message_does_not_fire_conversation_activity(): void
    {
        Event::fake([ConversationActivity::class]);

        $conversation = Conversation::factory()->create();
        $user = $this->participant($conversation);
        $this->participant($conversation);
        $message = Message::factory()->inConversation()->create([
            'conversation_id' => $conversation->id,
            'author_id'       => $user->id,
        ]);

        $this->actingAs($user)
            ->patchJson("/api/messages/{$message->id}", ['content' => 'edited'])
            ->assertOk();

        Event::assertNotDispatched(ConversationActivity::class);
    }

    public function test_editing_a_channel_message_does_not_fire_channel_activity(): void
    {
        Event::fake([ChannelActivity::class]);

        $room = Room::factory()->create();
        $channel = Channel::factory()->for($room)->create();
        $user = $this->member($room);
        $message = Message::factory()->for($channel)->create(['author_id' => $user->id]);

        $this->actingAs($user)
            ->patchJson("/api/messages/{$message->id}", ['content' => 'edited'])
            ->assertOk();

        Event::assertNotDispatched(ChannelActivity::class);
    }

    private function memberWithRole(Room $room, ?Permission $permission = null): array
    {
        $user = User::factory()->create();
        RoomMember::factory()->for($room)->for($user)->create();

        $role = Role::factory()->for($room)->create();
        if ($permission) {
            $role->grant($permission);
        }
        RoleAssignment::factory()->for($role)->for($user)->create();

        return [$user, $role];
    }

    public function test_sending_in_an_unrestricted_channel_fires_one_room_wide_channel_activity(): void
    {
        Event::fake([ChannelActivity::class]);

        $room = Room::factory()->create();
        $channel = Channel::factory()->for($room)->create();
        [$sender] = $this->memberWithRole($room, Permission::SendMessages);
        $this->memberWithRole($room);

        $this->actingAs($sender)
            ->postJson("/api/channels/{$channel->id}/messages", ['content' => 'Hello!'])
            ->assertCreated();

        Event::assertDispatched(ChannelActivity::class, fn ($e) => $e->roomId === $room->id
            && $e->channelId === $channel->id
            && $e->targetUserId === null);
        Event::assertDispatchedTimes(ChannelActivity::class, 1);
    }

    public function test_sending_in_a_restricted_channel_fires_channel_activity_only_to_visible_members(): void
    {
        Event::fake([ChannelActivity::class]);

        $room = Room::factory()->create();
        $channel = Channel::factory()->for($room)->create();
        [$sender, $senderRole] = $this->memberWithRole($room, Permission::SendMessages);
        [$visibleUser] = $this->memberWithRole($room);
        [$hiddenUser] = $this->memberWithRole($room);

        $this->restrictTo($channel, $senderRole);
        ChannelRoleVisibility::create(['channel_id' => $channel->id, 'role_id' => $this->roleFor($visibleUser, $room)->id]);

        $this->actingAs($sender)
            ->postJson("/api/channels/{$channel->id}/messages", ['content' => 'Hello!'])
            ->assertCreated();

        Event::assertDispatched(ChannelActivity::class, fn ($e) => $e->targetUserId === $visibleUser->id
            && $e->roomId === $room->id
            && $e->channelId === $channel->id);
        Event::assertNotDispatched(ChannelActivity::class, fn ($e) => $e->targetUserId === $hiddenUser->id);
        Event::assertNotDispatched(ChannelActivity::class, fn ($e) => $e->targetUserId === null);
        Event::assertNotDispatched(ChannelActivity::class, fn ($e) => $e->targetUserId === $sender->id);
    }

    private function restrictTo(Channel $channel, Role $role): void
    {
        ChannelRoleVisibility::create(['channel_id' => $channel->id, 'role_id' => $role->id]);
    }

    private function roleFor(User $user, Room $room): Role
    {
        return RoleAssignment::where('user_id', $user->id)
            ->whereHas('role', fn ($q) => $q->where('room_id', $room->id))
            ->first()
            ->role;
    }
}
