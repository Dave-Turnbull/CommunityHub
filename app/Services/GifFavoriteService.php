<?php

namespace App\Services;

use App\Exceptions\UserFacingException;
use App\Models\GifFavorite;
use App\Models\InstanceSetting;
use App\Models\User;
use App\Support\Gifs\GifProviderRegistry;
use App\Support\Gifs\SafeUrlFetcher;
use Illuminate\Support\Facades\Http;
use Illuminate\Support\Facades\Storage;
use Illuminate\Support\Str;

/**
 * Server-stored GIF favorites — a permanent per-user copy of a chosen
 * GIF/clip's bytes, independent of whether the original source URL still
 * resolves later (see Api\GifFavoriteController::send, and
 * docs/gif-picker.md's "Favorites"). Two trust levels for the source URL: a
 * known provider's result is validated against that provider's own CDN
 * allowlist (the same rule GifSearchService::fetchForSend applies);
 * anything else (a custom-list entry, or any other arbitrary URL) goes
 * through SafeUrlFetcher's full SSRF guard instead.
 */
class GifFavoriteService
{
    public function __construct(private GifProviderRegistry $registry)
    {
    }

    /**
     * @throws UserFacingException on a disallowed/unsafe source, or
     *         the per-user cap being reached — the caller turns this into a
     *         422 inline in the picker, not the composer error stack.
     */
    public function add(User $user, string $sourceUrl, ?string $provider, ?string $title): GifFavorite
    {
        $cap = (int) InstanceSetting::current()->max_gif_favorites;
        if ($cap === 0) {
            throw new UserFacingException('GIF favorites are disabled on this server.');
        }

        $count = GifFavorite::where('user_id', $user->id)->count();
        if ($count >= $cap) {
            throw new UserFacingException('You have reached the limit of saved GIF favorites.');
        }

        $maxBytes = config('uploads.max_size_kb') * 1024;

        $fetched = $provider !== null
            ? $this->fetchFromProvider($provider, $sourceUrl, $maxBytes)
            : SafeUrlFetcher::fetch($sourceUrl, $maxBytes);

        $extension = self::extensionFor($fetched['mime_type']);
        $path = 'gif-favorites/' . Str::random(40) . '.' . $extension;
        Storage::disk('local')->put($path, $fetched['contents']);

        [$width, $height] = str_starts_with($fetched['mime_type'], 'image/')
            ? (@getimagesizefromstring($fetched['contents']) ?: [null, null])
            : [null, null];

        return GifFavorite::create([
            'user_id'         => $user->id,
            'path'            => $path,
            'mime_type'       => $fetched['mime_type'],
            'width'           => $width,
            'height'          => $height,
            'source_url'      => $sourceUrl,
            'source_provider' => $provider,
            'title'           => $title,
        ]);
    }

    public function remove(User $user, GifFavorite $favorite): void
    {
        abort_unless($favorite->user_id === $user->id, 403);

        Storage::disk('local')->delete($favorite->path);
        $favorite->delete();
    }

    private function fetchFromProvider(string $providerKey, string $url, int $maxBytes): array
    {
        $provider = $this->registry->find($providerKey);
        if (! $provider || ! $provider->enabled()) {
            throw new UserFacingException('Unknown GIF provider.');
        }

        $host = parse_url($url, PHP_URL_HOST);
        if (! $host || ! in_array($host, $provider->allowedHosts(), true)) {
            throw new UserFacingException('That GIF URL is not from an allowed host.');
        }

        $response = Http::get($url);
        $response->throw();

        $contents = $response->body();
        if (strlen($contents) > $maxBytes) {
            throw new UserFacingException('That GIF is larger than the upload size limit.');
        }

        return [
            'contents'  => $contents,
            'mime_type' => $response->header('Content-Type') ?: 'image/gif',
        ];
    }

    private static function extensionFor(string $mimeType): string
    {
        return match (true) {
            str_contains($mimeType, 'gif') => 'gif',
            str_contains($mimeType, 'webp') => 'webp',
            str_contains($mimeType, 'png') => 'png',
            str_contains($mimeType, 'jpeg') => 'jpg',
            str_contains($mimeType, 'mp4') => 'mp4',
            str_contains($mimeType, 'webm') => 'webm',
            default => 'gif',
        };
    }
}
