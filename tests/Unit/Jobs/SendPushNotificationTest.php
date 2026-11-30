<?php

namespace Tests\Unit\Jobs;

use App\Jobs\SendPushNotification;
use App\Models\PushSubscription;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Minishlink\WebPush\MessageSentReport;
use Minishlink\WebPush\WebPush;
use Tests\TestCase;

class SendPushNotificationTest extends TestCase
{
    use RefreshDatabase;

    public function test_it_sends_a_notification_to_every_subscription(): void
    {
        $user = User::factory()->create();
        PushSubscription::factory()->for($user)->create();
        PushSubscription::factory()->for($user)->create();

        $webPush = $this->mock(WebPush::class);
        $webPush->shouldReceive('queueNotification')->twice();
        $webPush->shouldReceive('flush')->once()->andReturn((function () { yield from []; })());

        (new SendPushNotification($user->id, ['category' => 'direct_message', 'title' => 't', 'body' => 'b', 'url' => '/']))
            ->handle($webPush);
    }

    public function test_it_does_nothing_when_the_user_has_no_subscriptions(): void
    {
        $user = User::factory()->create();

        $webPush = $this->mock(WebPush::class);
        $webPush->shouldReceive('queueNotification')->never();
        $webPush->shouldReceive('flush')->never();

        (new SendPushNotification($user->id, ['category' => 'direct_message', 'title' => 't', 'body' => 'b', 'url' => '/']))
            ->handle($webPush);
    }

    public function test_an_expired_subscription_is_pruned_on_410(): void
    {
        $user = User::factory()->create();
        $live = PushSubscription::factory()->for($user)->create(['endpoint' => 'https://push.example.com/live']);
        $gone = PushSubscription::factory()->for($user)->create(['endpoint' => 'https://push.example.com/gone']);

        $expiredReport = \Mockery::mock(MessageSentReport::class);
        $expiredReport->shouldReceive('isSuccess')->andReturn(false);
        $expiredReport->shouldReceive('isSubscriptionExpired')->andReturn(true);
        $expiredReport->shouldReceive('getEndpoint')->andReturn($gone->endpoint);

        $webPush = $this->mock(WebPush::class);
        $webPush->shouldReceive('queueNotification')->twice();
        $webPush->shouldReceive('flush')->once()->andReturn((function () use ($expiredReport) {
            yield $expiredReport;
        })());

        (new SendPushNotification($user->id, ['category' => 'direct_message', 'title' => 't', 'body' => 'b', 'url' => '/']))
            ->handle($webPush);

        $this->assertDatabaseMissing('push_subscriptions', ['id' => $gone->id]);
        $this->assertDatabaseHas('push_subscriptions', ['id' => $live->id]);
    }

    public function test_a_non_expired_failure_is_not_pruned(): void
    {
        $user = User::factory()->create();
        $subscription = PushSubscription::factory()->for($user)->create();

        $failedReport = \Mockery::mock(MessageSentReport::class);
        $failedReport->shouldReceive('isSuccess')->andReturn(false);
        $failedReport->shouldReceive('isSubscriptionExpired')->andReturn(false);
        $failedReport->shouldReceive('getEndpoint')->andReturn($subscription->endpoint);

        $webPush = $this->mock(WebPush::class);
        $webPush->shouldReceive('queueNotification')->once();
        $webPush->shouldReceive('flush')->once()->andReturn((function () use ($failedReport) {
            yield $failedReport;
        })());

        (new SendPushNotification($user->id, ['category' => 'direct_message', 'title' => 't', 'body' => 'b', 'url' => '/']))
            ->handle($webPush);

        $this->assertDatabaseHas('push_subscriptions', ['id' => $subscription->id]);
    }
}
