<?php

namespace App\Support\Gifs;

/**
 * Pure IP-range classification — the actual SSRF defense behind
 * SafeUrlFetcher. Deliberately has no outbound HTTP of its own (beyond DNS
 * resolution for a real hostname) so it's unit-testable without Http::fake.
 * Used only for an arbitrary (non-provider-allowlisted) URL — a known
 * provider's CDN host is still checked against that provider's own
 * allowedHosts() list instead, see GifFavoriteService.
 */
class PrivateNetworkGuard
{
    /**
     * True if $host — a real hostname, OR an IP literal in any form a
     * browser/curl would also accept (dotted-decimal, a bare decimal
     * integer, hex/octal octets, or an IPv6 literal including an
     * IPv4-mapped one like ::ffff:10.0.0.1) — resolves to at least one
     * address inside a private, loopback, link-local, multicast, or other
     * non-public range.
     */
    public static function hostIsPrivate(string $host): bool
    {
        $ips = self::resolveToIps($host);

        if ($ips === []) {
            // Couldn't resolve at all — fail closed rather than let an
            // unresolvable host slip through as "safe".
            return true;
        }

        foreach ($ips as $ip) {
            if (self::ipIsPrivate($ip)) {
                return true;
            }
        }

        return false;
    }

    /** @return string[] every IP address $host resolves to — itself, if it already is one. */
    public static function resolveToIps(string $host): array
    {
        $literal = self::normalizeIpLiteral($host);
        if ($literal !== null) {
            return [$literal];
        }

        $ips = [];

        foreach (@dns_get_record($host, DNS_A) ?: [] as $record) {
            if (! empty($record['ip'])) {
                $ips[] = $record['ip'];
            }
        }

        foreach (@dns_get_record($host, DNS_AAAA) ?: [] as $record) {
            if (! empty($record['ipv6'])) {
                $ips[] = $record['ipv6'];
            }
        }

        if ($ips === []) {
            $resolved = @gethostbyname($host);
            if ($resolved !== $host && filter_var($resolved, FILTER_VALIDATE_IP)) {
                $ips[] = $resolved;
            }
        }

        return $ips;
    }

    public static function ipIsPrivate(string $ip): bool
    {
        $unwrapped = self::unwrapIpv4MappedIpv6($ip);
        if ($unwrapped !== null) {
            $ip = $unwrapped;
        }

        if (filter_var($ip, FILTER_VALIDATE_IP, FILTER_FLAG_IPV4)) {
            return self::ipv4IsPrivate($ip);
        }

        if (filter_var($ip, FILTER_VALIDATE_IP, FILTER_FLAG_IPV6)) {
            return self::ipv6IsPrivate($ip);
        }

        return true;
    }

    /**
     * Accepts any IP literal form a browser/curl would resolve, including
     * ones commonly used to dodge a naive string-based SSRF filter: a bare
     * decimal integer ("2130706433" == 127.0.0.1), hex octets
     * ("0x7f.0x0.0x0.0x1" or the collapsed "0x7f000001"), and octal octets
     * ("0177.0.0.1"). Returns null when $host isn't an IP literal at all
     * (i.e. it's a real hostname needing DNS resolution).
     */
    public static function normalizeIpLiteral(string $host): ?string
    {
        $host = trim($host, '[]');

        if (filter_var($host, FILTER_VALIDATE_IP)) {
            return $host;
        }

        if (! preg_match('/^(0x[0-9a-f]+|[0-9]+)(\.(0x[0-9a-f]+|[0-9]+)){0,3}$/i', $host)) {
            return null;
        }

        $parts = explode('.', $host);
        $nums = [];
        foreach ($parts as $part) {
            $lower = strtolower($part);
            if (str_starts_with($lower, '0x')) {
                $nums[] = hexdec($lower);
            } elseif (strlen($part) > 1 && $part[0] === '0') {
                $nums[] = octdec($part);
            } else {
                $nums[] = (int) $part;
            }
        }

        $count = count($nums);

        if ($count === 1) {
            $value = $nums[0];
            if ($value < 0 || $value > 4294967295) {
                return null;
            }

            return long2ip((int) $value);
        }

        if ($count === 4) {
            foreach ($nums as $n) {
                if ($n < 0 || $n > 255) {
                    return null;
                }
            }

            return implode('.', $nums);
        }

        // 2/3-part short forms (e.g. "127.1") are rare enough that
        // rejecting them outright (falls through to DNS, which fails, so
        // the request is rejected anyway) is an acceptable fail-closed
        // outcome rather than added complexity.
        return null;
    }

    private static function unwrapIpv4MappedIpv6(string $ip): ?string
    {
        if (! str_contains($ip, ':')) {
            return null;
        }

        $packed = @inet_pton($ip);
        if ($packed === false || strlen($packed) !== 16) {
            return null;
        }

        $prefix = substr($packed, 0, 10);
        $tag = substr($packed, 10, 2);

        if ($prefix === str_repeat("\x00", 10) && in_array($tag, ["\xff\xff", "\x00\x00"], true)) {
            return inet_ntop(substr($packed, 12, 4)) ?: null;
        }

        return null;
    }

    private static function ipv4IsPrivate(string $ip): bool
    {
        $long = ip2long($ip);
        if ($long === false) {
            return true;
        }
        $long = $long & 0xFFFFFFFF;

        $ranges = [
            ['0.0.0.0', 8],
            ['10.0.0.0', 8],
            ['100.64.0.0', 10],
            ['127.0.0.0', 8],
            ['169.254.0.0', 16],
            ['172.16.0.0', 12],
            ['192.0.0.0', 24],
            ['192.0.2.0', 24],
            ['192.88.99.0', 24],
            ['192.168.0.0', 16],
            ['198.18.0.0', 15],
            ['198.51.100.0', 24],
            ['203.0.113.0', 24],
            ['224.0.0.0', 4],
            ['240.0.0.0', 4],
            ['255.255.255.255', 32],
        ];

        foreach ($ranges as [$base, $bits]) {
            $mask = $bits === 0 ? 0 : ((~0 << (32 - $bits)) & 0xFFFFFFFF);
            $baseLong = ip2long($base) & 0xFFFFFFFF;
            if (($long & $mask) === ($baseLong & $mask)) {
                return true;
            }
        }

        return false;
    }

    private static function ipv6IsPrivate(string $ip): bool
    {
        $packed = inet_pton($ip);
        if ($packed === false) {
            return true;
        }

        if ($packed === inet_pton('::1') || $packed === inet_pton('::')) {
            return true;
        }

        $firstByte = ord($packed[0]);

        if (($firstByte & 0xfe) === 0xfc) { // fc00::/7 — unique local
            return true;
        }

        if ($firstByte === 0xfe && (ord($packed[1]) & 0xc0) === 0x80) { // fe80::/10
            return true;
        }

        if ($firstByte === 0xff) { // ff00::/8 — multicast
            return true;
        }

        return false;
    }
}
