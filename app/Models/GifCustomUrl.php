<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Concerns\HasUuids;
use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

/**
 * One URL in a user's custom GIF list — nothing is ever fetched or stored
 * server-side for these; the browser renders the URL directly. See
 * App\Services\GifCustomUrlService and docs/gif-picker.md.
 */
class GifCustomUrl extends Model
{
    use HasFactory, HasUuids;

    protected $fillable = ['user_id', 'url', 'position'];

    protected function casts(): array
    {
        return ['position' => 'integer'];
    }

    public function user(): BelongsTo
    {
        return $this->belongsTo(User::class);
    }
}
