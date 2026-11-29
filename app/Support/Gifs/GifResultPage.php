<?php

namespace App\Support\Gifs;

/**
 * One page of normalized GIF results from a provider. `items` is a list of
 * `{id, title, preview_url, full_url, width, height}` arrays — the shape
 * every GifProvider implementation normalizes its own API response into, so
 * nothing above the provider layer ever branches on which provider answered.
 */
class GifResultPage
{
    public function __construct(
        public readonly array $items,
        public readonly ?string $nextCursor,
    ) {
    }

    public function toArray(): array
    {
        return [
            'items'       => $this->items,
            'next_cursor' => $this->nextCursor,
        ];
    }
}
