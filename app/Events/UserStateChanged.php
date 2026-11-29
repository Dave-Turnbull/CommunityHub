<?php

namespace App\Events;

use Illuminate\Broadcasting\InteractsWithSockets;
use Illuminate\Broadcasting\PrivateChannel;
use Illuminate\Contracts\Broadcasting\ShouldBroadcast;
use Illuminate\Foundation\Events\Dispatchable;
use Illuminate\Queue\SerializesModels;

/**
 * Tells one user's other tabs/sessions that something affecting their own
 * view of the app changed server-side — a role assignment, a channel's
 * visibility, a new conversation, or their own read state — so the
 * frontend can resync instead of waiting for a reload. Broadcast on the
 * same per-user channel NotificationCreated uses (App.Models.User.{id},
 * see routes/channels.php), not a new one.
 */
class UserStateChanged implements ShouldBroadcast
{
    use Dispatchable, InteractsWithSockets, SerializesModels;

    public function __construct(
        public string $userId,
        public string $reason,
        public ?string $scopeType = null,
        public ?string $scopeId = null,
        public ?string $roomId = null,
    ) {}

    public function broadcastOn(): array
    {
        return [new PrivateChannel("App.Models.User.{$this->userId}")];
    }

    public function broadcastAs(): string
    {
        return 'UserStateChanged';
    }

    public function broadcastWith(): array
    {
        return array_filter([
            'reason'     => $this->reason,
            'scope_type' => $this->scopeType,
            'scope_id'   => $this->scopeId,
            'room_id'    => $this->roomId,
        ], fn ($v) => $v !== null);
    }
}
