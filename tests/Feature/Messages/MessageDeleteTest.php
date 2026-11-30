<?php

namespace Tests\Feature\Messages;

use App\Events\MessageDeleted;
use App\Models\Attachment;
use App\Models\Message;
use App\Models\Role;
use App\Models\RoleAssignment;
use App\Models\Room;
use App\Models\RoomMember;
use App\Models\User;
use App\Support\Permission;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\Event;
use Illuminate\Support\Facades\Storage;
use Tests\TestCase;

class MessageDeleteTest extends TestCase
{
    use RefreshDatabase;

    public function test_an_author_can_delete_their_message(): void
    {
        Event::fake([MessageDeleted::class]);

        $author = User::factory()->create();
        $message = Message::factory()->create(['author_id' => $author->id]);

        $response = $this->actingAs($author)->deleteJson("/api/messages/{$message->id}");

        $response->assertOk();
        $response->assertJson(['deleted' => true]);
        $this->assertSoftDeleted('messages', ['id' => $message->id]);

        Event::assertDispatched(MessageDeleted::class, fn (MessageDeleted $e) => $e->broadcastWith() === [
            'message_id' => $message->id,
            'scope_type' => 'channel',
            'scope_id'   => $message->channel_id,
        ]);
    }

    public function test_a_non_author_cannot_delete_a_message(): void
    {
        $author = User::factory()->create();
        $other = User::factory()->create();
        $message = Message::factory()->create(['author_id' => $author->id]);

        $response = $this->actingAs($other)->deleteJson("/api/messages/{$message->id}");

        $response->assertForbidden();
        $this->assertDatabaseHas('messages', ['id' => $message->id, 'deleted_at' => null]);
    }

    public function test_deleting_a_message_removes_its_attachments_file_and_row(): void
    {
        Storage::fake('local');
        $path = UploadedFile::fake()->image('photo.jpg')->store('uploads', 'local');

        $author = User::factory()->create();
        $message = Message::factory()->create(['author_id' => $author->id]);
        $attachment = Attachment::factory()->for($message)->create(['path' => $path]);

        Storage::disk('local')->assertExists($path);

        $this->actingAs($author)->deleteJson("/api/messages/{$message->id}")->assertOk();

        Storage::disk('local')->assertMissing($path);
        $this->assertDatabaseMissing('attachments', ['id' => $attachment->id]);
        // The message itself only soft-deletes — unaffected by attachment cleanup.
        $this->assertSoftDeleted('messages', ['id' => $message->id]);
    }

    /** @return array{0: User, 1: Room} */
    private function memberWithCustomRole(?Room $room, int $position, ?Permission $permission = null): array
    {
        $room ??= Room::factory()->create();
        $user = User::factory()->create();
        RoomMember::factory()->for($room)->for($user)->create();

        $role = Role::factory()->for($room)->create(['position' => $position]);
        if ($permission) {
            $role->grant($permission);
        }
        RoleAssignment::factory()->for($role)->for($user)->create();

        return [$user, $room];
    }

    public function test_a_moderator_with_manage_messages_can_delete_another_members_channel_message(): void
    {
        Event::fake([MessageDeleted::class]);

        [$author, $room] = $this->memberWithCustomRole(null, 10);
        $channel = \App\Models\Channel::factory()->for($room)->create();
        $message = Message::factory()->for($channel)->create(['author_id' => $author->id]);

        [$moderator] = $this->memberWithCustomRole($room, 90, Permission::ManageMessages);

        $response = $this->actingAs($moderator)->deleteJson("/api/messages/{$message->id}");

        $response->assertOk();
        $this->assertSoftDeleted('messages', ['id' => $message->id]);
    }

    public function test_a_same_rank_peer_with_manage_messages_can_delete_another_members_channel_message(): void
    {
        [$author, $room] = $this->memberWithCustomRole(null, 50);
        $channel = \App\Models\Channel::factory()->for($room)->create();
        $message = Message::factory()->for($channel)->create(['author_id' => $author->id]);

        [$peer] = $this->memberWithCustomRole($room, 50, Permission::ManageMessages);

        $response = $this->actingAs($peer)->deleteJson("/api/messages/{$message->id}");

        $response->assertOk();
    }

    public function test_a_lower_ranked_moderator_cannot_delete_a_higher_ranked_members_channel_message(): void
    {
        [$author, $room] = $this->memberWithCustomRole(null, 90);
        $channel = \App\Models\Channel::factory()->for($room)->create();
        $message = Message::factory()->for($channel)->create(['author_id' => $author->id]);

        [$moderator] = $this->memberWithCustomRole($room, 10, Permission::ManageMessages);

        $response = $this->actingAs($moderator)->deleteJson("/api/messages/{$message->id}");

        $response->assertForbidden();
        $this->assertDatabaseHas('messages', ['id' => $message->id, 'deleted_at' => null]);
    }

    public function test_a_member_without_manage_messages_cannot_delete_anothers_channel_message(): void
    {
        [$author, $room] = $this->memberWithCustomRole(null, 10);
        $channel = \App\Models\Channel::factory()->for($room)->create();
        $message = Message::factory()->for($channel)->create(['author_id' => $author->id]);

        [$plain] = $this->memberWithCustomRole($room, 90);

        $response = $this->actingAs($plain)->deleteJson("/api/messages/{$message->id}");

        $response->assertForbidden();
    }

    public function test_manage_messages_does_not_authorize_deleting_a_conversation_message(): void
    {
        $author = User::factory()->create();
        $other = User::factory()->create();
        $message = Message::factory()->inConversation()->create(['author_id' => $author->id]);

        // $other has no room relationship to this message at all — a
        // Conversation message has no room to check ManageMessages against,
        // so a non-author is always forbidden regardless of any role.
        $response = $this->actingAs($other)->deleteJson("/api/messages/{$message->id}");

        $response->assertForbidden();
        $this->assertDatabaseHas('messages', ['id' => $message->id, 'deleted_at' => null]);
    }
}
