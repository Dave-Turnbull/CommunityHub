<?php

namespace App\Events;

use Illuminate\Broadcasting\InteractsWithSockets;
use Illuminate\Broadcasting\PrivateChannel;
use Illuminate\Contracts\Broadcasting\ShouldBroadcastNow;
use Illuminate\Foundation\Events\Dispatchable;
use Illuminate\Queue\SerializesModels;

/**
 * A lightweight "a top-level message landed in this conversation" ping,
 * broadcast once per recipient's own user channel so a DM sidebar can bump
 * an unread badge without subscribing to the conversation itself. Comments
 * never fire this — see TextMessageService::send(), which only broadcasts
 * it for the Conversation-scoped send path, matching
 * ReadMarkerService::conversationUnreadCounts' top-level-only counting.
 *
 * ShouldBroadcastNow, not the queued ShouldBroadcast most events here use —
 * see docs/unread-counts.md's "Live counts" for why: a queued broadcast can
 * land after a reseed computed from a since-committed DB read, double-
 * counting an already-correct bump. See UserStatusChanged for the same
 * precedent.
 */
class ConversationActivity implements ShouldBroadcastNow
{
    use Dispatchable, InteractsWithSockets, SerializesModels;

    public function __construct(
        public string $userId,
        public string $conversationId,
    ) {}

    public function broadcastOn(): array
    {
        return [new PrivateChannel("App.Models.User.{$this->userId}")];
    }

    public function broadcastAs(): string
    {
        return 'ConversationActivity';
    }

    public function broadcastWith(): array
    {
        return [
            'conversation_id' => $this->conversationId,
        ];
    }
}
