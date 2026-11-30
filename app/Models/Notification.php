<?php

namespace App\Models;

use App\Events\NotificationCreated;
use App\Jobs\SendPushNotification;
use Illuminate\Database\Eloquent\Concerns\HasUuids;
use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

class Notification extends Model
{
    use HasFactory, HasUuids;

    protected $table = 'user_notifications';

    protected $fillable = ['user_id', 'type', 'data', 'read_at'];

    protected function casts(): array
    {
        return [
            'data'    => 'array',
            'read_at' => 'datetime',
        ];
    }

    public function user(): BelongsTo
    {
        return $this->belongsTo(User::class);
    }

    /**
     * Creates and broadcasts an in-app notification — unless the recipient's
     * NotificationPreference for this category has in_app turned off, in
     * which case this is a no-op. $category doubles as the `type` column;
     * see NotificationPreference::DEFAULTS for the valid values.
     *
     * Also dispatches push delivery (SendPushNotification, queued) when the
     * resolved preference's `push` is on and push is configured
     * (config('push.enabled')) — independent of the in_app gate above, so a
     * category can be push-only. A caller that skipped notify() entirely
     * (e.g. ChannelFocus::isFocused() suppression) never reaches push either
     * — that's the intended behavior, not a gap. See docs/notifications.md's
     * "Push delivery".
     *
     * $inApp lets a caller that already resolved its own in_app decision
     * (a channel-scoped category going through
     * NotificationPreference::forChannel(), which layers in room defaults
     * and per-channel overrides on top of the plain global preference) skip
     * the internal for() lookup — passing null (the default) keeps today's
     * behavior for every category that only ever has a global preference.
     * Push stays resolved from the global preference either way — the
     * room/channel layers only carry email/in_app.
     */
    public static function notify(string $userId, string $category, array $data, ?bool $inApp = null): ?self
    {
        $preference = NotificationPreference::for($userId, $category);

        if ($preference['push'] && config('push.enabled')) {
            SendPushNotification::dispatch($userId, static::pushPayload($category, $data));
        }

        $inApp ??= $preference['in_app'];

        if (! $inApp) {
            return null;
        }

        $notification = static::create([
            'user_id' => $userId,
            'type'    => $category,
            'data'    => $data,
        ]);

        broadcast(new NotificationCreated($notification));

        return $notification;
    }

    /**
     * The compact payload a browser's push event / service-worker needs —
     * not the full $data a notification row stores, since that can carry
     * more than a notification tray wants to render. Title/body are derived
     * from the same category-keyed data the feed presents (see
     * types/index.ts's per-category *NotificationData shapes); every
     * category's producer always includes a sender/replier/inviter name and
     * either a message preview or a room name, so there's always something
     * reasonable to show even if a future category's exact fields differ.
     */
    protected static function pushPayload(string $category, array $data): array
    {
        $title = match ($category) {
            'direct_message' => $data['sender_name'].' sent you a message',
            'room_message'   => $data['sender_name'].' in #'.($data['channel_name'] ?? $data['room_name'] ?? ''),
            'mention'        => $data['sender_name'].' mentioned you',
            'comment_reply'  => $data['replier_name'].' replied to you',
            'room_invite'    => $data['invited_by'].' invited you to '.($data['room_name'] ?? 'a room'),
            default          => 'New notification',
        };

        return [
            'category' => $category,
            'title'    => $title,
            'body'     => $data['preview'] ?? '',
            'url'      => '/messages',
        ];
    }
}
