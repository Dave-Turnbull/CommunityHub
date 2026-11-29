<?php

namespace Tests\Feature\Channels;

use App\Models\Channel;
use App\Models\Role;
use App\Models\RoleAssignment;
use App\Models\Room;
use App\Models\RoomMember;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Inertia\Testing\AssertableInertia as Assert;
use Tests\TestCase;

/**
 * Per-member `can_dm` on the channel page — what gates MemberList's "Send
 * message" action. True only when the viewer holds SendDirectMessages at
 * server tier and the member is in the viewer's messageable set (see
 * User::messageableIdsAmong, and docs/conversations-and-invites.md).
 *
 * The messageable-set half is only exercised here for the self-exclusion it
 * also enforces: every member this page lists shares this very room with the
 * viewer by definition, so the room-overlap rule has no negative case to
 * reach from a channel page. That rule is covered directly in
 * Tests\Unit\Models\UserTest.
 */
class ChannelMemberDmPropTest extends TestCase
{
    use RefreshDatabase;

    /** @return array{0: User, 1: User, 2: Channel} */
    private function roomWith(): array
    {
        $room = Room::factory()->create();
        $alice = User::factory()->create();
        $bob = User::factory()->create();
        RoomMember::factory()->for($room)->for($alice)->create();
        RoomMember::factory()->for($room)->for($bob)->create();

        return [$alice, $bob, Channel::factory()->for($room)->create()];
    }

    /** Moves $user off the global Member role (which grants SendDirectMessages) onto a bare Restricted role. */
    private function restrict(User $user): void
    {
        $memberRole = Role::whereNull('room_id')->where('is_default', true)->firstOrFail();
        RoleAssignment::where('role_id', $memberRole->id)->where('user_id', $user->id)->delete();

        $restricted = Role::factory()->global()->create(['name' => 'Restricted']);
        RoleAssignment::factory()->for($restricted)->for($user)->create();
    }

    private function canDmFor(User $viewer, Channel $channel): array
    {
        $members = [];

        $this->actingAs($viewer)->get("/channels/{$channel->id}")
            ->assertInertia(function (Assert $page) use (&$members) {
                foreach ($page->toArray()['props']['members'] as $member) {
                    $members[$member['user_id']] = $member['can_dm'];
                }

                return $page;
            });

        return $members;
    }

    public function test_a_fellow_room_member_is_dmable(): void
    {
        [$alice, $bob, $channel] = $this->roomWith();

        $this->assertTrue($this->canDmFor($alice, $channel)[$bob->id]);
    }

    public function test_the_viewer_is_never_dmable_to_themselves(): void
    {
        [$alice, , $channel] = $this->roomWith();

        $this->assertFalse($this->canDmFor($alice, $channel)[$alice->id]);
    }

    public function test_nobody_is_dmable_without_the_send_direct_messages_permission(): void
    {
        [$alice, $bob, $channel] = $this->roomWith();
        $this->restrict($alice);

        $canDm = $this->canDmFor($alice, $channel);

        $this->assertFalse($canDm[$bob->id]);
        $this->assertFalse($canDm[$alice->id]);
    }

}
