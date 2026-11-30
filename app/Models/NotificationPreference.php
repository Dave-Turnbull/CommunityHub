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
     * Room-by-room and channel-by-channel categories/defaults are planned
     * but not implemented — see CLAUDE.md "## Planned work".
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

    /** Effective preference for a user/category: their override, or the default. */
    public static function for(string $userId, string $category): array
    {
        $override = static::where('user_id', $userId)->where('category', $category)->first();

        $preference = $override
            ? ['email' => $override->email, 'in_app' => $override->in_app]
            : static::DEFAULTS[$category];

        if (in_array($category, static::IN_APP_LOCKED, true)) {
            $preference['in_app'] = true;
        }

        return $preference;
    }

    /**
     * The channel-aware resolution chain — a strict superset of for(), used
     * only for channel-scoped categories (today: room_message, mention).
     * Precedence, highest first: the user's own per-channel override →
     * the user's own global NotificationPreference row → the room's
     * default for this category → DEFAULTS. A global row or a room default
     * row is all-or-nothing per category, same as for(); only the channel
     * override layer is a true per-delivery tri-state — a null email/in_app
     * on that row falls through to whatever the layers below resolved,
     * rather than replacing it. See docs/notifications.md's
     * "Preference layers".
     */
    public static function forChannel(string $userId, string $category, \App\Models\Channel $channel): array
    {
        $resolved = static::DEFAULTS[$category];

        $roomDefault = RoomNotificationDefault::where('room_id', $channel->room_id)
            ->where('category', $category)
            ->first();

        if ($roomDefault) {
            $resolved = ['email' => $roomDefault->email, 'in_app' => $roomDefault->in_app];
        }

        $userOverride = static::where('user_id', $userId)->where('category', $category)->first();

        if ($userOverride) {
            $resolved = ['email' => $userOverride->email, 'in_app' => $userOverride->in_app];
        }

        $channelOverride = ChannelNotificationPreference::where('user_id', $userId)
            ->where('channel_id', $channel->id)
            ->where('category', $category)
            ->first();

        if ($channelOverride) {
            if (! is_null($channelOverride->email)) {
                $resolved['email'] = $channelOverride->email;
            }
            if (! is_null($channelOverride->in_app)) {
                $resolved['in_app'] = $channelOverride->in_app;
            }
        }

        if (in_array($category, static::IN_APP_LOCKED, true)) {
            $resolved['in_app'] = true;
        }

        return $resolved;
    }
}
