<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Casts\Attribute;
use Illuminate\Database\Eloquent\Concerns\HasUuids;
use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

/**
 * A permanent, server-stored copy of a GIF/clip a user saved — see
 * App\Services\GifFavoriteService and docs/gif-picker.md. `path` is the
 * disk-relative location on the private `local` disk, same convention as
 * Attachment — never sent to the client; `url` is always derived from the
 * gated serving route instead.
 */
class GifFavorite extends Model
{
    use HasFactory, HasUuids;

    protected $fillable = [
        'user_id', 'path', 'mime_type', 'width', 'height', 'source_url', 'source_provider', 'title',
    ];

    protected $hidden = ['path'];
    protected $appends = ['url'];

    protected function casts(): array
    {
        return [
            'width'  => 'integer',
            'height' => 'integer',
        ];
    }

    protected function url(): Attribute
    {
        return Attribute::get(fn () => route('gif-favorites.show', ['favorite' => $this->id]));
    }

    public function user(): BelongsTo
    {
        return $this->belongsTo(User::class);
    }
}
