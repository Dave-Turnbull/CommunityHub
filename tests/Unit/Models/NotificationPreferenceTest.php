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
            ['email' => false, 'in_app' => false, 'push' => false],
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

    public function test_for_forces_email_false_for_a_category_not_email_supported_even_when_stored_true(): void
    {
        $user = User::factory()->create();
        // Directly force a bad stored row (bypassing the write-path guard) to
        // prove the read path clamps it too.
        NotificationPreference::factory()->for($user)->create([
            'category' => 'room_message',
            'email'    => true,
            'in_app'   => true,
        ]);

        $this->assertFalse(NotificationPreference::for($user->id, 'room_message')['email']);
    }

    public function test_for_leaves_room_invites_email_untouched(): void
    {
        $user = User::factory()->create();

        $this->assertTrue(NotificationPreference::for($user->id, 'room_invite')['email']);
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
            'in_app'   => true,
        ]);

        $this->assertSame(
            ['email' => false, 'in_app' => true, 'push' => false],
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
            'in_app'   => true,
        ]);
        NotificationPreference::factory()->for($user)->create([
            'category' => 'room_message',
            'email'    => false,
            'in_app'   => false,
        ]);

        $this->assertSame(
            ['email' => false, 'in_app' => false, 'push' => false],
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
            'in_app'     => true,
        ]);

        $this->assertSame(
            ['email' => false, 'in_app' => true, 'push' => false],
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
            'in_app'   => true,
        ]);
        // in_app overridden off, push left null — should fall through to
        // the room default's push (false), not block in_app being applied.
        ChannelNotificationPreference::factory()->create([
            'user_id'    => $user->id,
            'channel_id' => $channel->id,
            'category'   => 'room_message',
            'in_app'     => false,
            'push'       => null,
        ]);

        $this->assertSame(
            ['email' => false, 'in_app' => false, 'push' => false],
            NotificationPreference::forChannel($user->id, 'room_message', $channel)
        );
    }

    public function test_for_channel_room_default_push_flows_through(): void
    {
        $user = User::factory()->create();
        $channel = $this->channel();

        RoomNotificationDefault::factory()->create([
            'room_id'  => $channel->room_id,
            'category' => 'room_message',
            'in_app'   => false,
            'push'     => true,
        ]);

        $this->assertSame(
            ['email' => false, 'in_app' => false, 'push' => true],
            NotificationPreference::forChannel($user->id, 'room_message', $channel)
        );
    }

    public function test_for_channel_users_global_push_overrides_room_default_push(): void
    {
        $user = User::factory()->create();
        $channel = $this->channel();

        RoomNotificationDefault::factory()->create([
            'room_id'  => $channel->room_id,
            'category' => 'room_message',
            'in_app'   => false,
            'push'     => true,
        ]);
        NotificationPreference::factory()->for($user)->create([
            'category' => 'room_message',
            'email'    => false,
            'in_app'   => false,
            'push'     => false,
        ]);

        $this->assertSame(
            ['email' => false, 'in_app' => false, 'push' => false],
            NotificationPreference::forChannel($user->id, 'room_message', $channel)
        );
    }

    public function test_for_channel_non_null_channel_override_push_wins(): void
    {
        $user = User::factory()->create();
        $channel = $this->channel();

        NotificationPreference::factory()->for($user)->create([
            'category' => 'room_message',
            'email'    => false,
            'in_app'   => false,
            'push'     => false,
        ]);
        ChannelNotificationPreference::factory()->create([
            'user_id'    => $user->id,
            'channel_id' => $channel->id,
            'category'   => 'room_message',
            'in_app'     => null,
            'push'       => true,
        ]);

        $this->assertSame(
            ['email' => false, 'in_app' => false, 'push' => true],
            NotificationPreference::forChannel($user->id, 'room_message', $channel)
        );
    }

    public function test_for_channel_null_channel_override_push_falls_through(): void
    {
        $user = User::factory()->create();
        $channel = $this->channel();

        NotificationPreference::factory()->for($user)->create([
            'category' => 'room_message',
            'email'    => false,
            'in_app'   => false,
            'push'     => true,
        ]);
        ChannelNotificationPreference::factory()->create([
            'user_id'    => $user->id,
            'channel_id' => $channel->id,
            'category'   => 'room_message',
            'in_app'     => true,
            'push'       => null,
        ]);

        $this->assertSame(
            ['email' => false, 'in_app' => true, 'push' => true],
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
            'in_app'   => true,
        ]);

        $this->assertSame(
            NotificationPreference::DEFAULTS['room_message'],
            NotificationPreference::forChannel($user->id, 'room_message', $channel)
        );
    }

    // ── forChannelMany() — the batched resolver ─────────────────────────

    public function test_for_channel_many_resolves_each_user_independently_through_every_layer(): void
    {
        $channel = $this->channel();

        $channelOverrideUser = User::factory()->create();
        $globalOverrideUser = User::factory()->create();
        $roomDefaultUser = User::factory()->create();
        $hardcodedDefaultUser = User::factory()->create();
        $inAppLockedUser = User::factory()->create();

        RoomNotificationDefault::factory()->create([
            'room_id' => $channel->room_id, 'category' => 'room_message', 'in_app' => true,
        ]);

        // Falls back to the room default above.
        // ($roomDefaultUser has no rows of its own.)

        NotificationPreference::factory()->for($globalOverrideUser)->create([
            'category' => 'room_message', 'email' => false, 'in_app' => false,
        ]);

        ChannelNotificationPreference::factory()->create([
            'user_id' => $channelOverrideUser->id, 'channel_id' => $channel->id, 'category' => 'room_message',
            'in_app' => true,
        ]);
        // The channel override should still beat a global row for the same user.
        NotificationPreference::factory()->for($channelOverrideUser)->create([
            'category' => 'room_message', 'email' => false, 'in_app' => false,
        ]);

        NotificationPreference::factory()->for($inAppLockedUser)->create([
            'category' => 'direct_message', 'email' => false, 'in_app' => false,
        ]);

        $results = NotificationPreference::forChannelMany(
            [
                $channelOverrideUser->id, $globalOverrideUser->id, $roomDefaultUser->id,
                $hardcodedDefaultUser->id, $inAppLockedUser->id,
            ],
            'room_message',
            $channel,
        );

        $this->assertSame(['email' => false, 'in_app' => true, 'push' => false], $results[$channelOverrideUser->id]);
        $this->assertSame(['email' => false, 'in_app' => false, 'push' => false], $results[$globalOverrideUser->id]);
        $this->assertSame(['email' => false, 'in_app' => true, 'push' => false], $results[$roomDefaultUser->id]);
        // Delete the room default and re-resolve the no-rows-at-all user to hit DEFAULTS.
        RoomNotificationDefault::query()->delete();
        $hardcodedOnly = NotificationPreference::forChannelMany([$hardcodedDefaultUser->id], 'room_message', $channel);
        $this->assertSame(NotificationPreference::DEFAULTS['room_message'], $hardcodedOnly[$hardcodedDefaultUser->id]);
    }

    public function test_for_channel_many_applies_in_app_locked_per_user(): void
    {
        $channel = $this->channel();
        $user = User::factory()->create();

        NotificationPreference::factory()->for($user)->create([
            'category' => 'direct_message', 'email' => false, 'in_app' => false,
        ]);

        $results = NotificationPreference::forChannelMany([$user->id], 'direct_message', $channel);

        $this->assertTrue($results[$user->id]['in_app']);
    }

    public function test_for_channel_many_always_resolves_email_false_regardless_of_stored_values(): void
    {
        $channel = $this->channel();
        $user = User::factory()->create();

        NotificationPreference::factory()->for($user)->create([
            'category' => 'room_message', 'email' => true, 'in_app' => true,
        ]);

        $results = NotificationPreference::forChannelMany([$user->id], 'room_message', $channel);

        $this->assertFalse($results[$user->id]['email']);
    }

    public function test_for_channel_many_matches_for_channel_for_a_single_user(): void
    {
        $channel = $this->channel();
        $user = User::factory()->create();

        RoomNotificationDefault::factory()->create([
            'room_id' => $channel->room_id, 'category' => 'mention', 'in_app' => true,
        ]);

        $this->assertSame(
            NotificationPreference::forChannel($user->id, 'mention', $channel),
            NotificationPreference::forChannelMany([$user->id], 'mention', $channel)[$user->id]
        );
    }

    public function test_for_channel_many_returns_empty_array_for_no_users(): void
    {
        $channel = $this->channel();

        $this->assertSame([], NotificationPreference::forChannelMany([], 'room_message', $channel));
    }
}
