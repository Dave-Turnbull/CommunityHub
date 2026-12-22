<?php

namespace Tests\Feature\Channels;

use App\Models\Channel;
use App\Models\Conversation;
use App\Models\ConversationParticipant;
use App\Models\Room;
use App\Models\RoomMember;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Inertia\Testing\AssertableInertia as Assert;
use Tests\TestCase;

class ChannelCapabilityPropTest extends TestCase
{
    use RefreshDatabase;

    private const TEXT_ALL = ['text.read', 'text.send_text', 'text.send_images', 'text.send_video'];

    private function assertChannelCapabilities(string $type, array $expected): void
    {
        $room = Room::factory()->create();
        $user = User::factory()->create();
        RoomMember::factory()->for($room)->for($user)->create();
        $channel = Channel::factory()->for($room)->create(['type' => $type]);

        $this->actingAs($user)->get("/channels/{$channel->id}")
            ->assertOk()
            ->assertInertia(fn (Assert $page) => $page
                ->component('Channels/Show')
                ->where('capabilities', $expected)
            );
    }

    public function test_a_text_channel_page_receives_resolved_atomic_capabilities(): void
    {
        $this->assertChannelCapabilities('text', self::TEXT_ALL);
    }

    public function test_a_voice_channel_page_receives_only_the_voice_capability(): void
    {
        $this->assertChannelCapabilities('voice', ['voice.join']);
    }

    public function test_an_unregistered_channel_type_receives_an_empty_list(): void
    {
        $this->assertChannelCapabilities('unregistered', []);
    }

    public function test_a_conversation_page_receives_text_and_voice_capabilities(): void
    {
        $conversation = Conversation::factory()->create();
        $user = User::factory()->create();
        ConversationParticipant::factory()->for($conversation)->for($user)->create();

        $this->actingAs($user)->get("/conversations/{$conversation->id}")
            ->assertOk()
            ->assertInertia(fn (Assert $page) => $page
                ->component('DM/Show')
                ->where('capabilities', [...self::TEXT_ALL, 'voice.join'])
            );
    }
}
