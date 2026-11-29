<?php

namespace App\Support\Gifs;

use Illuminate\Support\Facades\Http;

/**
 * Klipy's REST API. Klipy's public docs were not reachable while writing
 * this class, so its request/response shape below is an ASSUMPTION rather
 * than a verified contract — modeled on the Tenor-compatible shape Klipy
 * advertises (api_key as a path segment, cursor-based paging, a nested
 * `images`-style rendition object per GIF). Every URL, param name, and
 * response field lives in this one class so correcting any of it later (once
 * a real key + real response are available) never touches GifSearchService,
 * the registry, or the controller.
 */
class KlipyProvider implements GifProvider
{
    private const BASE_URL = 'https://api.klipy.co/api/v1';

    public function key(): string
    {
        return 'klipy';
    }

    public function displayName(): string
    {
        return 'Klipy';
    }

    public function enabled(): bool
    {
        return (bool) config('services.klipy.enabled');
    }

    public function search(string $query, int $limit, ?string $cursor): GifResultPage
    {
        $response = $this->request('/gifs/search', [
            'q'        => $query,
            'per_page' => $limit,
            'page'     => $cursor ?? '1',
        ]);

        return $this->toPage($response);
    }

    public function trending(int $limit, ?string $cursor): GifResultPage
    {
        $response = $this->request('/gifs/trending', [
            'per_page' => $limit,
            'page'     => $cursor ?? '1',
        ]);

        return $this->toPage($response);
    }

    public function allowedHosts(): array
    {
        return ['cdn.klipy.co', 'media.klipy.co'];
    }

    public function attribution(): ?string
    {
        // Klipy's ToS requires sponsored results to render unfiltered/unreordered,
        // but does not require an attribution line the way GIPHY's does.
        return null;
    }

    private function request(string $path, array $params): \Illuminate\Http\Client\Response
    {
        $apiKey = config('services.klipy.api_key');

        $response = Http::get(self::BASE_URL . '/' . $apiKey . $path, $params);

        if ($response->status() === 429) {
            throw new GifRateLimitedException('klipy rate limited');
        }

        return $response->throw();
    }

    private function toPage(\Illuminate\Http\Client\Response $response): GifResultPage
    {
        $data = $response->json('data') ?? [];

        $items = array_map(function (array $gif) {
            $images = $gif['images'] ?? [];
            $preview = $images['preview']['webp'] ?? $images['preview']['url'] ?? null;
            $full = $images['original']['url'] ?? $images['original']['gif'] ?? null;
            $dims = $images['original'] ?? [];

            return [
                'id'          => (string) ($gif['id'] ?? ''),
                'title'       => $gif['title'] ?? '',
                'preview_url' => $preview,
                'full_url'    => $full,
                'width'       => isset($dims['width']) ? (int) $dims['width'] : null,
                'height'      => isset($dims['height']) ? (int) $dims['height'] : null,
            ];
        }, $data);

        $nextCursor = $response->json('next_cursor') ?? $response->json('next');

        return new GifResultPage($items, $nextCursor !== null ? (string) $nextCursor : null);
    }
}
