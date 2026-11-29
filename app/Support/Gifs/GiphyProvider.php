<?php

namespace App\Support\Gifs;

use Illuminate\Support\Facades\Http;

/**
 * GIPHY's REST API (https://developers.giphy.com/docs/api/). All of its
 * URL/param/response-shape specifics live here so a future correction (an
 * endpoint rename, a field move) never touches GifSearchService or the other
 * provider.
 */
class GiphyProvider implements GifProvider
{
    public function key(): string
    {
        return 'giphy';
    }

    public function displayName(): string
    {
        return 'GIPHY';
    }

    public function enabled(): bool
    {
        return (bool) config('services.giphy.enabled');
    }

    public function search(string $query, int $limit, ?string $cursor): GifResultPage
    {
        $offset = (int) ($cursor ?? 0);

        $response = $this->request('https://api.giphy.com/v1/gifs/search', [
            'q'      => $query,
            'limit'  => $limit,
            'offset' => $offset,
            'rating' => 'pg-13',
        ]);

        return $this->toPage($response, $limit, $offset);
    }

    public function trending(int $limit, ?string $cursor): GifResultPage
    {
        $offset = (int) ($cursor ?? 0);

        $response = $this->request('https://api.giphy.com/v1/gifs/trending', [
            'limit'  => $limit,
            'offset' => $offset,
            'rating' => 'pg-13',
        ]);

        return $this->toPage($response, $limit, $offset);
    }

    public function allowedHosts(): array
    {
        return ['media.giphy.com', 'media0.giphy.com', 'media1.giphy.com', 'media2.giphy.com', 'media3.giphy.com', 'media4.giphy.com'];
    }

    public function attribution(): ?string
    {
        return 'Powered by GIPHY';
    }

    private function request(string $url, array $params): \Illuminate\Http\Client\Response
    {
        $response = Http::get($url, [...$params, 'api_key' => config('services.giphy.api_key')]);

        if ($response->status() === 429) {
            throw new GifRateLimitedException('giphy rate limited');
        }

        return $response->throw();
    }

    /** Giphy's `images` object has many renditions — fixed_width/original cover the normalized shape cleanly. */
    private function toPage(\Illuminate\Http\Client\Response $response, int $limit, int $offset): GifResultPage
    {
        $data = $response->json('data') ?? [];

        $items = array_map(function (array $gif) {
            $images = $gif['images'] ?? [];
            $preview = $images['fixed_width_small']['webp'] ?? $images['fixed_width_small']['url'] ?? $images['preview_gif']['url'] ?? null;
            $full = $images['original']['url'] ?? $images['downsized']['url'] ?? null;
            $dims = $images['original'] ?? [];

            return [
                'id'          => (string) $gif['id'],
                'title'       => $gif['title'] ?? '',
                'preview_url' => $preview,
                'full_url'    => $full,
                'width'       => isset($dims['width']) ? (int) $dims['width'] : null,
                'height'      => isset($dims['height']) ? (int) $dims['height'] : null,
            ];
        }, $data);

        $totalCount = $response->json('pagination.total_count');
        $nextOffset = $offset + $limit;
        $hasMore = $totalCount === null ? count($items) === $limit : $nextOffset < $totalCount;

        return new GifResultPage($items, $hasMore ? (string) $nextOffset : null);
    }
}
