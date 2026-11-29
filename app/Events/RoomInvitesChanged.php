<?php

namespace App\Events;

use Illuminate\Broadcasting\InteractsWithSockets;
use Illuminate\Broadcasting\PrivateChannel;
use Illuminate\Contracts\Broadcasting\ShouldBroadcast;
use Illuminate\Foundation\Events\Dispatchable;
use Illuminate\Queue\SerializesModels;

/**
 * Tells every member of a room that its per-email invite list changed, so
 * an open InvitePanel refetches. Broadcast on room.{roomId} — the existing
 * all-members channel — not a new one; payload is scalar only (room_id),
 * never invite data, since room.{id} has no per-invite audience narrowing.
 */
class RoomInvitesChanged implements ShouldBroadcast
{
    use Dispatchable, InteractsWithSockets, SerializesModels;

    public function __construct(
        public string $roomId,
    ) {}

    public function broadcastOn(): array
    {
        return [new PrivateChannel("room.{$this->roomId}")];
    }

    public function broadcastAs(): string
    {
        return 'RoomInvitesChanged';
    }

    public function broadcastWith(): array
    {
        return ['room_id' => $this->roomId];
    }
}
