<?php

namespace Tests\Feature\Notifications;

use App\Models\PushSubscription;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Config;
use Tests\TestCase;

class PushSubscriptionTest extends TestCase
{
    use RefreshDatabase;

    protected function setUp(): void
    {
        parent::setUp();
        Config::set('push.enabled', true);
    }

    private function payload(string $endpoint = 'https://push.example.com/abc'): array
    {
        return [
            'endpoint' => $endpoint,
            'keys'     => ['p256dh' => 'public-key', 'auth' => 'auth-secret'],
        ];
    }

    public function test_a_user_can_subscribe(): void
    {
        $user = User::factory()->create();

        $response = $this->actingAs($user)->postJson('/api/push-subscriptions', $this->payload());

        $response->assertCreated();
        $this->assertDatabaseHas('push_subscriptions', [
            'user_id'  => $user->id,
            'endpoint' => 'https://push.example.com/abc',
            'p256dh'   => 'public-key',
            'auth'     => 'auth-secret',
        ]);
    }

    public function test_subscribing_twice_with_the_same_endpoint_upserts_rather_than_duplicates(): void
    {
        $user = User::factory()->create();

        $this->actingAs($user)->postJson('/api/push-subscriptions', $this->payload())->assertCreated();
        $this->actingAs($user)->postJson('/api/push-subscriptions', [
            'endpoint' => 'https://push.example.com/abc',
            'keys'     => ['p256dh' => 'new-key', 'auth' => 'new-auth'],
        ])->assertCreated();

        $this->assertSame(1, PushSubscription::where('endpoint', 'https://push.example.com/abc')->count());
        $this->assertDatabaseHas('push_subscriptions', ['endpoint' => 'https://push.example.com/abc', 'p256dh' => 'new-key']);
    }

    public function test_subscribing_an_existing_endpoint_re_owns_it_to_the_new_user(): void
    {
        $firstUser = User::factory()->create();
        $secondUser = User::factory()->create();

        $this->actingAs($firstUser)->postJson('/api/push-subscriptions', $this->payload())->assertCreated();
        $this->actingAs($secondUser)->postJson('/api/push-subscriptions', $this->payload())->assertCreated();

        $subscription = PushSubscription::where('endpoint', 'https://push.example.com/abc')->first();
        $this->assertSame($secondUser->id, $subscription->user_id);
        $this->assertSame(1, PushSubscription::count());
    }

    public function test_a_user_can_unsubscribe(): void
    {
        $user = User::factory()->create();
        $subscription = PushSubscription::factory()->for($user)->create(['endpoint' => 'https://push.example.com/abc']);

        $response = $this->actingAs($user)->deleteJson('/api/push-subscriptions', ['endpoint' => $subscription->endpoint]);

        $response->assertOk();
        $this->assertDatabaseMissing('push_subscriptions', ['id' => $subscription->id]);
    }

    public function test_unsubscribing_only_removes_the_callers_own_subscription(): void
    {
        $owner = User::factory()->create();
        $other = User::factory()->create();
        $subscription = PushSubscription::factory()->for($owner)->create(['endpoint' => 'https://push.example.com/abc']);

        $this->actingAs($other)->deleteJson('/api/push-subscriptions', ['endpoint' => $subscription->endpoint])->assertOk();

        $this->assertDatabaseHas('push_subscriptions', ['id' => $subscription->id]);
    }

    public function test_subscribing_is_rejected_when_push_is_not_configured(): void
    {
        Config::set('push.enabled', false);
        $user = User::factory()->create();

        $response = $this->actingAs($user)->postJson('/api/push-subscriptions', $this->payload());

        $response->assertStatus(503);
        $this->assertDatabaseMissing('push_subscriptions', ['endpoint' => 'https://push.example.com/abc']);
    }

    public function test_a_guest_cannot_subscribe_or_unsubscribe(): void
    {
        $this->postJson('/api/push-subscriptions', $this->payload())->assertUnauthorized();
        $this->deleteJson('/api/push-subscriptions', ['endpoint' => 'https://push.example.com/abc'])->assertUnauthorized();
    }
}
