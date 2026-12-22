<?php

namespace App\Events;

use App\Models\Channel;
use App\Models\User;
use Illuminate\Broadcasting\InteractsWithSockets;
use Illuminate\Contracts\Broadcasting\ShouldBroadcast;
use Illuminate\Foundation\Events\Dispatchable;
use Illuminate\Queue\SerializesModels;

class ChannelCreated implements ShouldBroadcast
{
    use Dispatchable, InteractsWithSockets, SerializesModels;

    /** @param array<int, string>|null $userIds Only these users; null for everyone who can see the channel. */
    public function __construct(
        public Channel $channel,
        public ?array $userIds = null,
    ) {}

    public function broadcastOn(): array
    {
        return $this->userIds === null
            ? $this->channel->broadcastAudience()
            : User::privateChannels($this->userIds);
    }

    public function broadcastAs(): string { return 'ChannelCreated'; }

    public function broadcastWith(): array
    {
        return ['channel' => $this->channel->toArray()];
    }
}
