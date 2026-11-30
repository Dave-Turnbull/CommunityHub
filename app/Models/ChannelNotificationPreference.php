<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Concerns\HasUuids;
use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

class ChannelNotificationPreference extends Model
{
    use HasFactory, HasUuids;

    protected $fillable = ['user_id', 'channel_id', 'category', 'email', 'in_app', 'push'];

    protected function casts(): array
    {
        return [
            'email'  => 'boolean',
            'in_app' => 'boolean',
            'push'   => 'boolean',
        ];
    }

    /** The only categories a per-channel override exists for — see docs/notifications.md. */
    public const CATEGORIES = ['room_message', 'mention'];

    public function user(): BelongsTo
    {
        return $this->belongsTo(User::class);
    }

    public function channel(): BelongsTo
    {
        return $this->belongsTo(Channel::class);
    }
}
