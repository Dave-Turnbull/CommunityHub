<?php

namespace App\Services;

use App\Exceptions\UserFacingException;
use App\Support\Gifs\GifProvider;
use App\Support\Gifs\GifProviderRegistry;
use App\Support\Gifs\GifRateLimitedException;
use App\Support\Gifs\GifResultPage;
use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Facades\Http;

/**
 * Thin orchestration over App\Support\Gifs\GifProvider implementations —
 * availability/cooldown tracking and response caching live here so no
 * provider class has to duplicate either. See docs/gif-picker.md.
 */
class GifSearchService
{
    private const SEARCH_TTL_SECONDS = 900; // 15 min
    private const TRENDING_TTL_SECONDS = 3600; // 1 hour
    private const COOLDOWN_SECONDS = 3600; // 1 hour

    public function __construct(private GifProviderRegistry $registry)
    {
    }

    /** @return array<int, array{key: string, display_name: string, available: bool}> */
    public function listProviders(): array
    {
        return array_map(fn (GifProvider $p) => [
            'key'          => $p->key(),
            'display_name' => $p->displayName(),
            'available'    => ! $this->isCoolingDown($p->key()),
        ], $this->registry->enabled());
    }

    /**
     * @throws ProviderUnavailableException when the provider is unknown, disabled, or cooling down.
     */
    public function search(string $providerKey, string $query, int $limit, ?string $cursor): GifResultPage
    {
        $provider = $this->resolveAvailable($providerKey);

        return $this->cached(
            $provider, 'search', self::SEARCH_TTL_SECONDS, ['q' => $query, 'cursor' => $cursor, 'limit' => $limit],
            fn () => $provider->search($query, $limit, $cursor)
        );
    }

    /**
     * @throws ProviderUnavailableException
     */
    public function trending(string $providerKey, int $limit, ?string $cursor): GifResultPage
    {
        $provider = $this->resolveAvailable($providerKey);

        return $this->cached(
            $provider, 'trending', self::TRENDING_TTL_SECONDS, ['cursor' => $cursor, 'limit' => $limit],
            fn () => $provider->trending($limit, $cursor)
        );
    }

    /**
     * Fetches the bytes of a GIF/video the user picked, server-side, for the
     * attachment pipeline. Validates the URL's host against the provider's
     * own allowlist first — this app never fetches an arbitrary host just
     * because a client-supplied URL claims to be from a given provider.
     *
     * @return array{contents: string, mime_type: ?string} the raw bytes plus the response's content-type
     *
     * @throws ProviderUnavailableException
     * @throws UserFacingException when the host isn't allowlisted or the response exceeds the size cap
     */
    public function fetchForSend(string $providerKey, string $url, int $maxBytes): array
    {
        $provider = $this->resolveAvailable($providerKey);

        $host = parse_url($url, PHP_URL_HOST);
        if (! $host || ! in_array($host, $provider->allowedHosts(), true)) {
            throw new UserFacingException('That GIF URL is not from an allowed host.');
        }

        $response = Http::get($url);

        if ($response->status() === 429) {
            $this->markUnavailable($providerKey);
            throw new ProviderUnavailableException("{$providerKey} is temporarily rate limited.");
        }

        $response->throw();

        $contents = $response->body();
        if (strlen($contents) > $maxBytes) {
            throw new UserFacingException('That GIF is larger than the upload size limit.');
        }

        return [
            'contents'  => $contents,
            'mime_type' => $response->header('Content-Type') ?: null,
        ];
    }

    private function resolveAvailable(string $providerKey): GifProvider
    {
        $provider = $this->registry->find($providerKey);

        if (! $provider || ! $provider->enabled()) {
            throw new ProviderUnavailableException("The {$providerKey} GIF provider is not available.");
        }

        if ($this->isCoolingDown($providerKey)) {
            throw new ProviderUnavailableException("The {$providerKey} GIF provider is temporarily unavailable.");
        }

        return $provider;
    }

    private function cached(GifProvider $provider, string $endpoint, int $ttl, array $paramsForKey, callable $call): GifResultPage
    {
        $cacheKey = $this->cacheKey($provider->key(), $endpoint, $paramsForKey);

        $cached = Cache::get($cacheKey);
        if ($cached !== null) {
            return new GifResultPage($cached['items'], $cached['next_cursor']);
        }

        try {
            $page = $call();
        } catch (GifRateLimitedException) {
            $this->markUnavailable($provider->key());
            throw new ProviderUnavailableException("The {$provider->key()} GIF provider is temporarily unavailable.");
        }

        Cache::put($cacheKey, $page->toArray(), $ttl);

        return $page;
    }

    private function cacheKey(string $providerKey, string $endpoint, array $params): string
    {
        return 'gifs:' . $providerKey . ':' . $endpoint . ':' . md5(json_encode($params));
    }

    private function isCoolingDown(string $providerKey): bool
    {
        return Cache::has($this->cooldownKey($providerKey));
    }

    private function markUnavailable(string $providerKey): void
    {
        Cache::put($this->cooldownKey($providerKey), true, self::COOLDOWN_SECONDS);
    }

    private function cooldownKey(string $providerKey): string
    {
        return "gifs:cooldown:{$providerKey}";
    }
}
