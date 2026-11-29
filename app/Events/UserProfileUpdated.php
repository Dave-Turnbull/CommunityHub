<?php

namespace App\Events;

use Illuminate\Broadcasting\InteractsWithSockets;
use Illuminate\Broadcasting\PresenceChannel;
use Illuminate\Contracts\Broadcasting\ShouldBroadcast;
use Illuminate\Foundation\Events\Dispatchable;
use Illuminate\Queue\SerializesModels;

class UserProfileUpdated implements ShouldBroadcast
{
    use Dispatchable, InteractsWithSockets, SerializesModels;

    public function __construct(
        public string $userId,
        public string $displayName,
        public ?string $avatarUrl,
    ) {}

    public function broadcastOn(): array
    {
        return [new PresenceChannel('presence.global')];
    }

    public function broadcastAs(): string { return 'UserProfileUpdated'; }

    public function broadcastWith(): array
    {
        return [
            'user_id'      => $this->userId,
            'display_name' => $this->displayName,
            'avatar_url'   => $this->avatarUrl,
        ];
    }
}
