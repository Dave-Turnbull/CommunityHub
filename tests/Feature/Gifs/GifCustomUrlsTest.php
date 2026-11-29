<?php

namespace Tests\Feature\Gifs;

use App\Models\GifCustomUrl;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Tests\TestCase;

/**
 * Covers the custom-GIF-list CRUD — nothing is ever fetched server-side
 * here, just URL bookkeeping. See docs/gif-picker.md's "Custom lists".
 */
class GifCustomUrlsTest extends TestCase
{
    use RefreshDatabase;

    public function test_a_user_can_add_and_list_their_own_urls(): void
    {
        $user = User::factory()->create();

        $this->actingAs($user)->postJson('/api/gif-custom-urls', ['url' => 'https://example.com/a.gif'])
            ->assertCreated();

        $response = $this->actingAs($user)->getJson('/api/gif-custom-urls');
        $response->assertOk();
        $this->assertCount(1, $response->json());
    }

    public function test_a_non_url_or_non_http_value_is_rejected(): void
    {
        $user = User::factory()->create();

        $this->actingAs($user)->postJson('/api/gif-custom-urls', ['url' => 'not a url'])
            ->assertStatus(422);

        $this->actingAs($user)->postJson('/api/gif-custom-urls', ['url' => 'ftp://example.com/a.gif'])
            ->assertStatus(422);
    }

    public function test_the_per_user_cap_is_enforced(): void
    {
        $user = User::factory()->create();
        GifCustomUrl::factory()->count(200)->create(['user_id' => $user->id]);

        $response = $this->actingAs($user)->postJson('/api/gif-custom-urls', ['url' => 'https://example.com/overflow.gif']);

        $response->assertStatus(422);
        $this->assertDatabaseCount('gif_custom_urls', 200);
    }

    public function test_only_the_owner_can_delete_their_entry(): void
    {
        $owner = User::factory()->create();
        $entry = GifCustomUrl::factory()->create(['user_id' => $owner->id]);
        $other = User::factory()->create();

        $this->actingAs($other)->deleteJson("/api/gif-custom-urls/{$entry->id}")->assertStatus(403);
        $this->actingAs($owner)->deleteJson("/api/gif-custom-urls/{$entry->id}")->assertStatus(204);
        $this->assertDatabaseCount('gif_custom_urls', 0);
    }

    public function test_a_users_list_is_isolated_from_another_users(): void
    {
        $a = User::factory()->create();
        $b = User::factory()->create();
        GifCustomUrl::factory()->create(['user_id' => $a->id]);
        GifCustomUrl::factory()->count(2)->create(['user_id' => $b->id]);

        $response = $this->actingAs($a)->getJson('/api/gif-custom-urls');
        $this->assertCount(1, $response->json());
    }

    public function test_a_guest_cannot_use_any_custom_url_endpoint(): void
    {
        $entry = GifCustomUrl::factory()->create();

        $this->getJson('/api/gif-custom-urls')->assertUnauthorized();
        $this->postJson('/api/gif-custom-urls', ['url' => 'https://example.com/a.gif'])->assertUnauthorized();
        $this->deleteJson("/api/gif-custom-urls/{$entry->id}")->assertUnauthorized();
    }
}
