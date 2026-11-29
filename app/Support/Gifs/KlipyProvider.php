<?php

namespace App\Support\Gifs;

use Illuminate\Support\Facades\Http;

/**
 * Klipy's REST API, per docs.klipy.com: app key as a path segment
 * (/api/v1/{app_key}/gifs/...), page-based paging (page/per_page), items
 * under data.data[] each carrying a `file` rendition map (hd/md/sm, each
 * with gif/webp/mp4 variants). Rendition sub-shapes haven't been exercised
 * against a live key yet; everything about the contract lives in this one
 * class so an adjustment never touches GifSearchService, the registry, or
 * the controller. Klipy ToS: media URLs must be used exactly as returned.
 */
class KlipyProvider implements GifProvider
{
    private const BASE_URL = 'https://api.klipy.com/api/v1';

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
        return ['static.klipy.com', 'static1.klipy.com', 'static2.klipy.com'];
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
        $items = array_map(function (array $gif) {
            $file = $gif['file'] ?? [];
            $sm = $file['sm'] ?? $file['md'] ?? [];
            $hd = $file['hd'] ?? $file['md'] ?? $file['sm'] ?? [];

            return [
                'id'          => (string) ($gif['id'] ?? $gif['slug'] ?? ''),
                'title'       => $gif['title'] ?? '',
                'preview_url' => $this->variantUrl($sm, ['webp', 'gif']),
                'full_url'    => $this->variantUrl($hd, ['gif', 'webp', 'mp4']),
                'width'       => isset($hd['gif']['width']) ? (int) $hd['gif']['width'] : null,
                'height'      => isset($hd['gif']['height']) ? (int) $hd['gif']['height'] : null,
            ];
        }, $response->json('data.data') ?? []);

        $page = (int) ($response->json('data.current_page') ?? 1);
        $hasNext = (bool) ($response->json('data.has_next') ?? false);

        return new GifResultPage($items, $hasNext ? (string) ($page + 1) : null);
    }

    /** A rendition size's URL in the first format present, tolerating both
     *  ['gif' => ['url' => ...]] and ['gif' => '<url>'] shapes. */
    private function variantUrl(array $size, array $formats): ?string
    {
        foreach ($formats as $format) {
            $v = $size[$format] ?? null;
            if (is_string($v)) {
                return $v;
            }
            if (is_array($v) && isset($v['url'])) {
                return $v['url'];
            }
        }

        return null;
    }
}
