<?php

namespace Tests\Feature\Gifs;

use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Facades\Config;
use Illuminate\Support\Facades\Http;
use Tests\TestCase;

/**
 * Http::fake-driven coverage of the GIF picker's provider listing, search/
 * trending caching, 429 → cooldown failover, and the send endpoint's host
 * allowlist + size cap — see docs/gif-picker.md.
 */
class GifPickerTest extends TestCase
{
    use RefreshDatabase;

    private function enableBothProviders(): void
    {
        Config::set('services.giphy.enabled', true);
        Config::set('services.giphy.api_key', 'giphy-test-key');
        Config::set('services.klipy.enabled', true);
        Config::set('services.klipy.api_key', 'klipy-test-key');
    }

    private function giphyResponse(array $items = []): array
    {
        return [
            'data' => $items ?: [[
                'id'     => 'abc123',
                'title'  => 'A GIF',
                'images' => [
                    'fixed_width_small' => ['webp' => 'https://media.giphy.com/preview.webp'],
                    'original'          => ['url' => 'https://media.giphy.com/full.gif', 'width' => '480', 'height' => '270'],
                ],
            ]],
            'pagination' => ['total_count' => 100],
        ];
    }

    public function test_only_enabled_providers_are_listed(): void
    {
        Config::set('services.giphy.enabled', true);
        Config::set('services.giphy.api_key', 'key');
        Config::set('services.klipy.enabled', false);
        Config::set('services.klipy.api_key', null);

        $user = User::factory()->create();

        $response = $this->actingAs($user)->getJson('/api/gifs/providers');

        $response->assertOk();
        $keys = collect($response->json())->pluck('key')->all();
        $this->assertSame(['giphy'], $keys);
    }

    public function test_a_provider_in_cooldown_is_listed_as_unavailable(): void
    {
        $this->enableBothProviders();
        Cache::put('gifs:cooldown:giphy', true, 3600);

        $user = User::factory()->create();

        $response = $this->actingAs($user)->getJson('/api/gifs/providers')->assertOk();

        $giphy = collect($response->json())->firstWhere('key', 'giphy');
        $this->assertFalse($giphy['available']);
    }

    public function test_search_hits_the_provider_and_caches_the_result(): void
    {
        $this->enableBothProviders();
        Http::fake(['api.giphy.com/*' => Http::response($this->giphyResponse())]);

        $user = User::factory()->create();

        $this->actingAs($user)->getJson('/api/gifs/giphy/search?q=cat')->assertOk()
            ->assertJsonPath('items.0.id', 'abc123')
            ->assertJsonPath('items.0.preview_url', 'https://media.giphy.com/preview.webp')
            ->assertJsonPath('items.0.full_url', 'https://media.giphy.com/full.gif');

        // Second identical request is served from cache — no second outbound call.
        $this->actingAs($user)->getJson('/api/gifs/giphy/search?q=cat')->assertOk();

        Http::assertSentCount(1);
    }

    public function test_trending_uses_its_own_cache_bucket_distinct_from_search(): void
    {
        $this->enableBothProviders();
        Http::fake(['api.giphy.com/*' => Http::response($this->giphyResponse())]);

        $user = User::factory()->create();

        $this->actingAs($user)->getJson('/api/gifs/giphy/trending')->assertOk();
        $this->actingAs($user)->getJson('/api/gifs/giphy/search?q=cat')->assertOk();

        Http::assertSentCount(2);
    }

    public function test_a_429_from_the_provider_flags_it_unavailable_for_future_requests(): void
    {
        $this->enableBothProviders();
        Http::fake(['api.giphy.com/*' => Http::response([], 429)]);

        $user = User::factory()->create();

        $this->actingAs($user)->getJson('/api/gifs/giphy/search?q=cat')->assertStatus(503);

        $providers = $this->actingAs($user)->getJson('/api/gifs/providers')->json();
        $giphy = collect($providers)->firstWhere('key', 'giphy');
        $this->assertFalse($giphy['available']);

        // A follow-up search doesn't even reach the provider while cooling down.
        $this->actingAs($user)->getJson('/api/gifs/giphy/search?q=dog')->assertStatus(503);
        Http::assertSentCount(1);
    }

    public function test_search_against_a_disabled_provider_is_rejected(): void
    {
        Config::set('services.giphy.enabled', false);
        Config::set('services.giphy.api_key', null);

        $user = User::factory()->create();

        $this->actingAs($user)->getJson('/api/gifs/giphy/search?q=cat')->assertStatus(503);
    }

    public function test_send_rejects_a_non_allowlisted_host(): void
    {
        $this->enableBothProviders();

        $user = User::factory()->create();

        $this->actingAs($user)->postJson('/api/gifs/giphy/send', [
            'url' => 'https://evil.example.com/payload.gif',
        ])->assertStatus(422);

        Http::assertNothingSent();
    }

    public function test_send_rejects_a_response_over_the_size_cap(): void
    {
        $this->enableBothProviders();
        Config::set('uploads.max_size_kb', 1); // 1 KB cap

        Http::fake([
            'media.giphy.com/*' => Http::response(str_repeat('x', 2048), 200, ['Content-Type' => 'image/gif']),
        ]);

        $user = User::factory()->create();

        $this->actingAs($user)->postJson('/api/gifs/giphy/send', [
            'url' => 'https://media.giphy.com/full.gif',
        ])->assertStatus(422);
    }

    public function test_send_creates_an_attachment_from_an_allowlisted_url(): void
    {
        $this->enableBothProviders();

        Http::fake([
            'media.giphy.com/*' => Http::response('gif-bytes', 200, ['Content-Type' => 'image/gif']),
        ]);

        $user = User::factory()->create();

        $response = $this->actingAs($user)->postJson('/api/gifs/giphy/send', [
            'url'   => 'https://media.giphy.com/full.gif',
            'title' => 'funny',
        ])->assertStatus(201);

        $this->assertDatabaseHas('attachments', [
            'id'          => $response->json('id'),
            'uploader_id' => $user->id,
            'mime_type'   => 'image/gif',
        ]);
    }

    public function test_a_guest_cannot_use_any_gif_endpoint(): void
    {
        $this->enableBothProviders();

        $this->getJson('/api/gifs/providers')->assertUnauthorized();
        $this->getJson('/api/gifs/giphy/search?q=cat')->assertUnauthorized();
        $this->postJson('/api/gifs/giphy/send', ['url' => 'https://media.giphy.com/full.gif'])->assertUnauthorized();
    }
}
