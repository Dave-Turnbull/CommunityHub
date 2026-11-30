<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Concerns\HasUuids;
use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

class NotificationPreference extends Model
{
    use HasFactory, HasUuids;

    protected $fillable = ['user_id', 'category', 'email', 'in_app', 'push'];

    protected function casts(): array
    {
        return [
            'email'  => 'boolean',
            'in_app' => 'boolean',
            'push'   => 'boolean',
        ];
    }

    /**
     * The only categories that exist today, at the user (global) level.
     * Room-by-room and channel-by-channel categories/defaults are planned
     * but not implemented — see CLAUDE.md "## Planned work".
     */
    public const DEFAULTS = [
        'room_invite'    => ['email' => true,  'in_app' => true,  'push' => false],
        'room_message'   => ['email' => false, 'in_app' => false, 'push' => false],
        'direct_message' => ['email' => false, 'in_app' => true,  'push' => false],
        'comment_reply'  => ['email' => false, 'in_app' => true,  'push' => false],
        'mention'        => ['email' => false, 'in_app' => true,  'push' => false],
    ];

    /**
     * Categories email may actually be sent for — every other category's
     * `email` is a stored intent with no mailer behind it (only occasional
     * events get mail). Enforced both here (clamped to false in the read
     * path) and in UserSettingsService::updateNotificationPreference
     * (rejects the write outright), same pattern as IN_APP_LOCKED.
     */
    public const EMAIL_SUPPORTED = ['room_invite'];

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
            ? ['email' => $override->email, 'in_app' => $override->in_app, 'push' => $override->push]
            : static::DEFAULTS[$category];

        if (in_array($category, static::IN_APP_LOCKED, true)) {
            $preference['in_app'] = true;
        }

        if (! in_array($category, static::EMAIL_SUPPORTED, true)) {
            $preference['email'] = false;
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
     * override layer is a true per-delivery tri-state — a null in_app/push
     * on that row falls through to whatever the layers below resolved,
     * rather than replacing it. `email` is never resolved here — neither
     * channel-scoped category is in EMAIL_SUPPORTED, so it is hard-set
     * false regardless of what any layer has stored. See
     * docs/notifications.md's "Preference layers".
     */
    public static function forChannel(string $userId, string $category, \App\Models\Channel $channel): array
    {
        return static::forChannelMany([$userId], $category, $channel)[$userId];
    }

    /**
     * forChannel(), batched — resolves every $userIds entry's channel-aware
     * preference in exactly 3 queries total (one RoomNotificationDefault
     * lookup, loop-invariant since it's the same room for every recipient;
     * one whereIn on NotificationPreference; one whereIn on
     * ChannelNotificationPreference) instead of 3 per user. A room with
     * hundreds of members sending one message would otherwise run 3x that
     * many queries synchronously in the send path — see
     * TextMessageService::notifyOtherRoomMembers/notifyMentions, the two
     * callers that resolve their whole recipient list up front this way.
     *
     * @param  array<int, string>  $userIds
     * @return array<string, array{email: bool, in_app: bool, push: bool}> keyed by user id
     */
    public static function forChannelMany(array $userIds, string $category, \App\Models\Channel $channel): array
    {
        if (empty($userIds)) {
            return [];
        }

        $roomDefault = RoomNotificationDefault::where('room_id', $channel->room_id)
            ->where('category', $category)
            ->first();

        $base = $roomDefault
            ? array_merge(static::DEFAULTS[$category], [
                'in_app' => $roomDefault->in_app,
                'push' => $roomDefault->push,
            ])
            : static::DEFAULTS[$category];

        $userOverrides = static::whereIn('user_id', $userIds)
            ->where('category', $category)
            ->get()
            ->keyBy('user_id');

        $channelOverrides = ChannelNotificationPreference::whereIn('user_id', $userIds)
            ->where('channel_id', $channel->id)
            ->where('category', $category)
            ->get()
            ->keyBy('user_id');

        $inAppLocked = in_array($category, static::IN_APP_LOCKED, true);

        $results = [];

        foreach ($userIds as $userId) {
            $resolved = $base;

            $userOverride = $userOverrides->get($userId);
            if ($userOverride) {
                $resolved = array_merge($resolved, [
                    'in_app' => $userOverride->in_app,
                    'push'   => $userOverride->push,
                ]);
            }

            $channelOverride = $channelOverrides->get($userId);
            if ($channelOverride) {
                if (! is_null($channelOverride->in_app)) {
                    $resolved['in_app'] = $channelOverride->in_app;
                }
                if (! is_null($channelOverride->push)) {
                    $resolved['push'] = $channelOverride->push;
                }
            }

            if ($inAppLocked) {
                $resolved['in_app'] = true;
            }

            $resolved['email'] = false;

            $results[$userId] = $resolved;
        }

        return $results;
    }
}
