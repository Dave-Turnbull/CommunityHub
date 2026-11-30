<?php

namespace Tests\Feature\Notifications;

use App\Jobs\SendPushNotification;
use App\Models\Channel;
use App\Models\ChannelNotificationPreference;
use App\Models\Notification;
use App\Models\NotificationPreference;
use App\Models\Room;
use App\Models\RoomNotificationDefault;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Config;
use Illuminate\Support\Facades\Queue;
use Tests\TestCase;

class PushDeliveryTest extends TestCase
{
    use RefreshDatabase;

    public function test_notify_dispatches_push_when_preference_is_on_and_push_is_configured(): void
    {
        Config::set('push.enabled', true);
        Queue::fake();

        $user = User::factory()->create();
        NotificationPreference::factory()->for($user)->create([
            'category' => 'direct_message',
            'email'    => false,
            'in_app'   => true,
            'push'     => true,
        ]);

        Notification::notify($user->id, 'direct_message', [
            'conversation_id' => 'c1',
            'message_id'      => 'm1',
            'sender_id'       => 'u2',
            'sender_name'     => 'Bob',
            'preview'         => 'hey there',
        ]);

        Queue::assertPushed(SendPushNotification::class, fn ($job) => $job->userId === $user->id);
    }

    public function test_notify_does_not_dispatch_push_when_preference_is_off(): void
    {
        Config::set('push.enabled', true);
        Queue::fake();

        $user = User::factory()->create();
        NotificationPreference::factory()->for($user)->create([
            'category' => 'direct_message',
            'email'    => false,
            'in_app'   => true,
            'push'     => false,
        ]);

        Notification::notify($user->id, 'direct_message', ['sender_name' => 'Bob', 'preview' => 'hey']);

        Queue::assertNotPushed(SendPushNotification::class);
    }

    public function test_notify_does_not_dispatch_push_when_unconfigured_even_with_preference_on(): void
    {
        Config::set('push.enabled', false);
        Queue::fake();

        $user = User::factory()->create();
        NotificationPreference::factory()->for($user)->create([
            'category' => 'direct_message',
            'email'    => false,
            'in_app'   => true,
            'push'     => true,
        ]);

        Notification::notify($user->id, 'direct_message', ['sender_name' => 'Bob', 'preview' => 'hey']);

        Queue::assertNotPushed(SendPushNotification::class);
    }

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

    public function test_room_default_push_dispatches_the_job_even_with_global_push_off(): void
    {
        Config::set('push.enabled', true);
        Queue::fake();

        [$room, $channel, $sender] = $this->roomWithChannel();
        $recipient = $this->member($room);

        // Global default for room_message is push off (DEFAULTS), and the
        // recipient has no global override — the room default is the only
        // thing turning push on here.
        RoomNotificationDefault::factory()->create([
            'room_id' => $room->id, 'category' => 'room_message', 'email' => false, 'in_app' => false, 'push' => true,
        ]);

        $this->actingAs($sender)
            ->postJson("/api/channels/{$channel->id}/messages", ['content' => 'hello there'])
            ->assertCreated();

        Queue::assertPushed(SendPushNotification::class, fn ($job) => $job->userId === $recipient->id);
    }

    public function test_channel_override_push_false_suppresses_push_despite_room_default_push_true(): void
    {
        Config::set('push.enabled', true);
        Queue::fake();

        [$room, $channel, $sender] = $this->roomWithChannel();
        $recipient = $this->member($room);

        RoomNotificationDefault::factory()->create([
            'room_id' => $room->id, 'category' => 'room_message', 'email' => false, 'in_app' => false, 'push' => true,
        ]);
        ChannelNotificationPreference::factory()->create([
            'user_id' => $recipient->id, 'channel_id' => $channel->id, 'category' => 'room_message',
            'email' => null, 'in_app' => null, 'push' => false,
        ]);

        $this->actingAs($sender)
            ->postJson("/api/channels/{$channel->id}/messages", ['content' => 'hello there'])
            ->assertCreated();

        Queue::assertNotPushed(SendPushNotification::class);
    }
}
