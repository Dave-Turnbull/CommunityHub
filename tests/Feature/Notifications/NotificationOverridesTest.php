<?php

namespace Tests\Feature\Notifications;

use App\Models\Channel;
use App\Models\ChannelNotificationSetting;
use App\Models\ChannelRoleVisibility;
use App\Models\NotificationPreference;
use App\Models\Role;
use App\Models\Room;
use App\Models\RoomNotificationDefault;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Tests\TestCase;

class NotificationOverridesTest extends TestCase
{
    use RefreshDatabase;

    private function member(Room $room): User
    {
        $user = User::factory()->create();
        $room->addMember($user);

        return $user;
    }

    // --- Resolution chain --------------------------------------------------

    public function test_channel_override_beats_global_preference_and_room_default(): void
    {
        $room = Room::factory()->create();
        $channel = Channel::factory()->for($room)->create();
        $user = $this->member($room);

        NotificationPreference::factory()->for($user)->create(['category' => 'room_message', 'email' => false, 'in_app' => false]);
        RoomNotificationDefault::factory()->for($room)->create(['category' => 'room_message', 'email' => false, 'in_app' => false]);
        ChannelNotificationSetting::factory()->for($user)->for($channel)->create([
            'category' => 'room_message', 'email' => true, 'in_app' => true,
        ]);

        $this->assertSame(
            ['email' => true, 'in_app' => true],
            NotificationPreference::for($user->id, 'room_message', $channel),
        );
    }

    public function test_room_default_beats_defaults(): void
    {
        $room = Room::factory()->create();
        $channel = Channel::factory()->for($room)->create();
        $user = $this->member($room);

        RoomNotificationDefault::factory()->for($room)->create(['category' => 'room_message', 'email' => true, 'in_app' => true]);

        $this->assertSame(
            ['email' => true, 'in_app' => true],
            NotificationPreference::for($user->id, 'room_message', $channel),
        );
    }

    public function test_global_user_override_beats_room_default(): void
    {
        $room = Room::factory()->create();
        $channel = Channel::factory()->for($room)->create();
        $user = $this->member($room);

        RoomNotificationDefault::factory()->for($room)->create(['category' => 'room_message', 'email' => true, 'in_app' => true]);
        NotificationPreference::factory()->for($user)->create(['category' => 'room_message', 'email' => false, 'in_app' => false]);

        $this->assertSame(
            ['email' => false, 'in_app' => false],
            NotificationPreference::for($user->id, 'room_message', $channel),
        );
    }

    // --- Channel settings API -----------------------------------------------

    public function test_a_member_can_view_and_set_a_channel_override_and_delete_returns_to_inherit(): void
    {
        $room = Room::factory()->create();
        $channel = Channel::factory()->for($room)->create();
        $user = $this->member($room);

        $this->actingAs($user)->getJson("/api/channels/{$channel->id}/notification-settings")
            ->assertOk()
            ->assertJson([
                'overrides' => ['room_message' => null, 'mention' => null],
            ]);

        $put = $this->actingAs($user)->putJson("/api/channels/{$channel->id}/notification-settings", [
            'category' => 'room_message', 'email' => true, 'in_app' => true,
        ]);
        $put->assertOk();
        $put->assertJson(['overrides' => ['room_message' => ['email' => true, 'in_app' => true]]]);

        $this->assertDatabaseHas('channel_notification_settings', [
            'user_id' => $user->id, 'channel_id' => $channel->id, 'category' => 'room_message',
            'email' => true, 'in_app' => true,
        ]);

        $delete = $this->actingAs($user)->deleteJson("/api/channels/{$channel->id}/notification-settings/room_message");
        $delete->assertOk();
        $delete->assertJson(['overrides' => ['room_message' => null]]);

        $this->assertDatabaseMissing('channel_notification_settings', [
            'user_id' => $user->id, 'channel_id' => $channel->id, 'category' => 'room_message',
        ]);
    }

    public function test_an_invalid_category_is_rejected(): void
    {
        $room = Room::factory()->create();
        $channel = Channel::factory()->for($room)->create();
        $user = $this->member($room);

        $this->actingAs($user)->putJson("/api/channels/{$channel->id}/notification-settings", [
            'category' => 'direct_message', 'email' => true, 'in_app' => true,
        ])->assertUnprocessable();
    }

    public function test_a_non_member_cannot_view_or_set_channel_settings(): void
    {
        $room = Room::factory()->create();
        $channel = Channel::factory()->for($room)->create();
        $outsider = User::factory()->create();

        $this->actingAs($outsider)->getJson("/api/channels/{$channel->id}/notification-settings")->assertForbidden();
        $this->actingAs($outsider)->putJson("/api/channels/{$channel->id}/notification-settings", [
            'category' => 'room_message', 'email' => true, 'in_app' => true,
        ])->assertForbidden();
    }

