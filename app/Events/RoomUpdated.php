<?php

namespace App\Events;

use App\Models\Room;
use Illuminate\Broadcasting\InteractsWithSockets;
use Illuminate\Broadcasting\PrivateChannel;
use Illuminate\Contracts\Broadcasting\ShouldBroadcast;
use Illuminate\Foundation\Events\Dispatchable;
use Illuminate\Queue\SerializesModels;

class RoomUpdated implements ShouldBroadcast
{
    use Dispatchable, InteractsWithSockets, SerializesModels;

    public function __construct(public Room $room) {}

    public function broadcastOn(): array
    {
        return [new PrivateChannel("room.{$this->room->id}")];
    }

    public function broadcastAs(): string { return 'RoomUpdated'; }

    public function broadcastWith(): array
    {
        return ['room' => $this->room->only(['id', 'name', 'icon_url', 'owner_id'])];
    }
}
