<?php

namespace Tests\Feature\Notifications;

use App\Jobs\SendPushNotification;
use App\Models\Notification;
use App\Models\NotificationPreference;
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
}
