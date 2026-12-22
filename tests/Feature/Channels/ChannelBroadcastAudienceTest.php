<?php

namespace Tests\Feature\Channels;

use App\Events\ChannelCreated;
use App\Events\ChannelDeleted;
use App\Events\ChannelUpdated;
use App\Models\Channel;
use App\Models\ChannelRoleVisibility;
use App\Models\Role;
use App\Models\RoleAssignment;
use App\Models\Room;
use App\Models\RoomMember;
use App\Models\User;
use App\Support\Permission;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Event;
use Tests\TestCase;

class ChannelBroadcastAudienceTest extends TestCase
{
    use RefreshDatabase;

    private Room $room;
    private Channel $channel;

    protected function setUp(): void
    {
        parent::setUp();

        $this->room = Room::factory()->create();
        $this->channel = Channel::factory()->for($this->room)->create();
    }

    private function member(Role ...$roles): User
    {
        $user = User::factory()->create();
        RoomMember::factory()->for($this->room)->for($user)->create();

        foreach ($roles as $role) {
            RoleAssignment::factory()->for($role)->for($user)->create();
        }

        return $user;
    }

    private function role(Permission ...$permissions): Role
    {
        $role = Role::factory()->for($this->room)->create();
        foreach ($permissions as $permission) {
            $role->grant($permission);
        }

        return $role;
    }

    private function seededRole(string $name): Role
    {
        return $this->room->roles()->where('name', $name)->firstOrFail();
    }

    /** A user holding every permission needed to edit the channel and its visibility. */
    private function owner(): User
    {
        return $this->member($this->seededRole('Owner'));
    }

    /** @return array<int, string> Includes the seeded roles the hierarchy guard forbids excluding. */
    private function visibleTo(Role $role): array
    {
        return [$role->id, $this->seededRole('Owner')->id, $this->seededRole('Moderator')->id];
    }

    private function restrictTo(Role $role): void
    {
        ChannelRoleVisibility::create(['channel_id' => $this->channel->id, 'role_id' => $role->id]);
    }

    private function channelsOf(object $event): array
    {
        return collect($event->broadcastOn())->map->name->sort()->values()->all();
    }

    private function privateChannelsFor(User ...$users): array
    {
        return collect($users)->map(fn (User $u) => "private-App.Models.User.{$u->id}")->sort()->values()->all();
    }

    private function roomChannel(): array
    {
        return ["private-room.{$this->room->id}"];
    }

    public function test_creating_an_unrestricted_channel_broadcasts_to_the_room(): void
    {
        Event::fake([ChannelCreated::class]);

        $this->actingAs($this->owner())->postJson("/api/rooms/{$this->room->id}/channels", [
            'name' => 'general',
            'type' => 'text',
        ])->assertCreated();

        Event::assertDispatched(ChannelCreated::class, fn ($e) => $this->channelsOf($e) === $this->roomChannel());
    }

    public function test_updating_an_unrestricted_channel_broadcasts_to_the_room(): void
    {
        Event::fake([ChannelUpdated::class]);

        $this->actingAs($this->owner())
            ->patchJson("/api/channels/{$this->channel->id}", ['name' => 'renamed'])
            ->assertOk();

        Event::assertDispatched(ChannelUpdated::class, fn ($e) => $this->channelsOf($e) === $this->roomChannel());
    }

    public function test_updating_a_restricted_channel_broadcasts_only_to_members_who_can_see_it(): void
    {
        Event::fake([ChannelUpdated::class]);

        $allowedRole = $this->role();
        $owner = $this->owner();
        $allowed = $this->member($allowedRole);
        $seesAll = $this->member($this->role(Permission::SeeAllChannels));
        $globalRole = Role::factory()->create(['room_id' => null]);
        $globalRole->grant(Permission::Administrator);
        $globalAdmin = $this->member($globalRole);
        $this->member($this->role());
        $this->member();
        RoleAssignment::factory()->for($allowedRole)->for(User::factory()->create())->create();
        $this->restrictTo($allowedRole);

        $this->actingAs($owner)
            ->patchJson("/api/channels/{$this->channel->id}", ['name' => 'renamed'])
            ->assertOk();

        Event::assertDispatched(ChannelUpdated::class,
            fn ($e) => $this->channelsOf($e) === $this->privateChannelsFor($owner, $allowed, $seesAll, $globalAdmin));
    }

