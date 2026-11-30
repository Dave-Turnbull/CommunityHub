<?php

namespace App\Services;

use App\Models\Channel;
use App\Models\ChannelNotificationPreference;
use App\Models\User;

/**
 * A user's own per-channel notification overrides — the top layer of the
 * resolution chain (see docs/notifications.md's "Preference layers").
 * Self-service: any user who can see the channel may set their own rows,
 * no permission beyond that (mirrors UserSettingsService's "self-service
 * only" shape, but needs its own visibility check since the target isn't
 * implicitly the acting user's own resource).
 */
class ChannelNotificationPreferenceService
{
    public function list(User $user, Channel $channel): array
    {
        $this->assertVisible($user, $channel);

        $rows = ChannelNotificationPreference::where('user_id', $user->id)
            ->where('channel_id', $channel->id)
            ->get()
            ->keyBy('category');

        return collect(ChannelNotificationPreference::CATEGORIES)
            ->map(fn ($category) => [
                'category' => $category,
                'email'    => $rows[$category]->email ?? null,
                'in_app'   => $rows[$category]->in_app ?? null,
                'push'     => $rows[$category]->push ?? null,
            ])
            ->values()
            ->all();
    }

    /**
     * $email/$inApp/$push null means "Default" for that delivery — a true
     * per-delivery tri-state at this layer (unlike room defaults/the global
     * row), so any of the three can be null while the others are an
     * explicit override. All three null deletes the row entirely, keeping
     * the table sparse.
     */
    public function update(User $user, Channel $channel, string $category, ?bool $email, ?bool $inApp, ?bool $push): ?ChannelNotificationPreference
    {
        $this->assertVisible($user, $channel);

        abort_unless(in_array($category, ChannelNotificationPreference::CATEGORIES, true), 422, 'Unknown category.');

        if ($email === null && $inApp === null && $push === null) {
            ChannelNotificationPreference::where('user_id', $user->id)
                ->where('channel_id', $channel->id)
                ->where('category', $category)
                ->delete();

            return null;
        }

        return ChannelNotificationPreference::updateOrCreate(
            ['user_id' => $user->id, 'channel_id' => $channel->id, 'category' => $category],
            ['email' => $email, 'in_app' => $inApp, 'push' => $push],
        );
    }

    /**
     * Membership + visibility, same as TextMessageService::assertMember's
     * Channel branch — a channel this user can't see or isn't in shouldn't
     * be settable either. Text-only: room_message/mention are both
     * text-channel categories (see CLAUDE.md trap #30's "assume any type,
     * guard explicitly" shape).
     */
    private function assertVisible(User $user, Channel $channel): void
    {
        abort_unless($channel->room->hasMember($user->id), 403);
        abort_unless($channel->isVisibleTo($user), 403);
        abort_unless($channel->isTextCapable(), 422, 'This channel has no text chat.');
    }
}
