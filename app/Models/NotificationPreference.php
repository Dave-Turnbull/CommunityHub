<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Concerns\HasUuids;
use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

class NotificationPreference extends Model
{
    use HasFactory, HasUuids;

    protected $fillable = ['user_id', 'category', 'email', 'in_app'];

    protected function casts(): array
    {
        return [
            'email'  => 'boolean',
            'in_app' => 'boolean',
        ];
    }

    /**
     * The only categories that exist today, at the user (global) level.
     * `room_message` and `mention` also support a per-user-per-channel
     * override (ChannelNotificationSetting) and a room-level default
     * (RoomNotificationDefault) — see `for()`'s resolution order and
     * docs/notifications.md's "Preferences".
     */
    public const DEFAULTS = [
        'room_invite'    => ['email' => true,  'in_app' => true],
        'room_message'   => ['email' => false, 'in_app' => false],
        'direct_message' => ['email' => false, 'in_app' => true],
        'comment_reply'  => ['email' => false, 'in_app' => true],
        'mention'        => ['email' => false, 'in_app' => true],
    ];

    /**
     * Categories whose `in_app` can never be turned off — direct messages
     * are the app's inbox now that notifications live on the Messages page
     * (see NotificationFeed), so hiding them entirely isn't an option.
     * Enforced both here (a floor under whatever's stored) and in
     * NotificationPreferenceController::update (rejects the write outright).
     */
    public const IN_APP_LOCKED = ['direct_message'];

    public function user(): BelongsTo
    {
        return $this->belongsTo(User::class);
    }

    /**
     * Effective preference for a user/category. Resolution order, most to
     * least specific:
     *   1. the user's channel override ($channel given)
     *   2. the user's global override row
     *   3. the room default, keyed by $channel->room_id ($channel given)
     *   4. DEFAULTS
     * IN_APP_LOCKED is a floor applied on top regardless of which tier
     * resolved. See docs/notifications.md's "Preferences".
     */
    public static function for(string $userId, string $category, ?Channel $channel = null): array
    {
        $preference = null;

        if ($channel !== null) {
            $channelOverride = ChannelNotificationSetting::where('user_id', $userId)
                ->where('channel_id', $channel->id)
                ->where('category', $category)
                ->first();

            if ($channelOverride) {
                $preference = ['email' => $channelOverride->email, 'in_app' => $channelOverride->in_app];
            }
        }

        if ($preference === null) {
            $override = static::where('user_id', $userId)->where('category', $category)->first();

            if ($override) {
                $preference = ['email' => $override->email, 'in_app' => $override->in_app];
            }
        }

        if ($preference === null && $channel !== null) {
            $roomDefault = RoomNotificationDefault::where('room_id', $channel->room_id)
                ->where('category', $category)
                ->first();

            if ($roomDefault) {
                $preference = ['email' => $roomDefault->email, 'in_app' => $roomDefault->in_app];
            }
        }

        $preference ??= static::DEFAULTS[$category];

        if (in_array($category, static::IN_APP_LOCKED, true)) {
            $preference['in_app'] = true;
        }

        return $preference;
    }
}