    public function test_a_see_all_channels_role_from_another_room_does_not_receive_the_channel(): void
    {
        $allowedRole = $this->role();
        $allowed = $this->member($allowedRole);
        $foreignRole = Role::factory()->for(Room::factory()->create())->create();
        $foreignRole->grant(Permission::SeeAllChannels);
        $this->member($foreignRole);
        $this->restrictTo($allowedRole);

        $this->assertSame($this->privateChannelsFor($allowed), $this->channelsOf(new ChannelUpdated($this->channel)));
    }

    public function test_restricting_a_channel_removes_it_only_from_members_who_lose_access(): void
    {
        Event::fake([ChannelCreated::class, ChannelUpdated::class, ChannelDeleted::class]);

        $allowedRole = $this->role();
        $owner = $this->owner();
        $allowed = $this->member($allowedRole);
        $denied = $this->member($this->role());

        $this->actingAs($owner)->patchJson("/api/channels/{$this->channel->id}", [
            'visibility_role_ids' => $this->visibleTo($allowedRole),
        ])->assertOk();

        Event::assertDispatched(ChannelUpdated::class,
            fn ($e) => $this->channelsOf($e) === $this->privateChannelsFor($owner, $allowed));
        Event::assertDispatched(ChannelDeleted::class,
            fn ($e) => $e->channelId === $this->channel->id
                && $e->broadcastWith()['room_id'] === $this->room->id
                && $this->channelsOf($e) === $this->privateChannelsFor($denied));
        Event::assertNotDispatched(ChannelCreated::class);
    }

    public function test_opening_a_channel_up_adds_it_only_for_members_who_gain_access(): void
    {
        Event::fake([ChannelCreated::class, ChannelUpdated::class, ChannelDeleted::class]);

        $allowedRole = $this->role();
        $owner = $this->owner();
        $this->member($allowedRole);
        $newcomer = $this->member($this->role());
        $this->restrictTo($allowedRole);

        $this->actingAs($owner)->patchJson("/api/channels/{$this->channel->id}", [
            'visibility_role_ids' => [],
        ])->assertOk();

        Event::assertDispatched(ChannelCreated::class,
            fn ($e) => $this->channelsOf($e) === $this->privateChannelsFor($newcomer));
        Event::assertDispatched(ChannelUpdated::class, fn ($e) => $this->channelsOf($e) === $this->roomChannel());
        Event::assertNotDispatched(ChannelDeleted::class);
    }

    public function test_swapping_the_visibility_role_moves_the_channel_between_members(): void
    {
        Event::fake([ChannelCreated::class, ChannelUpdated::class, ChannelDeleted::class]);

        $oldRole = $this->role();
        $newRole = $this->role();
        $owner = $this->owner();
        $loser = $this->member($oldRole);
        $gainer = $this->member($newRole);
        $this->member($oldRole, $newRole);
        $this->restrictTo($oldRole);

        $this->actingAs($owner)->patchJson("/api/channels/{$this->channel->id}", [
            'visibility_role_ids' => $this->visibleTo($newRole),
        ])->assertOk();

        Event::assertDispatched(ChannelCreated::class,
            fn ($e) => $this->channelsOf($e) === $this->privateChannelsFor($gainer));
        Event::assertDispatched(ChannelDeleted::class,
            fn ($e) => $this->channelsOf($e) === $this->privateChannelsFor($loser));
    }

    public function test_deleting_a_restricted_channel_broadcasts_only_ids_to_the_room(): void
    {
        Event::fake([ChannelDeleted::class]);
        $this->restrictTo($this->role());

        $this->actingAs($this->owner())->deleteJson("/api/channels/{$this->channel->id}")->assertOk();

        Event::assertDispatched(ChannelDeleted::class, fn ($e) => $this->channelsOf($e) === $this->roomChannel());
    }
}
