<?php

namespace App\Support\Gifs;

/** Thrown by a GifProvider implementation when the upstream API answers 429. */
class GifRateLimitedException extends \RuntimeException
{
}
