<?php

namespace App\Services;

use App\Models\Channel;
use App\Models\ChannelNotificationSetting;
use App\Models\NotificationPreference;
use App\Models\Room;
use App\Models\RoomNotificationDefault;
use App\Models\User;

/**
 * Per-user-per-channel notification overrides and room-level notification
 * defaults — the two tiers that sit between a user's global
 * NotificationPreference and NotificationPreference::DEFAULTS. See
 * docs/notifications.md's "Preferences" resolution chain.
 */
class NotificationSettingsService
{
    /** @return array{overrides: array, effective: array} */
    public function channelSettings(Channel $channel, User $user): array
    {
        $this->assertChannelMember($channel, $user);

        return $this->describeChannel($channel, $user);
    }

    public function updateChannelSetting(Channel $channel, User $user, string $category, bool $email, bool $inApp): array
    {
        $this->assertChannelMember($channel, $user);
        abort_unless(in_array($category, ChannelNotificationSetting::CATEGORIES, true), 422, 'Unknown category.');

        ChannelNotificationSetting::updateOrCreate(
            ['user_id' => $user->id, 'channel_id' => $channel->id, 'category' => $category],
            ['email' => $email, 'in_app' => $inApp],
        );

        return $this->describeChannel($channel, $user);
    }

    public function deleteChannelSetting(Channel $channel, User $user, string $category): array
    {
        $this->assertChannelMember($channel, $user);
        abort_unless(in_array($category, ChannelNotificationSetting::CATEGORIES, true), 422, 'Unknown category.');

        ChannelNotificationSetting::where('user_id', $user->id)
            ->where('channel_id', $channel->id)
            ->where('category', $category)
            ->delete();

        return $this->describeChannel($channel, $user);
    }

    /** @return array{defaults: array} */
    public function roomDefaults(Room $room): array
    {
        return $this->describeRoom($room);
    }

    public function updateRoomDefault(Room $room, string $category, bool $email, bool $inApp): array
    {
        abort_unless(in_array($category, RoomNotificationDefault::CATEGORIES, true), 422, 'Unknown category.');

        RoomNotificationDefault::updateOrCreate(
            ['room_id' => $room->id, 'category' => $category],
            ['email' => $email, 'in_app' => $inApp],
        );

        return $this->describeRoom($room);
    }

    public function deleteRoomDefault(Room $room, string $category): array
    {
        abort_unless(in_array($category, RoomNotificationDefault::CATEGORIES, true), 422, 'Unknown category.');

        RoomNotificationDefault::where('room_id', $room->id)->where('category', $category)->delete();

        return $this->describeRoom($room);
    }

    private function describeChannel(Channel $channel, User $user): array
    {
        $overrides = ChannelNotificationSetting::where('user_id', $user->id)
            ->where('channel_id', $channel->id)
            ->get()
            ->keyBy('category');

        $shape = fn (callable $fn) => collect(ChannelNotificationSetting::CATEGORIES)
            ->mapWithKeys(fn ($category) => [$category => $fn($category)])
            ->all();

        return [
            'overrides' => $shape(fn ($category) => $overrides->has($category)
                ? ['email' => $overrides[$category]->email, 'in_app' => $overrides[$category]->in_app]
                : null),
            'effective' => $shape(fn ($category) => NotificationPreference::for($user->id, $category, $channel)),
        ];
    }

    private function describeRoom(Room $room): array
    {
        $defaults = RoomNotificationDefault::where('room_id', $room->id)->get()->keyBy('category');

        return [
            'defaults' => collect(RoomNotificationDefault::CATEGORIES)
                ->mapWithKeys(fn ($category) => [$category => $defaults->has($category)
                    ? ['email' => $defaults[$category]->email, 'in_app' => $defaults[$category]->in_app]
                    : null])
                ->all(),
        ];
    }

    /** Mirrors ReadMarkerService::markChannelRead's authorize pattern. */
    private function assertChannelMember(Channel $channel, User $user): void
    {
        abort_unless($channel->room->hasMember($user->id), 403);
        abort_unless($channel->isVisibleTo($user), 403);
    }
}
