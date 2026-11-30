<?php

namespace Tests\Feature\Gifs;

use App\Models\GifFavorite;
use App\Models\InstanceSetting;
use App\Models\Role;
use App\Models\RoleAssignment;
use App\Models\User;
use App\Support\Permission;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Http\Client\Request as ClientRequest;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\Config;
use Illuminate\Support\Facades\Http;
use Illuminate\Support\Facades\Storage;
use Tests\TestCase;

/**
 * Covers GifFavoriteService::add()/remove() through the API — cap
 * enforcement, provider-host validation, the SSRF guard's feature-level
 * behavior (private-IP rejection, oversize abort, bad content-type), and the
 * owner-only destroy/send paths. See docs/gif-picker.md.
 */
class GifFavoritesTest extends TestCase
{
    use RefreshDatabase;

    private function enableGiphy(): void
    {
        Config::set('services.giphy.enabled', true);
        Config::set('services.giphy.api_key', 'test-key');
    }

    public function test_adding_a_favorite_from_an_allowlisted_provider_url_stores_it(): void
    {
        $this->enableGiphy();
        Http::fake(['media.giphy.com/*' => Http::response(str_repeat('a', 100), 200, ['Content-Type' => 'image/gif'])]);
        Storage::fake('local');

        $user = User::factory()->create();

        $response = $this->actingAs($user)->postJson('/api/gif-favorites', [
            'source_url' => 'https://media.giphy.com/full.gif',
            'provider'   => 'giphy',
            'title'      => 'A GIF',
        ]);

        $response->assertCreated();
        $this->assertDatabaseCount('gif_favorites', 1);
        $favorite = GifFavorite::first();
        $this->assertSame($user->id, $favorite->user_id);
        $this->assertSame('giphy', $favorite->source_provider);
        Storage::disk('local')->assertExists($favorite->getRawOriginal('path'));
    }

    public function test_adding_a_favorite_from_a_non_allowlisted_provider_host_is_rejected(): void
    {
        $this->enableGiphy();
        $user = User::factory()->create();

        $response = $this->actingAs($user)->postJson('/api/gif-favorites', [
            'source_url' => 'https://evil.example.com/full.gif',
            'provider'   => 'giphy',
        ]);

        $response->assertStatus(422);
        $this->assertDatabaseCount('gif_favorites', 0);
    }

    public function test_adding_a_favorite_from_a_private_ip_url_is_rejected(): void
    {
        $user = User::factory()->create();

        $response = $this->actingAs($user)->postJson('/api/gif-favorites', [
            'source_url' => 'http://169.254.169.254/latest/meta-data/',
        ]);

        $response->assertStatus(422);
        $this->assertDatabaseCount('gif_favorites', 0);
    }

    public function test_adding_a_favorite_from_a_disallowed_content_type_is_rejected(): void
    {
        // Fakes for SafeUrlFetcher paths match on the Host header, not the
        // URL — the fetcher requests the resolved IP directly (DNS-rebinding
        // pin) and carries the hostname in the Host header.
        Http::fake(fn (ClientRequest $request) => $request->hasHeader('Host', 'example.com')
            ? Http::response('<html></html>', 200, ['Content-Type' => 'text/html'])
            : Http::response('', 500));

        $user = User::factory()->create();

        $response = $this->actingAs($user)->postJson('/api/gif-favorites', [
            'source_url' => 'https://example.com/not-a-gif.html',
        ]);

        $response->assertStatus(422);
        $this->assertDatabaseCount('gif_favorites', 0);
    }

    public function test_adding_an_oversize_favorite_aborts(): void
    {
        Config::set('uploads.max_size_kb', 1); // 1KB cap
        Http::fake(fn (ClientRequest $request) => $request->hasHeader('Host', 'example.com')
            ? Http::response(str_repeat('x', 5000), 200, ['Content-Type' => 'image/gif'])
            : Http::response('', 500));

        $user = User::factory()->create();

        $response = $this->actingAs($user)->postJson('/api/gif-favorites', [
            'source_url' => 'https://example.com/big.gif',
        ]);

        $response->assertStatus(422);
        $this->assertDatabaseCount('gif_favorites', 0);
    }

    public function test_a_custom_url_fetch_is_pinned_to_the_validated_ip(): void
    {
        Http::fake(fn (ClientRequest $request) => $request->hasHeader('Host', 'example.com')
            ? Http::response(str_repeat('a', 10), 200, ['Content-Type' => 'image/gif'])
            : Http::response('', 500));
        Storage::fake('local');

        $user = User::factory()->create();

        $response = $this->actingAs($user)->postJson('/api/gif-favorites', [
            'source_url' => 'https://example.com/thing.gif',
        ]);

        $response->assertCreated();
        Http::assertSent(function (ClientRequest $request) {
            $host = parse_url($request->url(), PHP_URL_HOST);

            return filter_var(trim((string) $host, '[]'), FILTER_VALIDATE_IP) !== false
                && $request->hasHeader('Host', 'example.com')
                && str_ends_with((string) parse_url($request->url(), PHP_URL_PATH), '/thing.gif');
        });
    }

    public function test_an_unreachable_custom_url_returns_a_user_facing_422(): void
    {
        Http::fake(function () {
            throw new \Illuminate\Http\Client\ConnectionException('cURL error 7: Failed to connect to 93.184.216.34');
        });

        $user = User::factory()->create();

        $response = $this->actingAs($user)->postJson('/api/gif-favorites', [
            'source_url' => 'https://example.com/thing.gif',
        ]);

        $response->assertStatus(422);
        $response->assertJson(['message' => 'Could not fetch that URL.']);
        $this->assertDatabaseCount('gif_favorites', 0);
    }

