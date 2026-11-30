<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Concerns\HasUuids;
use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

class RoomNotificationDefault extends Model
{
    use HasFactory, HasUuids;

    protected $fillable = ['room_id', 'category', 'email', 'in_app', 'push'];

    protected function casts(): array
    {
        return [
            'email'  => 'boolean',
            'in_app' => 'boolean',
            'push'   => 'boolean',
        ];
    }

    /**
     * The room-relevant categories a room default may exist for — the same
     * set channel-level overrides apply to. See docs/notifications.md's
     * "Preference layers".
     */
    public const CATEGORIES = ['room_message', 'mention'];

    public function room(): BelongsTo
    {
        return $this->belongsTo(Room::class);
    }
}
