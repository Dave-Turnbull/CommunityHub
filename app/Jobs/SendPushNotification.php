<?php

namespace App\Jobs;

use App\Models\PushSubscription;
use Illuminate\Bus\Queueable;
use Illuminate\Contracts\Queue\ShouldQueue;
use Illuminate\Foundation\Bus\Dispatchable;
use Illuminate\Queue\InteractsWithQueue;
use Minishlink\WebPush\Subscription;
use Minishlink\WebPush\WebPush;

/**
 * Sends one notification to every push subscription a user has registered.
 * Dispatched by Notification::notify() when the resolved preference's `push`
 * is true and push is configured (config('push.enabled')) — see
 * docs/notifications.md's "Push delivery". $payload carries exactly what a
 * browser's `push` event handler (public/service-worker.js) needs: a title,
 * a body, and a URL to open on click.
 */
class SendPushNotification implements ShouldQueue
{
    use Dispatchable, InteractsWithQueue, Queueable;

    public function __construct(
        public string $userId,
        public array $payload,
    ) {}

    public function handle(WebPush $webPush): void
    {
        $subscriptions = PushSubscription::where('user_id', $this->userId)->get();

        if ($subscriptions->isEmpty()) {
            return;
        }

        foreach ($subscriptions as $subscription) {
            $webPush->queueNotification(
                Subscription::create([
                    'endpoint'        => $subscription->endpoint,
                    'publicKey'       => $subscription->p256dh,
                    'authToken'       => $subscription->auth,
                    'contentEncoding' => $subscription->content_encoding,
                ]),
                json_encode($this->payload),
            );
        }

        foreach ($webPush->flush() as $report) {
            if (! $report->isSuccess() && $report->isSubscriptionExpired()) {
                PushSubscription::where('endpoint', $report->getEndpoint())->delete();
            }
        }
    }
}
