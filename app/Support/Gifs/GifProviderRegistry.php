<?php

namespace App\Support\Gifs;

/**
 * Lists enabled GIF providers in config-defined priority order (Giphy first
 * — see config/services.php's `gif_provider_priority`). A provider with no
 * API key configured is registered but not "enabled" (see
 * GifProvider::enabled()) — it never appears in listings/search.
 */
class GifProviderRegistry
{
    /** @var GifProvider[] */
    private array $providers;

    public function __construct(GiphyProvider $giphy, KlipyProvider $klipy)
    {
        $byKey = [
            'giphy' => $giphy,
            'klipy' => $klipy,
        ];

        $priority = config('services.gif_provider_priority', ['giphy', 'klipy']);
        $this->providers = array_values(array_filter(array_map(
            fn (string $key) => $byKey[$key] ?? null,
            $priority
        )));
    }

    /** @return GifProvider[] Every registered provider, in priority order, regardless of enabled(). */
    public function all(): array
    {
        return $this->providers;
    }

    /** @return GifProvider[] Only providers with a key configured. */
    public function enabled(): array
    {
        return array_values(array_filter($this->providers, fn (GifProvider $p) => $p->enabled()));
    }

    public function find(string $key): ?GifProvider
    {
        foreach ($this->providers as $provider) {
            if ($provider->key() === $key) {
                return $provider;
            }
        }

        return null;
    }
}
