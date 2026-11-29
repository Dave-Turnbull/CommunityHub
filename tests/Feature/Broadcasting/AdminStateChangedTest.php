<?php

namespace Tests\Feature\Broadcasting;

use App\Events\AdminStateChanged;
use App\Events\RoomInvitesChanged;
use App\Models\InstanceSetting;
use App\Models\Role;
use App\Models\RoleAssignment;
use App\Models\Room;
use App\Models\RoomMember;
use App\Models\User;
use App\Support\Permission;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Facades\Event;
use Illuminate\Support\Facades\Mail;
use Tests\TestCase;

class AdminStateChangedTest extends TestCase
{
    use RefreshDatabase;

    private function globalAdmin(): User
    {
        $user = User::factory()->create();
        $role = Role::factory()->global()->create(['name' => 'Administrator', 'position' => 100, 'is_system' => true]);
        $role->grant(Permission::Administrator);
        RoleAssignment::factory()->for($role)->for($user)->create();

        return $user;
    }

    public function test_creating_a_global_role_fires_admin_state_changed_with_global_roles_area(): void
    {
        Event::fake([AdminStateChanged::class]);

        $this->actingAs($this->globalAdmin())->postJson('/api/settings/roles', ['name' => 'Moderator']);

        Event::assertDispatched(AdminStateChanged::class, fn ($e) => $e->area === 'global_roles');
    }

    public function test_reordering_global_roles_fires_admin_state_changed(): void
    {
        $admin = $this->globalAdmin();
        Role::factory()->global()->create(['is_system' => false, 'position' => 1]);
        $roleIds = Role::whereNull('room_id')->where('is_system', false)->pluck('id')->all();

        Event::fake([AdminStateChanged::class]);

        $this->actingAs($admin)->patchJson('/api/settings/roles/reorder', ['role_ids' => $roleIds]);

        Event::assertDispatched(AdminStateChanged::class, fn ($e) => $e->area === 'global_roles');
    }

    public function test_updating_a_global_roles_permissions_fires_admin_state_changed(): void
    {
        $admin = $this->globalAdmin();
        $role = Role::factory()->global()->create(['is_system' => false]);

        Event::fake([AdminStateChanged::class]);

        $this->actingAs($admin)->patchJson("/api/roles/{$role->id}", [
            'permissions' => [Permission::CreateRoom->value],
        ]);

        Event::assertDispatched(AdminStateChanged::class, fn ($e) => $e->area === 'global_roles');
    }

    public function test_deleting_a_global_role_fires_admin_state_changed(): void
    {
        $admin = $this->globalAdmin();
        $role = Role::factory()->global()->create(['is_system' => false]);

        Event::fake([AdminStateChanged::class]);

        $this->actingAs($admin)->deleteJson("/api/roles/{$role->id}");

        Event::assertDispatched(AdminStateChanged::class, fn ($e) => $e->area === 'global_roles');
    }

    public function test_updating_a_global_roles_room_ceiling_fires_admin_state_changed(): void
    {
        $admin = $this->globalAdmin();
        $role = Role::factory()->global()->create(['is_system' => false]);

        Event::fake([AdminStateChanged::class]);

        $this->actingAs($admin)->patchJson("/api/settings/roles/{$role->id}/room-ceiling", [
            'has_ceiling' => true,
        ]);

        Event::assertDispatched(AdminStateChanged::class, fn ($e) => $e->area === 'global_roles');
    }

    public function test_updating_instance_settings_fires_admin_state_changed_with_instance_settings_area(): void
    {
        $admin = $this->globalAdmin();
        InstanceSetting::current();

        Event::fake([AdminStateChanged::class]);

        $this->actingAs($admin)->patchJson('/api/settings/instance', [
            'signup_manual_enabled'       => false,
            'signup_email_invite_enabled' => true,
            'signup_oauth_enabled'        => true,
        ]);

        Event::assertDispatched(AdminStateChanged::class, fn ($e) => $e->area === 'instance_settings');
    }

