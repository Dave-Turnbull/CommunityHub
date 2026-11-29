<?php

namespace App\Support\Gifs;

/**
 * A GIF provider (Giphy, Klipy, ...) — a capability *provider* in the same
 * spirit as App\Support\Capabilities\Feature, but for the GIF picker rather
 * than the channel-type system. Every implementation isolates its own
 * endpoint URLs, query params, and response parsing so correcting one
 * provider's API shape never touches another's.
 */
interface GifProvider
{
    /** Short machine key, e.g. 'giphy' — used in routes, cache keys, and cooldown flags. */
    public function key(): string;

    /** Human label shown in the provider tab switcher, e.g. "GIPHY". */
    public function displayName(): string;

    /** Whether this provider has an API key configured and hasn't been disabled outright. */
    public function enabled(): bool;

    public function search(string $query, int $limit, ?string $cursor): GifResultPage;

    public function trending(int $limit, ?string $cursor): GifResultPage;

    /**
     * CDN hostnames a `full_url`/preview URL from this provider is allowed to
     * resolve to — checked before the backend ever fetches a GIF's bytes on
     * the user's behalf (GifSearchService::fetchForSend), so a tampered or
     * malicious URL can never make this server issue an arbitrary outbound
     * request.
     */
    public function allowedHosts(): array;

    /** Attribution text required to render alongside this provider's results, if any. */
    public function attribution(): ?string;
}
