<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Concerns\HasUuids;
use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

class RoomNotificationDefault extends Model
{
    use HasFactory, HasUuids;

    /** The only categories a room-level default may be set for — see docs/notifications.md. */
    public const CATEGORIES = ['room_message', 'mention'];

    protected $fillable = ['room_id', 'category', 'email', 'in_app'];

    protected function casts(): array
    {
        return [
            'email'  => 'boolean',
            'in_app' => 'boolean',
        ];
    }

    public function room(): BelongsTo
    {
        return $this->belongsTo(Room::class);
    }
}
