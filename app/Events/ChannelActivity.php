<?php

namespace App\Events;

use Illuminate\Broadcasting\InteractsWithSockets;
use Illuminate\Broadcasting\PrivateChannel;
use Illuminate\Contracts\Broadcasting\ShouldBroadcastNow;
use Illuminate\Foundation\Events\Dispatchable;
use Illuminate\Queue\SerializesModels;

/**
 * A lightweight "a top-level message landed in this channel" ping, so a
 * sidebar can bump an unread badge without the viewer subscribing to that
 * specific channel's own presence channel. Comments never fire this — see
 * TextMessageService::send(), which only broadcasts it for the
 * Channel-scoped send path, matching ReadMarkerService::
 * channelUnreadCounts' top-level-only counting.
 *
 * Broadcast on the channel's room.{id} (every member) when the channel is
 * unrestricted, or on one PrivateChannel("App.Models.User.{id}") per
 * visible member when it is restricted (see Channel::isVisibleTo/
 * ChannelRoleVisibility) — a member without visibility must never receive
 * this ping on room.{id}, or their sidebar bumps a channel they can't see.
 * TextMessageService::send() picks the right constructor call per channel;
 * the payload is identical either way.
 *
 * ShouldBroadcastNow, not the queued ShouldBroadcast most events here use —
 * see docs/unread-counts.md's "Live counts" for why: a queued broadcast can
 * land after a reseed computed from a since-committed DB read, double-
 * counting an already-correct bump. See UserStatusChanged for the same
 * precedent.
 */
class ChannelActivity implements ShouldBroadcastNow
{
    use Dispatchable, InteractsWithSockets, SerializesModels;

    public function __construct(
        public string $roomId,
        public string $channelId,
        public ?string $targetUserId = null,
    ) {}

    public function broadcastOn(): array
    {
        return [
            $this->targetUserId !== null
                ? new PrivateChannel("App.Models.User.{$this->targetUserId}")
                : new PrivateChannel("room.{$this->roomId}"),
        ];
    }

    public function broadcastAs(): string
    {
        return 'ChannelActivity';
    }

    public function broadcastWith(): array
    {
        return [
            'room_id'    => $this->roomId,
            'channel_id' => $this->channelId,
        ];
    }
}
