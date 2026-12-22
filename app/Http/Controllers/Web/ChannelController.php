<?php

namespace App\Http\Controllers\Web;

use App\Http\Controllers\Controller;
use App\Models\Channel;
use App\Models\Role;
use App\Models\RoomMember;
use App\Policies\ChannelPolicy;
use App\Services\ReadMarkerService;
use App\Services\TextMessageService;
use App\Support\Permission;
use App\Support\PermissionChecker;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Gate;
use Inertia\Inertia;
use Inertia\Response;

class ChannelController extends Controller
{
    public function show(Request $request, Channel $channel, ReadMarkerService $readMarkers): Response
    {
        $user = $request->user();
        $room = $channel->room;

        abort_unless($room->hasMember($user->id), 403);
        abort_unless($channel->isVisibleTo($user), 403);

        $room->load(['channels', 'customEmojis', 'roles']);
        $room->setRelation('channels', $room->channels->filter(fn (Channel $c) => $c->isVisibleTo($user))->values());

        $readMarkers->markChannelRead($channel, $user);
        $unreadCounts = $readMarkers->channelUnreadCounts($room->id, $user);
        $room->channels->each(fn (Channel $c) => $c->setAttribute(
            'unread_count',
            $c->id === $channel->id ? 0 : ($unreadCounts[$c->id] ?? 0),
        ));

        $members = $room->members()
            ->with(['user:' . implode(',', RoomMember::USER_COLUMNS)])
            ->get();

        // Per-member `can_dm` — whether the member list may offer a "send
        // message" action for this target. Both halves of the DM gate the
        // API itself applies (Api\ConversationController::store/
        // addParticipants): the viewer holds SendDirectMessages at server
        // tier, and the target is in the viewer's messageable set.
        $messageableIds = PermissionChecker::can($user, Permission::SendDirectMessages)
            ? $user->messageableIdsAmong($members->pluck('user_id')->all())
            : [];

        $members->each(fn (RoomMember $member) => $member->setAttribute(
            'can_dm',
            in_array($member->user_id, $messageableIds, true),
        ));

        // A "go to message" direct link (see CLAUDE.md) redirects here with
        // ?message= — Web\MessageController already checked visibility, so
        // this only has to seed the window around it instead of the tail.
        $highlightMessageId = $request->query('message');

        // Non-text-capable channels (voice today; future custom types) have
        // no text chat (see MessageController's matching guard) — skip
        // querying messages nobody will render. The first page comes from the
        // same service the client pages with, so its shape (and its
        // has_older/has_newer window flags) can't drift from /api's.
        $messages = $channel->isTextCapable()
            ? TextMessageService::for($channel)->list($user, around: $highlightMessageId)
            : null;

        $channel->load(['visibilityRoles', 'permissionOverrides']);
        $channel->setAttribute('can_post', Gate::allows('post', $channel));
        // Drives whether the composer offers file/GIF attachment affordances
        // at all — see docs/gif-picker.md and docs/capabilities-and-channel-types.md.
        $channel->setAttribute('can_send_images', $channel->hasCapability('text.send_images'));
        // Whether the viewer may delete another member's message here —
        // not per-message eligibility, which also needs
        // Role::effectiveModerationRank against the specific author and is
        // checked by TextMessageService::destroyMessage when a delete is
        // actually attempted. Drives whether MessageRow's delete affordance
        // appears on others' messages at all.
        $channel->setAttribute('can_manage_messages', PermissionChecker::can($user, Permission::ManageMessages, $room));

        return Inertia::render('Channels/Show', [
            'room'                             => $room,
            'channel'                          => $channel,
            'capabilities'                     => $channel->grantedCapabilities(),
            'members'                          => $members,
            'custom_emojis'                    => $room->customEmojis,
            'messages'                         => $messages,
            'highlight_message_id'             => $highlightMessageId,
            'creatable_channel_types'          => app(ChannelPolicy::class)->creatableTypeKeys($user, $room),
            'can_manage_roles'                 => Gate::allows('create', [Role::class, $room]),
            'can_manage_channels'              => Gate::allows('manage', $channel),
            'can_manage_room'                  => Gate::allows('update', $room),
            'can_manage_notification_defaults' => Gate::allows('manageNotificationDefaults', $room),
            'can_delete_room'                  => Gate::allows('delete', $room),
            'can_reapply_ceiling'              => Gate::allows('reapplyCeiling', $room),
            'can_manage_channel_visibility'    => Gate::allows('manageVisibility', $channel),
            // Whether the viewer holds ManageMembers/BanMembers at all — not
            // per-target eligibility, which needs a specific target user and
            // is checked by RoomMemberPolicy::kick/ban when a kick/ban is
            // actually attempted. Drives whether kick/ban affordances render
            // in the member list at all.
            'can_manage_members'               => PermissionChecker::can($user, Permission::ManageMembers, $room),
            'can_ban_members'                  => PermissionChecker::can($user, Permission::BanMembers, $room),
            // Gates RoomSettingsPanel's Emojis tab, which lists/manages
            // custom_emojis (already a prop above) via Api\CustomEmojiController.
            'can_manage_emojis'                => PermissionChecker::can($user, Permission::ManageEmojis, $room),
        ]);
    }
}
