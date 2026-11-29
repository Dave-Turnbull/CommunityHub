<?php

namespace Tests\Feature\Uploads;

use App\Events\UserProfileUpdated;
use App\Models\Avatar;
use App\Models\Conversation;
use App\Models\ConversationParticipant;
use App\Models\User;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\Event;
use Illuminate\Support\Facades\Storage;
use Tests\Feature\Rooms\RoomSettingsTestCase;

/**
 * POST /api/avatars (Api\AvatarController/AvatarService) and GET
 * /avatars/{avatar} (Web\AvatarController) — see docs/avatars.md.
 */
class AvatarUploadTest extends RoomSettingsTestCase
{
    public function test_a_user_can_upload_their_own_avatar(): void
    {
        Storage::fake('local');
        $user = User::factory()->create();
        $file = UploadedFile::fake()->image('me.jpg', 600, 600);

        $response = $this->actingAs($user)->postJson('/api/avatars', [
            'purpose'   => 'user',
            'target_id' => $user->id,
            'file'      => $file,
        ]);

        $response->assertCreated();
        $avatarId = Avatar::first()->id;
        $response->assertJsonPath('url', route('avatars.show', ['avatar' => $avatarId]));

        $this->assertSame(route('avatars.show', ['avatar' => $avatarId]), $user->refresh()->avatar_url);
        Storage::disk('local')->assertExists(Avatar::first()->getRawOriginal('path'));
    }

    public function test_uploading_a_user_avatar_broadcasts_a_profile_update(): void
    {
        Storage::fake('local');
        Event::fake([UserProfileUpdated::class]);
        $user = User::factory()->create(['display_name' => 'Ada']);
        $file = UploadedFile::fake()->image('me.jpg', 600, 600);

        $this->actingAs($user)->postJson('/api/avatars', [
            'purpose'   => 'user',
            'target_id' => $user->id,
            'file'      => $file,
        ])->assertCreated();

        Event::assertDispatched(UserProfileUpdated::class, function (UserProfileUpdated $event) use ($user) {
            return $event->userId === $user->id && $event->displayName === 'Ada';
        });
    }

    public function test_a_user_cannot_upload_an_avatar_for_someone_else(): void
    {
        Storage::fake('local');
        $user = User::factory()->create();
        $other = User::factory()->create();
        $file = UploadedFile::fake()->image('me.jpg', 600, 600);

        $response = $this->actingAs($user)->postJson('/api/avatars', [
            'purpose'   => 'user',
            'target_id' => $other->id,
            'file'      => $file,
        ]);

        $response->assertForbidden();
    }

    public function test_a_manage_room_member_can_upload_a_room_icon(): void
    {
        Storage::fake('local');
        [$room] = $this->roomWithOwner();
        $manager = $this->manageRoomMember($room);
        $file = UploadedFile::fake()->image('icon.png', 600, 600);

        $response = $this->actingAs($manager)->postJson('/api/avatars', [
            'purpose'   => 'room',
            'target_id' => $room->id,
            'file'      => $file,
        ]);

        $response->assertCreated();
        $this->assertSame($response->json('url'), $room->refresh()->icon_url);
    }

    public function test_a_plain_member_cannot_upload_a_room_icon(): void
    {
        Storage::fake('local');
        [$room] = $this->roomWithOwner();
        $member = $this->plainMember($room);
        $file = UploadedFile::fake()->image('icon.png', 600, 600);

        $response = $this->actingAs($member)->postJson('/api/avatars', [
            'purpose'   => 'room',
            'target_id' => $room->id,
            'file'      => $file,
        ]);

        $response->assertForbidden();
    }

    public function test_a_participant_can_upload_a_conversation_icon(): void
    {
        Storage::fake('local');
        $conversation = Conversation::create(['type' => 'group']);
        $user = User::factory()->create();
        ConversationParticipant::create(['conversation_id' => $conversation->id, 'user_id' => $user->id]);
        $file = UploadedFile::fake()->image('icon.png', 600, 600);

        $response = $this->actingAs($user)->postJson('/api/avatars', [
            'purpose'   => 'conversation',
            'target_id' => $conversation->id,
            'file'      => $file,
        ]);

        $response->assertCreated();
        $this->assertSame($response->json('url'), $conversation->refresh()->icon_url);
    }

