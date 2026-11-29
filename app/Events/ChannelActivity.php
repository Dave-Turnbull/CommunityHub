<?php

namespace App\Events;

use Illuminate\Broadcasting\InteractsWithSockets;
use Illuminate\Broadcasting\PrivateChannel;
use Illuminate\Contracts\Broadcasting\ShouldBroadcast;
use Illuminate\Foundation\Events\Dispatchable;
use Illuminate\Queue\SerializesModels;

/**
 * A lightweight "a top-level message landed in this channel" ping to the
 * channel's room, so a sidebar can bump an unread badge without the viewer
 * subscribing to that specific channel's own presence channel. Comments
 * never fire this — see TextMessageService::send(), which only broadcasts
 * it for the Channel-scoped send path, matching ReadMarkerService::
 * channelUnreadCounts' top-level-only counting.
 */
class ChannelActivity implements ShouldBroadcast
{
    use Dispatchable, InteractsWithSockets, SerializesModels;

    public function __construct(
        public string $roomId,
        public string $channelId,
    ) {}

    public function broadcastOn(): array
    {
        return [new PrivateChannel("room.{$this->roomId}")];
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
