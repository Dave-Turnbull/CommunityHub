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
            $pinnedIp = self::assertSafeUrl($current);

            // CURLOPT_RESOLVE pins the connection to the exact IP that was
            // just validated — without it curl re-resolves the hostname,
            // and a DNS-rebinding attacker can answer with a public address
            // for the validation lookup and a private one for the fetch.
            // 'stream' keeps the body out of memory so readWithCap's
            // mid-download abort is real rather than after-the-fact.
            $parts = parse_url($current);
            $port = $parts['port'] ?? (strtolower($parts['scheme'] ?? 'http') === 'https' ? 443 : 80);

            $response = Http::withOptions([
                'allow_redirects' => false,
                'stream'          => true,
                'curl'            => [CURLOPT_RESOLVE => [sprintf('%s:%d:%s', $parts['host'], $port, $pinnedIp)]],
            ])->get($current);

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

    /** @return string the validated public IP the connection must be pinned to */
    public static function assertSafeUrl(string $url): string
    {
        $parts = parse_url($url);
        $scheme = strtolower($parts['scheme'] ?? '');
        $host = $parts['host'] ?? null;

        if (! in_array($scheme, ['http', 'https'], true) || ! $host) {
            throw new \InvalidArgumentException('Only http/https URLs are allowed.');
        }

        $ips = PrivateNetworkGuard::resolveToIps(trim($host, '[]'));

        if ($ips === []) {
            throw new \InvalidArgumentException('That URL points at a disallowed address.');
        }

        foreach ($ips as $ip) {
            if (PrivateNetworkGuard::ipIsPrivate($ip)) {
                throw new \InvalidArgumentException('That URL points at a disallowed address.');
            }
        }

        return $ips[0];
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
