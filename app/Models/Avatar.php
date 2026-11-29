<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Casts\Attribute;
use Illuminate\Database\Eloquent\Concerns\HasUuids;
use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Database\Eloquent\Model;

/**
 * An uploaded user/room/conversation avatar — see docs/avatars.md.
 * `owner_type`/`owner_id` record what it belongs to (`user`, `room` or
 * `conversation`, matching AvatarService::PURPOSES); unlike Attachment,
 * there's no FK to a specific model since the three owner types don't share
 * a table. `path` is the disk-relative location on the private `local`
 * disk, never sent to the client; `url` is always derived from the gated
 * serving route.
 */
class Avatar extends Model
{
    use HasFactory, HasUuids;

    protected $fillable = ['owner_type', 'owner_id', 'path', 'mime_type'];

    protected $hidden = ['path'];
    protected $appends = ['url'];

    protected function url(): Attribute
    {
        return Attribute::get(fn () => route('avatars.show', ['avatar' => $this->id]));
    }

    /**
     * Extracts the avatar id from a URL previously produced by `url()`
     * above, or null if it doesn't match that shape — used by
     * AvatarService to tell "this was a previously-uploaded avatar, safe to
     * clean up" apart from an arbitrary remote URL a user typed in by hand.
     */
    public static function idFromUrl(?string $url): ?string
    {
        if (blank($url)) {
            return null;
        }

        $path = parse_url($url, PHP_URL_PATH) ?: '';

        return preg_match('#/avatars/([0-9a-fA-F-]{36})$#', $path, $matches) ? $matches[1] : null;
    }
}
