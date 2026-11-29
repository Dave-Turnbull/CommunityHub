<?php

namespace App\Support\Gifs;

use Illuminate\Support\Facades\Http;

/**
 * SSRF-guarded byte fetcher for an arbitrary (non-provider-allowlisted) URL
 * — backs GifFavoriteService::add() when a favorite is saved from a custom
 * list entry rather than a GIF-provider result. Redirects are followed
 * manually (allow_redirects disabled) so every hop's host is re-validated
 * against PrivateNetworkGuard before being requested — a public-looking URL
 * can still 3xx to an internal address.
 */
class SafeUrlFetcher
{
    private const MAX_REDIRECTS = 3;
    private const CHUNK_SIZE = 8192;

    public const ALLOWED_CONTENT_TYPES = [
        'image/gif', 'image/webp', 'image/png', 'image/jpeg',
        'video/mp4', 'video/webm',
    ];

    /**
     * @return array{contents: string, mime_type: string}
     *
     * @throws \InvalidArgumentException on an unsafe scheme/host, too many
     *         redirects, a disallowed content-type, or a response over
     *         $maxBytes — streaming stops as soon as the cap is crossed
     *         rather than buffering the full body first.
     */
    public static function fetch(string $url, int $maxBytes): array
    {
        $current = $url;

        for ($hop = 0; $hop <= self::MAX_REDIRECTS; $hop++) {
            self::assertSafeUrl($current);

            $response = Http::withOptions(['allow_redirects' => false])->get($current);

            if (in_array($response->status(), [301, 302, 303, 307, 308], true)) {
                $location = $response->header('Location');
                if (! $location) {
                    throw new \InvalidArgumentException('Redirect with no Location header.');
                }
                $current = self::resolveRedirectUrl($current, $location);
                continue;
            }

            if (! $response->successful()) {
                throw new \InvalidArgumentException('Could not fetch that URL.');
            }

            $contentType = self::normalizeContentType($response->header('Content-Type'));
            if (! in_array($contentType, self::ALLOWED_CONTENT_TYPES, true)) {
                throw new \InvalidArgumentException('That URL is not an image or video CommunityHub can save.');
            }

            $contents = self::readWithCap($response, $maxBytes);

            return ['contents' => $contents, 'mime_type' => $contentType];
        }

        throw new \InvalidArgumentException('Too many redirects.');
    }

    public static function assertSafeUrl(string $url): void
    {
        $parts = parse_url($url);
        $scheme = strtolower($parts['scheme'] ?? '');
        $host = $parts['host'] ?? null;

        if (! in_array($scheme, ['http', 'https'], true) || ! $host) {
            throw new \InvalidArgumentException('Only http/https URLs are allowed.');
        }

        if (PrivateNetworkGuard::hostIsPrivate($host)) {
            throw new \InvalidArgumentException('That URL points at a disallowed address.');
        }
    }

    private static function readWithCap(\Illuminate\Http\Client\Response $response, int $maxBytes): string
    {
        $stream = $response->toPsrResponse()->getBody();
        $contents = '';

        try {
            while (! $stream->eof()) {
                $contents .= $stream->read(self::CHUNK_SIZE);
                if (strlen($contents) > $maxBytes) {
                    throw new \InvalidArgumentException('That file is larger than the upload size limit.');
                }
            }
        } finally {
            if ($stream->isSeekable() || method_exists($stream, 'close')) {
                $stream->close();
            }
        }

        return $contents;
    }

    private static function resolveRedirectUrl(string $base, string $location): string
    {
        if (str_starts_with($location, 'http://') || str_starts_with($location, 'https://')) {
            return $location;
        }

        $baseParts = parse_url($base);
        $origin = ($baseParts['scheme'] ?? 'http') . '://' . ($baseParts['host'] ?? '');
        if (isset($baseParts['port'])) {
            $origin .= ':' . $baseParts['port'];
        }

        return $origin . (str_starts_with($location, '/') ? $location : '/' . $location);
    }

    private static function normalizeContentType(?string $raw): string
    {
        return strtolower(trim(explode(';', $raw ?? '')[0]));
    }
}