    public function test_a_redirect_to_a_private_host_is_rejected(): void
    {
        Http::fake(function (ClientRequest $request) {
            if ($request->hasHeader('Host', 'example.com')) {
                return Http::response('', 302, ['Location' => 'http://127.0.0.1/secret']);
            }

            return Http::response(str_repeat('a', 10), 200, ['Content-Type' => 'image/gif']);
        });

        $user = User::factory()->create();

        $response = $this->actingAs($user)->postJson('/api/gif-favorites', [
            'source_url' => 'https://example.com/redirector.gif',
        ]);

        $response->assertStatus(422);
        $this->assertDatabaseCount('gif_favorites', 0);
    }

    public function test_the_per_user_cap_is_enforced_before_downloading(): void
    {
        $settings = InstanceSetting::current();
        $settings->update(['max_gif_favorites' => 1]);

        $user = User::factory()->create();
        GifFavorite::factory()->create(['user_id' => $user->id]);

        Http::fake(); // no outbound request should even be attempted

        $response = $this->actingAs($user)->postJson('/api/gif-favorites', [
            'source_url' => 'https://example.com/another.gif',
        ]);

        $response->assertStatus(422);
        Http::assertNothingSent();
        $this->assertDatabaseCount('gif_favorites', 1);
    }

    public function test_a_zero_cap_disables_favorites_entirely(): void
    {
        InstanceSetting::current()->update(['max_gif_favorites' => 0]);
        $user = User::factory()->create();

        $response = $this->actingAs($user)->postJson('/api/gif-favorites', [
            'source_url' => 'https://example.com/another.gif',
        ]);

        $response->assertStatus(422);
    }

    public function test_only_the_owner_can_delete_their_favorite(): void
    {
        Storage::fake('local');
        $owner = User::factory()->create();
        $favorite = GifFavorite::factory()->create(['user_id' => $owner->id]);
        $other = User::factory()->create();

        $this->actingAs($other)->deleteJson("/api/gif-favorites/{$favorite->id}")->assertStatus(403);
        $this->assertDatabaseCount('gif_favorites', 1);

        $this->actingAs($owner)->deleteJson("/api/gif-favorites/{$favorite->id}")->assertStatus(204);
        $this->assertDatabaseCount('gif_favorites', 0);
    }

    public function test_sending_a_favorite_creates_an_attachment_even_if_the_source_is_gone(): void
    {
        Storage::fake('local');
        $user = User::factory()->create();
        $favorite = GifFavorite::factory()->create([
            'user_id' => $user->id,
            'path'    => 'gif-favorites/test.gif',
        ]);
        Storage::disk('local')->put('gif-favorites/test.gif', 'gif-bytes');

        $response = $this->actingAs($user)->postJson("/api/gif-favorites/{$favorite->id}/send");

        $response->assertCreated();
        $this->assertDatabaseCount('attachments', 1);
    }

    public function test_only_the_owner_can_send_their_favorite(): void
    {
        Storage::fake('local');
        $owner = User::factory()->create();
        $favorite = GifFavorite::factory()->create(['user_id' => $owner->id]);
        $other = User::factory()->create();

        $this->actingAs($other)->postJson("/api/gif-favorites/{$favorite->id}/send")->assertStatus(403);
    }

    public function test_any_authenticated_user_can_fetch_a_favorites_bytes(): void
    {
        Storage::fake('local');
        $owner = User::factory()->create();
        $favorite = GifFavorite::factory()->create(['user_id' => $owner->id, 'path' => 'gif-favorites/x.gif']);
        Storage::disk('local')->put('gif-favorites/x.gif', 'bytes');
        $other = User::factory()->create();

        $this->actingAs($other)->get("/gif-favorites/{$favorite->id}")->assertOk();
    }

    public function test_a_guest_cannot_fetch_a_favorite(): void
    {
        Storage::fake('local');
        $owner = User::factory()->create();
        $favorite = GifFavorite::factory()->create(['user_id' => $owner->id, 'path' => 'gif-favorites/x.gif']);
        Storage::disk('local')->put('gif-favorites/x.gif', 'bytes');

        $this->get("/gif-favorites/{$favorite->id}")->assertRedirect('/login');
    }

    public function test_updating_the_max_gif_favorites_instance_setting_is_gated(): void
    {
        $admin = User::factory()->create();
        $role = Role::factory()->global()->create();
        $role->grant(Permission::ManageRoles);
        RoleAssignment::factory()->for($role)->for($admin)->create();

        $plain = User::factory()->create();

        $this->actingAs($plain)->patchJson('/api/settings/instance', [
            'signup_manual_enabled'       => true,
            'signup_email_invite_enabled' => true,
            'signup_oauth_enabled'        => true,
            'max_gif_favorites'           => 5,
        ])->assertStatus(403);

        $response = $this->actingAs($admin)->patchJson('/api/settings/instance', [
            'signup_manual_enabled'       => true,
            'signup_email_invite_enabled' => true,
            'signup_oauth_enabled'        => true,
            'max_gif_favorites'           => 5,
        ]);

        $response->assertOk();
        $this->assertSame(5, InstanceSetting::current()->max_gif_favorites);
    }
}
