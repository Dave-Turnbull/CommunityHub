<?php

namespace Tests\Feature\Notifications;

use App\Models\Channel;
use App\Models\ChannelNotificationPreference;
use App\Models\ChannelRoleVisibility;
use App\Models\Role;
use App\Models\Room;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Tests\TestCase;

class ChannelNotificationPreferenceTest extends TestCase
{
    use RefreshDatabase;

    private function channelWithMember(): array
    {
        $room = Room::factory()->create();
        $channel = Channel::factory()->for($room)->create();
        $user = User::factory()->create();
        $room->addMember($user);

        return [$channel, $user];
    }

    public function test_a_member_can_list_their_own_effective_channel_preferences(): void
    {
        [$channel, $user] = $this->channelWithMember();

        $response = $this->actingAs($user)->getJson("/api/channels/{$channel->id}/notification-preferences");

        $response->assertOk();
        $response->assertJsonFragment(['category' => 'room_message', 'email' => null, 'in_app' => null, 'push' => null]);
        $response->assertJsonFragment(['category' => 'mention', 'email' => null, 'in_app' => null, 'push' => null]);
    }

    public function test_any_member_can_set_their_own_channel_push_preference(): void
    {
        [$channel, $user] = $this->channelWithMember();

        $response = $this->actingAs($user)->putJson("/api/channels/{$channel->id}/notification-preferences", [
            'category' => 'room_message',
            'email'    => null,
            'in_app'   => null,
            'push'     => true,
        ]);

        $response->assertOk();
        $this->assertDatabaseHas('channel_notification_preferences', [
            'user_id'    => $user->id,
            'channel_id' => $channel->id,
            'category'   => 'room_message',
            'email'      => null,
            'in_app'     => null,
            'push'       => true,
        ]);
    }

    public function test_a_non_member_cannot_list_channel_preferences(): void
    {
        [$channel] = $this->channelWithMember();
        $outsider = User::factory()->create();

        $this->actingAs($outsider)->getJson("/api/channels/{$channel->id}/notification-preferences")->assertForbidden();
    }

    public function test_any_member_can_set_their_own_channel_preference(): void
    {
        [$channel, $user] = $this->channelWithMember();

        $response = $this->actingAs($user)->putJson("/api/channels/{$channel->id}/notification-preferences", [
            'category' => 'room_message',
            'email'    => true,
            'in_app'   => false,
        ]);

        $response->assertOk();
        $this->assertDatabaseHas('channel_notification_preferences', [
            'user_id'    => $user->id,
            'channel_id' => $channel->id,
            'category'   => 'room_message',
            'email'      => true,
            'in_app'     => false,
        ]);
    }

    public function test_a_user_can_set_only_one_delivery_leaving_the_other_null(): void
    {
        [$channel, $user] = $this->channelWithMember();

        $this->actingAs($user)->putJson("/api/channels/{$channel->id}/notification-preferences", [
            'category' => 'mention',
            'email'    => null,
            'in_app'   => true,
        ])->assertOk();

        $this->assertDatabaseHas('channel_notification_preferences', [
            'user_id'    => $user->id,
            'channel_id' => $channel->id,
            'category'   => 'mention',
            'email'      => null,
            'in_app'     => true,
        ]);
    }

    public function test_setting_all_three_deliveries_to_default_clears_the_row(): void
    {
        [$channel, $user] = $this->channelWithMember();
        ChannelNotificationPreference::factory()->create([
            'user_id' => $user->id, 'channel_id' => $channel->id, 'category' => 'room_message',
        ]);

        $this->actingAs($user)->putJson("/api/channels/{$channel->id}/notification-preferences", [
            'category' => 'room_message',
            'email'    => null,
            'in_app'   => null,
            'push'     => null,
        ])->assertOk();

        $this->assertDatabaseMissing('channel_notification_preferences', [
            'user_id' => $user->id, 'channel_id' => $channel->id, 'category' => 'room_message',
        ]);
    }

    public function test_setting_only_push_keeps_the_row_with_other_deliveries_null(): void
    {
        [$channel, $user] = $this->channelWithMember();

        $this->actingAs($user)->putJson("/api/channels/{$channel->id}/notification-preferences", [
            'category' => 'room_message',
            'email'    => null,
            'in_app'   => null,
            'push'     => false,
        ])->assertOk();

        $this->assertDatabaseHas('channel_notification_preferences', [
            'user_id' => $user->id, 'channel_id' => $channel->id, 'category' => 'room_message',
            'email' => null, 'in_app' => null, 'push' => false,
        ]);
    }

    public function test_a_user_cannot_set_preferences_for_a_channel_they_cannot_see(): void
    {
        $room = Room::factory()->create();
        $channel = Channel::factory()->for($room)->create();
        $user = User::factory()->create();
        $room->addMember($user);

        $restrictedRole = Role::factory()->for($room)->create(['position' => 10]);
        ChannelRoleVisibility::create(['channel_id' => $channel->id, 'role_id' => $restrictedRole->id]);

        $this->actingAs($user)->putJson("/api/channels/{$channel->id}/notification-preferences", [
            'category' => 'room_message', 'email' => true, 'in_app' => true,
        ])->assertForbidden();
    }

    public function test_an_unknown_category_is_rejected(): void
    {
        [$channel, $user] = $this->channelWithMember();

        $this->actingAs($user)->putJson("/api/channels/{$channel->id}/notification-preferences", [
            'category' => 'direct_message',
            'email'    => true,
            'in_app'   => true,
        ])->assertUnprocessable();
    }

    public function test_a_guest_cannot_view_or_update_channel_preferences(): void
    {
        [$channel] = $this->channelWithMember();

        $this->getJson("/api/channels/{$channel->id}/notification-preferences")->assertUnauthorized();
        $this->putJson("/api/channels/{$channel->id}/notification-preferences", [
            'category' => 'room_message', 'email' => true, 'in_app' => true,
        ])->assertUnauthorized();
    }
}
