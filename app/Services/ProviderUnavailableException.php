<?php

namespace App\Services;

/** Thrown by GifSearchService when a provider is disabled, unknown, or cooling down from a 429. Translated to a 503 by GifController. */
class ProviderUnavailableException extends \RuntimeException
{
}
