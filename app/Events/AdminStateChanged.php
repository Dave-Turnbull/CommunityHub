<?php

namespace App\Events;

use Illuminate\Broadcasting\InteractsWithSockets;
use Illuminate\Broadcasting\PrivateChannel;
use Illuminate\Contracts\Broadcasting\ShouldBroadcast;
use Illuminate\Foundation\Events\Dispatchable;
use Illuminate\Queue\SerializesModels;

/**
 * Tells every other open admin screen that one area of instance-wide admin
 * state changed server-side, so it can refetch instead of drifting out of
 * sync with a concurrently-open tab — see docs/roles-and-permissions.md's
 * "admin.instance resync" and docs/conversations-and-invites.md's
 * "Server invites" for the areas this covers. Carries no payload data of
 * its own, same "cue to refetch, not a patch" shape as UserStateChanged.
 */
class AdminStateChanged implements ShouldBroadcast
{
    use Dispatchable, InteractsWithSockets, SerializesModels;

    public function __construct(
        public string $area,
    ) {}

    public function broadcastOn(): array
    {
        return [new PrivateChannel('admin.instance')];
    }

    public function broadcastAs(): string
    {
        return 'AdminStateChanged';
    }

    public function broadcastWith(): array
    {
        return ['area' => $this->area];
    }
}
