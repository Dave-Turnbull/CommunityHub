<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Concerns\HasUuids;
use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

class RoomMember extends Model
{
    use HasFactory, HasUuids;

    protected $fillable = ['room_id', 'user_id', 'nickname', 'joined_at'];

    protected function casts(): array
    {
        return ['joined_at' => 'datetime'];
    }

    /** Column subset shared by Web\ChannelController::show's `members` prop and RoomMemberJoined's payload. */
    public const USER_COLUMNS = ['id', 'username', 'display_name', 'avatar_url', 'status', 'custom_status'];

    public function room(): BelongsTo { return $this->belongsTo(Room::class); }
    public function user(): BelongsTo { return $this->belongsTo(User::class); }

    public static function memberUserPayload(self $member): array
    {
        return $member->loadMissing('user')->user->only(self::USER_COLUMNS);
    }
}
