<?php

namespace App\Events;

use App\Models\RoomMember;
use Illuminate\Broadcasting\InteractsWithSockets;
use Illuminate\Broadcasting\PrivateChannel;
use Illuminate\Contracts\Broadcasting\ShouldBroadcast;
use Illuminate\Foundation\Events\Dispatchable;
use Illuminate\Queue\SerializesModels;

class RoomMemberJoined implements ShouldBroadcast
{
    use Dispatchable, InteractsWithSockets, SerializesModels;

    public function __construct(public RoomMember $member) {}

    public function broadcastOn(): array
    {
        return [new PrivateChannel("room.{$this->member->room_id}")];
    }

    public function broadcastAs(): string { return 'RoomMemberJoined'; }

    public function broadcastWith(): array
    {
        return [
            'room_id' => $this->member->room_id,
            'user'    => RoomMember::memberUserPayload($this->member),
        ];
    }
}
