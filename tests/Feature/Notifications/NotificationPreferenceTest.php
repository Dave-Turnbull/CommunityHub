<?php

namespace Tests\Feature\Notifications;

use App\Models\NotificationPreference;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Tests\TestCase;

class NotificationPreferenceTest extends TestCase
{
    use RefreshDatabase;

    public function test_a_user_can_list_the_effective_preference_for_every_category(): void
    {
        $user = User::factory()->create();

        $response = $this->actingAs($user)->getJson('/api/notification-preferences');

        $response->assertOk();
        $response->assertJsonFragment(['category' => 'room_invite', 'email' => true, 'in_app' => true, 'push' => false]);
        $response->assertJsonFragment(['category' => 'room_message', 'email' => false, 'in_app' => false, 'push' => false]);
        $response->assertJsonFragment(['category' => 'direct_message', 'email' => false, 'in_app' => true, 'push' => false]);
    }

    public function test_listing_reflects_a_stored_override(): void
    {
        $user = User::factory()->create();
        NotificationPreference::factory()->for($user)->create([
            'category' => 'room_message',
            'email'    => true,
            'in_app'   => true,
            'push'     => true,
        ]);

        $response = $this->actingAs($user)->getJson('/api/notification-preferences');

        // assertJsonFragment checks each field's presence anywhere in the payload,
        // not that they co-occur on one element — not strict enough here, since
        // the untouched categories' defaults could coincidentally supply the same
        // values. Pull the one entry out and compare it directly instead.
        // email is force-clamped false on read — room_message isn't email-supported,
        // even though the stored row above has it true.
        $entry = collect($response->json())->firstWhere('category', 'room_message');
        $this->assertSame(['category' => 'room_message', 'email' => false, 'in_app' => true, 'push' => true], $entry);
    }

    public function test_a_user_can_update_a_preference(): void
    {
        $user = User::factory()->create();

        $response = $this->actingAs($user)->putJson('/api/notification-preferences', [
            'category' => 'room_message',
            'email'    => false,
            'in_app'   => true,
            'push'     => true,
        ]);

        $response->assertOk();
        $this->assertDatabaseHas('notification_preferences', [
            'user_id'  => $user->id,
            'category' => 'room_message',
            'email'    => false,
            'in_app'   => true,
            'push'     => true,
        ]);
    }

    public function test_a_user_can_enable_push_for_a_category(): void
    {
        $user = User::factory()->create();

        $response = $this->actingAs($user)->putJson('/api/notification-preferences', [
            'category' => 'direct_message',
            'email'    => false,
            'in_app'   => true,
            'push'     => true,
        ]);

        $response->assertOk();
        $this->assertDatabaseHas('notification_preferences', [
            'user_id' => $user->id, 'category' => 'direct_message', 'push' => true,
        ]);
    }

    public function test_direct_message_in_app_cannot_be_disabled(): void
    {
        $user = User::factory()->create();

        $response = $this->actingAs($user)->putJson('/api/notification-preferences', [
            'category' => 'direct_message',
            'email'    => false,
            'in_app'   => false,
            'push'     => false,
        ]);

        $response->assertUnprocessable();
        $this->assertDatabaseMissing('notification_preferences', ['user_id' => $user->id, 'category' => 'direct_message']);
    }

    public function test_email_cannot_be_turned_on_for_a_category_email_is_not_supported_for(): void
    {
        $user = User::factory()->create();

        $response = $this->actingAs($user)->putJson('/api/notification-preferences', [
            'category' => 'direct_message',
            'email'    => true,
            'in_app'   => true,
            'push'     => false,
        ]);

        $response->assertUnprocessable();
        $this->assertDatabaseMissing('notification_preferences', ['user_id' => $user->id, 'category' => 'direct_message']);
    }

    public function test_room_message_email_cannot_be_turned_on_either(): void
    {
        $user = User::factory()->create();

        $response = $this->actingAs($user)->putJson('/api/notification-preferences', [
            'category' => 'room_message',
            'email'    => true,
            'in_app'   => true,
            'push'     => false,
        ]);

        $response->assertUnprocessable();
    }

    public function test_email_false_is_still_accepted_for_a_category_email_is_not_supported_for(): void
    {
        $user = User::factory()->create();

        $response = $this->actingAs($user)->putJson('/api/notification-preferences', [
            'category' => 'direct_message',
            'email'    => false,
            'in_app'   => true,
            'push'     => false,
        ]);

        $response->assertOk();
        $this->assertDatabaseHas('notification_preferences', [
            'user_id' => $user->id, 'category' => 'direct_message', 'email' => false, 'in_app' => true,
        ]);
    }

    public function test_room_invite_email_can_still_be_turned_on(): void
    {
        $user = User::factory()->create();

        $response = $this->actingAs($user)->putJson('/api/notification-preferences', [
            'category' => 'room_invite',
            'email'    => true,
            'in_app'   => true,
            'push'     => false,
        ]);

        $response->assertOk();
        $this->assertDatabaseHas('notification_preferences', [
            'user_id' => $user->id, 'category' => 'room_invite', 'email' => true, 'in_app' => true,
        ]);
    }

    public function test_updating_a_preference_twice_overwrites_rather_than_duplicates(): void
    {
        $user = User::factory()->create();

        $this->actingAs($user)->putJson('/api/notification-preferences', [
            'category' => 'room_invite', 'email' => false, 'in_app' => true, 'push' => false,
        ]);
        $this->actingAs($user)->putJson('/api/notification-preferences', [
            'category' => 'room_invite', 'email' => true, 'in_app' => true, 'push' => false,
        ]);

        $this->assertSame(1, NotificationPreference::where('user_id', $user->id)->where('category', 'room_invite')->count());
        $this->assertTrue(NotificationPreference::where('user_id', $user->id)->first()->email);
    }

    public function test_an_unknown_category_is_rejected(): void
    {
        $user = User::factory()->create();

        $response = $this->actingAs($user)->putJson('/api/notification-preferences', [
            'category' => 'not-a-real-category',
            'email'    => true,
            'in_app'   => true,
            'push'     => false,
        ]);

        $response->assertUnprocessable();
        $response->assertJsonValidationErrors('category');
    }

    public function test_a_guest_cannot_view_or_update_preferences(): void
    {
        $this->getJson('/api/notification-preferences')->assertUnauthorized();
        $this->putJson('/api/notification-preferences', [
            'category' => 'room_invite', 'email' => true, 'in_app' => true, 'push' => false,
        ])->assertUnauthorized();
    }
}
