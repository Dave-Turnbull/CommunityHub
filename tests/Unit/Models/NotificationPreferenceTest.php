<?php

namespace Tests\Unit\Models;

use App\Models\Channel;
use App\Models\ChannelNotificationPreference;
use App\Models\NotificationPreference;
use App\Models\Room;
use App\Models\RoomNotificationDefault;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Tests\TestCase;

class NotificationPreferenceTest extends TestCase
{
    use RefreshDatabase;

    public function test_for_returns_the_hardcoded_default_when_no_override_exists(): void
    {
        $user = User::factory()->create();

        $this->assertSame(
            NotificationPreference::DEFAULTS['room_invite'],
            NotificationPreference::for($user->id, 'room_invite')
        );
    }

    public function test_for_returns_the_users_override_when_one_exists(): void
    {
        $user = User::factory()->create();
        NotificationPreference::factory()->for($user)->create([
            'category' => 'room_invite',
            'email'    => false,
            'in_app'   => false,
        ]);

        $this->assertSame(
            ['email' => false, 'in_app' => false],
            NotificationPreference::for($user->id, 'room_invite')
        );
    }

    public function test_an_override_for_one_category_does_not_affect_another(): void
    {
        $user = User::factory()->create();
        NotificationPreference::factory()->for($user)->create([
            'category' => 'room_invite',
            'email'    => false,
            'in_app'   => false,
        ]);

        $this->assertSame(
            NotificationPreference::DEFAULTS['direct_message'],
            NotificationPreference::for($user->id, 'direct_message')
        );
    }

    // ── forChannel() — the channel-aware resolution chain ──────────────

    private function channel(): Channel
    {
        $room = Room::factory()->create();

        return Channel::factory()->for($room)->create();
    }

    public function test_for_channel_falls_back_to_hardcoded_defaults_with_no_rows_anywhere(): void
    {
        $user = User::factory()->create();
        $channel = $this->channel();

        $this->assertSame(
            NotificationPreference::DEFAULTS['room_message'],
            NotificationPreference::forChannel($user->id, 'room_message', $channel)
        );
    }

    public function test_for_channel_uses_the_room_default_over_the_hardcoded_default(): void
    {
        $user = User::factory()->create();
        $channel = $this->channel();

        RoomNotificationDefault::factory()->create([
            'room_id'  => $channel->room_id,
            'category' => 'room_message',
            'email'    => true,
            'in_app'   => true,
        ]);

        $this->assertSame(
            ['email' => true, 'in_app' => true],
            NotificationPreference::forChannel($user->id, 'room_message', $channel)
        );
    }

    public function test_for_channel_uses_the_users_global_row_over_the_room_default(): void
    {
        $user = User::factory()->create();
        $channel = $this->channel();

        RoomNotificationDefault::factory()->create([
            'room_id'  => $channel->room_id,
            'category' => 'room_message',
            'email'    => true,
            'in_app'   => true,
        ]);
        NotificationPreference::factory()->for($user)->create([
            'category' => 'room_message',
            'email'    => false,
            'in_app'   => false,
        ]);

        $this->assertSame(
            ['email' => false, 'in_app' => false],
            NotificationPreference::forChannel($user->id, 'room_message', $channel)
        );
    }

    public function test_for_channel_uses_the_channel_override_over_the_users_global_row(): void
    {
        $user = User::factory()->create();
        $channel = $this->channel();

        NotificationPreference::factory()->for($user)->create([
            'category' => 'room_message',
            'email'    => false,
            'in_app'   => false,
        ]);
        ChannelNotificationPreference::factory()->create([
            'user_id'    => $user->id,
            'channel_id' => $channel->id,
            'category'   => 'room_message',
            'email'      => true,
            'in_app'     => true,
        ]);

        $this->assertSame(
            ['email' => true, 'in_app' => true],
            NotificationPreference::forChannel($user->id, 'room_message', $channel)
        );
    }

    public function test_for_channel_tri_state_nulls_fall_through_to_the_layer_below(): void
    {
        $user = User::factory()->create();
        $channel = $this->channel();

        RoomNotificationDefault::factory()->create([
            'room_id'  => $channel->room_id,
            'category' => 'room_message',
            'email'    => true,
            'in_app'   => true,
        ]);
        // in_app overridden off, email left null — should fall through to
        // the room default's email (true), not the hardcoded default.
        ChannelNotificationPreference::factory()->create([
            'user_id'    => $user->id,
            'channel_id' => $channel->id,
            'category'   => 'room_message',
            'email'      => null,
            'in_app'     => false,
        ]);

        $this->assertSame(
            ['email' => true, 'in_app' => false],
            NotificationPreference::forChannel($user->id, 'room_message', $channel)
        );
    }

    public function test_for_channel_channel_override_for_a_different_channel_does_not_apply(): void
    {
        $user = User::factory()->create();
        $channel = $this->channel();
        $otherChannel = Channel::factory()->for($channel->room)->create();

        ChannelNotificationPreference::factory()->create([
            'user_id'    => $user->id,
            'channel_id' => $otherChannel->id,
            'category'   => 'room_message',
            'email'      => true,
            'in_app'     => true,
        ]);

        $this->assertSame(
            NotificationPreference::DEFAULTS['room_message'],
            NotificationPreference::forChannel($user->id, 'room_message', $channel)
        );
    }

    public function test_for_channel_room_default_for_a_different_room_does_not_apply(): void
    {
        $user = User::factory()->create();
        $channel = $this->channel();

        RoomNotificationDefault::factory()->create([
            'category' => 'room_message',
            'email'    => true,
            'in_app'   => true,
        ]);

        $this->assertSame(
            NotificationPreference::DEFAULTS['room_message'],
            NotificationPreference::forChannel($user->id, 'room_message', $channel)
        );
    }
}
