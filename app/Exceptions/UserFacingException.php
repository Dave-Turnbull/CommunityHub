<?php

namespace App\Exceptions;

/**
 * The one exception type whose message is safe to show an end user verbatim.
 * Services throw it (plain language, no internals) and Api controllers catch
 * exactly it to produce a 422 {message}. Anything else that escapes a
 * service — a Guzzle error, a misconfiguration, a bug — is deliberately NOT
 * caught by that pattern: it bubbles to Laravel's handler, which logs the
 * developer-aimed detail and returns a generic 500 the frontend turns into
 * its own fallback sentence. Never put a URL, class name, or library message
 * in a UserFacingException's message. See docs/service-layer.md's
 * "User-facing errors".
 */
class UserFacingException extends \RuntimeException
{
}
