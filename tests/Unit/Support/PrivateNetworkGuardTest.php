<?php

namespace Tests\Unit\Support;

use App\Support\Gifs\PrivateNetworkGuard;
use Tests\TestCase;

/**
 * Pure IP-range classification coverage for the SSRF guard behind
 * SafeUrlFetcher — see docs/gif-picker.md's "Custom lists". No HTTP, no
 * RefreshDatabase.
 */
class PrivateNetworkGuardTest extends TestCase
{
    public function test_ordinary_public_ips_are_not_private(): void
    {
        $this->assertFalse(PrivateNetworkGuard::ipIsPrivate('93.184.216.34'));
        $this->assertFalse(PrivateNetworkGuard::ipIsPrivate('8.8.8.8'));
    }

    public function test_loopback_and_private_ipv4_ranges_are_rejected(): void
    {
        $this->assertTrue(PrivateNetworkGuard::ipIsPrivate('127.0.0.1'));
        $this->assertTrue(PrivateNetworkGuard::ipIsPrivate('10.0.0.1'));
        $this->assertTrue(PrivateNetworkGuard::ipIsPrivate('172.16.5.5'));
        $this->assertTrue(PrivateNetworkGuard::ipIsPrivate('192.168.1.1'));
        $this->assertTrue(PrivateNetworkGuard::ipIsPrivate('169.254.169.254')); // cloud metadata endpoint
        $this->assertTrue(PrivateNetworkGuard::ipIsPrivate('0.0.0.0'));
    }

    public function test_ipv6_loopback_link_local_and_unique_local_are_rejected(): void
    {
        $this->assertTrue(PrivateNetworkGuard::ipIsPrivate('::1'));
        $this->assertTrue(PrivateNetworkGuard::ipIsPrivate('fe80::1'));
        $this->assertTrue(PrivateNetworkGuard::ipIsPrivate('fc00::1'));
        $this->assertTrue(PrivateNetworkGuard::ipIsPrivate('fd12:3456:789a::1'));
    }

    public function test_ordinary_public_ipv6_is_not_private(): void
    {
        $this->assertFalse(PrivateNetworkGuard::ipIsPrivate('2606:4700:4700::1111'));
    }

    public function test_ipv4_mapped_ipv6_unwraps_to_the_embedded_address(): void
    {
        $this->assertTrue(PrivateNetworkGuard::ipIsPrivate('::ffff:10.0.0.1'));
        $this->assertTrue(PrivateNetworkGuard::ipIsPrivate('::ffff:127.0.0.1'));
        $this->assertFalse(PrivateNetworkGuard::ipIsPrivate('::ffff:93.184.216.34'));
    }

    public function test_decimal_ip_literal_normalizes_to_loopback(): void
    {
        // 2130706433 == 127.0.0.1
        $this->assertSame('127.0.0.1', PrivateNetworkGuard::normalizeIpLiteral('2130706433'));
        $this->assertTrue(PrivateNetworkGuard::hostIsPrivate('2130706433'));
    }

    public function test_hex_octet_ip_literal_normalizes_to_loopback(): void
    {
        $this->assertSame('127.0.0.1', PrivateNetworkGuard::normalizeIpLiteral('0x7f.0x0.0x0.0x1'));
        $this->assertTrue(PrivateNetworkGuard::hostIsPrivate('0x7f.0x0.0x0.0x1'));
    }

    public function test_collapsed_hex_ip_literal_normalizes_to_loopback(): void
    {
        // 0x7f000001 == 127.0.0.1
        $this->assertSame('127.0.0.1', PrivateNetworkGuard::normalizeIpLiteral('0x7f000001'));
        $this->assertTrue(PrivateNetworkGuard::hostIsPrivate('0x7f000001'));
    }

    public function test_octal_octet_ip_literal_normalizes_to_loopback(): void
    {
        // 0177 octal == 127 decimal
        $this->assertSame('127.0.0.1', PrivateNetworkGuard::normalizeIpLiteral('0177.0.0.1'));
    }

    public function test_a_real_hostname_is_not_treated_as_an_ip_literal(): void
    {
        $this->assertNull(PrivateNetworkGuard::normalizeIpLiteral('example.com'));
    }

    public function test_an_unresolvable_host_fails_closed_as_private(): void
    {
        $this->assertTrue(PrivateNetworkGuard::hostIsPrivate('this-host-does-not-exist.invalid'));
    }
}
