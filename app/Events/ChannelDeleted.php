<?php

namespace App\Events;

use App\Models\User;
use Illuminate\Broadcasting\InteractsWithSockets;
use Illuminate\Broadcasting\PrivateChannel;
use Illuminate\Contracts\Broadcasting\ShouldBroadcast;
use Illuminate\Foundation\Events\Dispatchable;
use Illuminate\Queue\SerializesModels;

class ChannelDeleted implements ShouldBroadcast
{
    use Dispatchable, InteractsWithSockets, SerializesModels;

    /** @param array<int, string>|null $userIds Only these users; null for the whole room. */
    public function __construct(
        public string $channelId,
        public string $roomId,
        public ?array $userIds = null,
    ) {}

    public function broadcastOn(): array
    {
        return $this->userIds === null
            ? [new PrivateChannel("room.{$this->roomId}")]
            : User::privateChannels($this->userIds);
    }

    public function broadcastAs(): string { return 'ChannelDeleted'; }

    public function broadcastWith(): array
    {
        return ['channel_id' => $this->channelId, 'room_id' => $this->roomId];
    }
}