    public function test_a_non_participant_cannot_upload_a_conversation_icon(): void
    {
        Storage::fake('local');
        $conversation = Conversation::create(['type' => 'group']);
        $file = UploadedFile::fake()->image('icon.png', 600, 600);

        $response = $this->actingAs(User::factory()->create())->postJson('/api/avatars', [
            'purpose'   => 'conversation',
            'target_id' => $conversation->id,
            'file'      => $file,
        ]);

        $response->assertForbidden();
    }

    public function test_a_disallowed_mime_type_is_rejected(): void
    {
        Storage::fake('local');
        $user = User::factory()->create();
        $file = UploadedFile::fake()->create('payload.svg', 5, 'image/svg+xml');

        $response = $this->actingAs($user)->postJson('/api/avatars', [
            'purpose'   => 'user',
            'target_id' => $user->id,
            'file'      => $file,
        ]);

        $response->assertStatus(422);
        $this->assertDatabaseCount('avatars', 0);
    }

    public function test_an_oversized_file_is_rejected(): void
    {
        Storage::fake('local');
        $user = User::factory()->create();
        $file = UploadedFile::fake()->create('big.jpg', 3000, 'image/jpeg');

        $response = $this->actingAs($user)->postJson('/api/avatars', [
            'purpose'   => 'user',
            'target_id' => $user->id,
            'file'      => $file,
        ]);

        $response->assertStatus(422);
        $this->assertDatabaseCount('avatars', 0);
    }

    public function test_replacing_a_previously_uploaded_avatar_deletes_the_old_file_and_row(): void
    {
        Storage::fake('local');
        $user = User::factory()->create();

        $first = $this->actingAs($user)->postJson('/api/avatars', [
            'purpose'   => 'user',
            'target_id' => $user->id,
            'file'      => UploadedFile::fake()->image('first.jpg', 600, 600),
        ]);
        $firstAvatar = Avatar::first();
        $firstPath = $firstAvatar->getRawOriginal('path');

        $second = $this->actingAs($user)->postJson('/api/avatars', [
            'purpose'   => 'user',
            'target_id' => $user->id,
            'file'      => UploadedFile::fake()->image('second.jpg', 600, 600),
        ]);

        $second->assertCreated();
        $this->assertDatabaseMissing('avatars', ['id' => $firstAvatar->id]);
        Storage::disk('local')->assertMissing($firstPath);
        $this->assertDatabaseCount('avatars', 1);
    }

    public function test_replacing_an_arbitrary_remote_url_does_not_touch_any_avatar_row(): void
    {
        Storage::fake('local');
        $user = User::factory()->create(['avatar_url' => 'https://example.com/pic.jpg']);

        $response = $this->actingAs($user)->postJson('/api/avatars', [
            'purpose'   => 'user',
            'target_id' => $user->id,
            'file'      => UploadedFile::fake()->image('new.jpg', 600, 600),
        ]);

        $response->assertCreated();
        $this->assertDatabaseCount('avatars', 1);
    }

    public function test_an_authenticated_user_can_view_a_served_avatar(): void
    {
        Storage::fake('local');
        $user = User::factory()->create();
        $file = UploadedFile::fake()->image('me.jpg', 600, 600);

        $this->actingAs($user)->postJson('/api/avatars', [
            'purpose'   => 'user',
            'target_id' => $user->id,
            'file'      => $file,
        ]);
        $avatarId = Avatar::first()->id;

        $this->actingAs($user)->get("/avatars/{$avatarId}")->assertOk();
    }

    public function test_a_guest_is_redirected_to_login_when_viewing_an_avatar(): void
    {
        Storage::fake('local');
        $avatar = Avatar::create([
            'owner_type' => 'user',
            'owner_id'   => User::factory()->create()->id,
            'path'       => UploadedFile::fake()->image('me.jpg')->store('avatars', 'local'),
            'mime_type'  => 'image/jpeg',
        ]);

        $this->get("/avatars/{$avatar->id}")->assertRedirect('/login');
    }
}