    public function test_updating_the_default_room_fires_admin_state_changed_with_instance_settings_area(): void
    {
        $admin = $this->globalAdmin();
        $room = Room::factory()->create();

        Event::fake([AdminStateChanged::class]);

        $this->actingAs($admin)->putJson('/api/settings/instance/default-room', ['room_id' => $room->id]);

        Event::assertDispatched(AdminStateChanged::class, fn ($e) => $e->area === 'instance_settings');
    }

    public function test_creating_a_server_invite_fires_admin_state_changed_with_server_invites_area(): void
    {
        Mail::fake();
        $admin = $this->globalAdmin();

        Event::fake([AdminStateChanged::class]);

        $this->actingAs($admin)->postJson('/api/server-invites', []);

        Event::assertDispatched(AdminStateChanged::class, fn ($e) => $e->area === 'server_invites');
    }

    public function test_revoking_a_server_invite_fires_admin_state_changed_with_server_invites_area(): void
    {
        Mail::fake();
        $admin = $this->globalAdmin();
        $created = $this->actingAs($admin)->postJson('/api/server-invites', [])->json('invite');

        Event::fake([AdminStateChanged::class]);

        $this->actingAs($admin)->deleteJson("/api/server-invites/{$created['id']}");

        Event::assertDispatched(AdminStateChanged::class, fn ($e) => $e->area === 'server_invites');
    }

    public function test_creating_a_room_invite_fires_room_invites_changed(): void
    {
        Mail::fake();
        $room = Room::factory()->create();
        $member = User::factory()->create();
        RoomMember::factory()->for($room)->for($member)->create();

        Event::fake([RoomInvitesChanged::class]);

        $this->actingAs($member)->postJson("/api/rooms/{$room->id}/invites", ['email' => 'newperson@example.com']);

        Event::assertDispatched(RoomInvitesChanged::class, fn ($e) => $e->roomId === $room->id);
    }

    public function test_revoking_a_room_invite_fires_room_invites_changed(): void
    {
        Mail::fake();
        $room = Room::factory()->create();
        $member = User::factory()->create();
        RoomMember::factory()->for($room)->for($member)->create();
        $invite = $room->invites()->create([
            'email'         => 'newperson@example.com',
            'invited_by_id' => $member->id,
        ]);

        Event::fake([RoomInvitesChanged::class]);

        $this->actingAs($member)->deleteJson("/api/invites/{$invite->id}");

        Event::assertDispatched(RoomInvitesChanged::class, fn ($e) => $e->roomId === $room->id);
    }

    public function test_an_admin_can_authorize_the_admin_instance_private_channel(): void
    {
        config([
            'broadcasting.default'                   => 'reverb',
            'broadcasting.connections.reverb.key'     => 'test-key',
            'broadcasting.connections.reverb.secret'  => 'test-secret',
            'broadcasting.connections.reverb.app_id'  => 'test-app-id',
        ]);
        require base_path('routes/channels.php');

        $admin = $this->globalAdmin();

        $response = $this->actingAs($admin)->postJson('/broadcasting/auth', [
            'channel_name' => 'private-admin.instance',
            'socket_id'    => '1234.5678',
        ]);

        $response->assertOk();
    }

    public function test_a_plain_user_cannot_authorize_the_admin_instance_private_channel(): void
    {
        config([
            'broadcasting.default'                   => 'reverb',
            'broadcasting.connections.reverb.key'     => 'test-key',
            'broadcasting.connections.reverb.secret'  => 'test-secret',
            'broadcasting.connections.reverb.app_id'  => 'test-app-id',
        ]);
        require base_path('routes/channels.php');

        $user = User::factory()->create();

        $response = $this->actingAs($user)->postJson('/broadcasting/auth', [
            'channel_name' => 'private-admin.instance',
            'socket_id'    => '1234.5678',
        ]);

        $response->assertForbidden();
    }
}