    public function test_a_member_without_channel_visibility_is_forbidden(): void
    {
        $room = Room::factory()->create();
        $channel = Channel::factory()->for($room)->create();
        $user = $this->member($room);

        $restrictedRole = Role::factory()->for($room)->create();
        ChannelRoleVisibility::create(['channel_id' => $channel->id, 'role_id' => $restrictedRole->id]);
        // $user holds no role granting visibility into this restricted channel.

        $this->actingAs($user)->getJson("/api/channels/{$channel->id}/notification-settings")->assertForbidden();
    }

    // --- Room defaults API ---------------------------------------------------

    public function test_a_room_owner_can_view_and_set_room_defaults_and_delete_returns_to_inherit(): void
    {
        $owner = User::factory()->create();
        $room = Room::factory()->create(['owner_id' => $owner->id]);
        $room->addMember($owner, asOwner: true);

        $this->actingAs($owner)->getJson("/api/rooms/{$room->id}/notification-defaults")
            ->assertOk()
            ->assertJson(['defaults' => ['room_message' => null, 'mention' => null]]);

        $put = $this->actingAs($owner)->putJson("/api/rooms/{$room->id}/notification-defaults", [
            'category' => 'mention', 'email' => true, 'in_app' => true,
        ]);
        $put->assertOk();
        $put->assertJson(['defaults' => ['mention' => ['email' => true, 'in_app' => true]]]);

        $this->assertDatabaseHas('room_notification_defaults', [
            'room_id' => $room->id, 'category' => 'mention', 'email' => true, 'in_app' => true,
        ]);

        $delete = $this->actingAs($owner)->deleteJson("/api/rooms/{$room->id}/notification-defaults/mention");
        $delete->assertOk();
        $delete->assertJson(['defaults' => ['mention' => null]]);

        $this->assertDatabaseMissing('room_notification_defaults', ['room_id' => $room->id, 'category' => 'mention']);
    }

    public function test_room_defaults_endpoints_require_manage_room(): void
    {
        $room = Room::factory()->create();
        $member = $this->member($room);

        $this->actingAs($member)->getJson("/api/rooms/{$room->id}/notification-defaults")->assertForbidden();
        $this->actingAs($member)->putJson("/api/rooms/{$room->id}/notification-defaults", [
            'category' => 'mention', 'email' => true, 'in_app' => true,
        ])->assertForbidden();
        $this->actingAs($member)->deleteJson("/api/rooms/{$room->id}/notification-defaults/mention")->assertForbidden();
    }

    // --- End-to-end: resolved preference actually gates notification creation -----

    public function test_room_message_notification_respects_a_channel_override_enabling_it(): void
    {
        $room = Room::factory()->create();
        $channel = Channel::factory()->for($room)->create();
        $sender = $this->member($room);
        $recipient = $this->member($room);

        // global default for room_message is in_app => false
        ChannelNotificationSetting::factory()->for($recipient)->for($channel)->create([
            'category' => 'room_message', 'email' => false, 'in_app' => true,
        ]);

        $this->actingAs($sender)
            ->postJson("/api/channels/{$channel->id}/messages", ['content' => 'hello there'])
            ->assertCreated();

        $this->assertDatabaseHas('user_notifications', ['user_id' => $recipient->id, 'type' => 'room_message']);
    }

    public function test_mention_notification_respects_a_channel_override_disabling_it(): void
    {
        $room = Room::factory()->create();
        $channel = Channel::factory()->for($room)->create();
        $sender = $this->member($room);
        $recipient = $this->member($room);

        // global default for mention is in_app => true
        ChannelNotificationSetting::factory()->for($recipient)->for($channel)->create([
            'category' => 'mention', 'email' => false, 'in_app' => false,
        ]);

        $this->actingAs($sender)
            ->postJson("/api/channels/{$channel->id}/messages", ['content' => "hey @{$recipient->username}"])
            ->assertCreated();

        $this->assertDatabaseMissing('user_notifications', ['user_id' => $recipient->id, 'type' => 'mention']);
    }

    public function test_room_message_notification_respects_a_room_default_enabling_it(): void
    {
        $room = Room::factory()->create();
        $channel = Channel::factory()->for($room)->create();
        $sender = $this->member($room);
        $recipient = $this->member($room);

        RoomNotificationDefault::factory()->for($room)->create(['category' => 'room_message', 'email' => false, 'in_app' => true]);

        $this->actingAs($sender)
            ->postJson("/api/channels/{$channel->id}/messages", ['content' => 'hello there'])
            ->assertCreated();

        $this->assertDatabaseHas('user_notifications', ['user_id' => $recipient->id, 'type' => 'room_message']);
    }
}
