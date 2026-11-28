<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Concerns\HasUuids;
use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

class ChannelNotificationSetting extends Model
{
    use HasFactory, HasUuids;

    /** The only categories a channel-level override may be set for — see docs/notifications.md. */
    public const CATEGORIES = ['room_message', 'mention'];

    protected $fillable = ['user_id', 'channel_id', 'category', 'email', 'in_app'];

    protected function casts(): array
    {
        return [
            'email'  => 'boolean',
            'in_app' => 'boolean',
        ];
    }

    public function user(): BelongsTo
    {
        return $this->belongsTo(User::class);
    }

    public function channel(): BelongsTo
    {
        return $this->belongsTo(Channel::class);
    }
}
