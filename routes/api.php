<?php

use App\Http\Controllers\Api\AvatarController;
use App\Http\Controllers\Api\ChannelController;
use App\Http\Controllers\Api\ChannelFocusController;
use App\Http\Controllers\Api\ChannelNotificationPreferenceController;
use App\Http\Controllers\Api\ConversationController;
use App\Http\Controllers\Api\CustomEmojiController;
use App\Http\Controllers\Api\GifController;
use App\Http\Controllers\Api\GifCustomUrlController;
use App\Http\Controllers\Api\GifFavoriteController;
use App\Http\Controllers\Api\InstanceSettingsController;
use App\Http\Controllers\Api\MessageController;
use App\Http\Controllers\Api\NotificationController;
use App\Http\Controllers\Api\NotificationPreferenceController;
use App\Http\Controllers\Api\PushSubscriptionController;
use App\Http\Controllers\Api\ReactionController;
use App\Http\Controllers\Api\ReadMarkerController;
use App\Http\Controllers\Api\RoleController;
use App\Http\Controllers\Api\RoleRoomCeilingController;
use App\Http\Controllers\Api\RoomController;
use App\Http\Controllers\Api\RoomInviteController;
use App\Http\Controllers\Api\RoomMemberController;
use App\Http\Controllers\Api\RoomNotificationDefaultController;
use App\Http\Controllers\Api\ServerInviteController;
use App\Http\Controllers\Api\ThemePreferenceController;
use App\Http\Controllers\Api\UploadController;
use App\Http\Controllers\Api\UserStatusController;
use App\Http\Controllers\Api\VoiceDevicePreferenceController;
use App\Http\Controllers\Api\VoiceIceServersController;
use App\Http\Controllers\Api\VoteController;
use Illuminate\Support\Facades\Route;

// Session-authenticated API routes called from the React frontend via axios.
Route::middleware('auth')->group(function () {

    // Messages
    Route::get('/channels/{channel}/messages',  [MessageController::class, 'indexChannel']);
    Route::post('/channels/{channel}/messages', [MessageController::class, 'storeChannel'])->middleware('throttle:messages');

    // Channel focus — see App\Support\ChannelFocus
    Route::post('/channels/{channel}/focus', [ChannelFocusController::class, 'focus']);
    Route::post('/channels/{channel}/blur',  [ChannelFocusController::class, 'blur']);

    // Read markers — see App\Services\ReadMarkerService, docs/unread-counts.md
    Route::post('/channels/{channel}/read',         [ReadMarkerController::class, 'channel']);
    Route::post('/conversations/{conversation}/read', [ReadMarkerController::class, 'conversation']);

    // Channel CRUD — gated by ChannelPolicy (manage_channels permission), see PermissionChecker
    Route::post('/rooms/{room}/channels',           [ChannelController::class, 'store']);
    Route::patch('/channels/{channel}',              [ChannelController::class, 'update']);
    Route::delete('/channels/{channel}',             [ChannelController::class, 'destroy']);
    Route::patch('/rooms/{room}/channels/reorder',  [ChannelController::class, 'reorder']);

    // Notification preference layers — see docs/notifications.md's "Preference layers"
    Route::get('/rooms/{room}/notification-defaults',    [RoomNotificationDefaultController::class, 'index']);
    Route::put('/rooms/{room}/notification-defaults',    [RoomNotificationDefaultController::class, 'update']);
    Route::get('/channels/{channel}/notification-preferences', [ChannelNotificationPreferenceController::class, 'index']);
    Route::put('/channels/{channel}/notification-preferences', [ChannelNotificationPreferenceController::class, 'update']);

    // Room settings — edit (ManageRoom) / delete (owner only), gated by RoomPolicy; leave is any member
    // but the owner (RoomMembershipService::leave). See docs/roles-and-permissions.md's "Room settings".
    Route::patch('/rooms/{room}',        [RoomController::class, 'update']);
    Route::delete('/rooms/{room}',       [RoomController::class, 'destroy']);
    Route::post('/rooms/{room}/leave',   [RoomController::class, 'leave']);
    Route::post('/rooms/{room}/reapply-ceiling', [RoomController::class, 'reapplyCeiling']);

    // Roles — gated by RolePolicy (manage_roles permission + hierarchy, see PermissionChecker/Role::outranks)
    Route::get('/rooms/{room}/roles',                        [RoleController::class, 'index']);
    Route::post('/rooms/{room}/roles',                       [RoleController::class, 'store']);
    Route::patch('/rooms/{room}/roles/reorder',              [RoleController::class, 'reorder']);
    Route::patch('/roles/{role}',                             [RoleController::class, 'update']);
    Route::delete('/roles/{role}',                            [RoleController::class, 'destroy']);
    Route::post('/roles/{role}/members',                      [RoleController::class, 'addMember']);
    Route::delete('/roles/{role}/members/{user}',             [RoleController::class, 'removeMember']);

    // Global/instance-wide roles — same RoleController, room-less endpoints.
    Route::get('/settings/roles',               [RoleController::class, 'indexGlobal']);
    Route::post('/settings/roles',              [RoleController::class, 'storeGlobal']);
    Route::patch('/settings/roles/reorder',     [RoleController::class, 'reorderGlobal']);

    // A global role's room-permission ceiling — gated by RolePolicy::manageCeiling,
    // see docs/roles-and-permissions.md's "Room permission ceilings".
    Route::patch('/settings/roles/{role}/room-ceiling', [RoleRoomCeilingController::class, 'update']);

    // A room's custom emojis — gated by CustomEmojiPolicy (ManageEmojis permission).
    // Low-traffic admin write, unthrottled like role CRUD above.
    Route::post('/rooms/{room}/emojis',               [CustomEmojiController::class, 'store']);
    Route::delete('/rooms/{room}/emojis/{emoji}',     [CustomEmojiController::class, 'destroy']);

    // Instance-wide settings (today: the three signup-path toggles) — backs
    // Settings' self-fetching "Server" tab, gated by InstanceSettingPolicy.
    Route::get('/settings/instance',   [InstanceSettingsController::class, 'show']);
    Route::patch('/settings/instance', [InstanceSettingsController::class, 'update']);
    Route::get('/settings/instance/rooms', [InstanceSettingsController::class, 'rooms']);
    Route::put('/settings/instance/default-room', [InstanceSettingsController::class, 'updateDefaultRoom']);

    // Server invites — account-creation invites, distinct from room invites
    // above. Gated by ServerInvitePolicy (Permission::InviteServer).
    Route::get('/server-invites', [ServerInviteController::class, 'index']);
    Route::post('/server-invites', [ServerInviteController::class, 'store'])->middleware('throttle:invites');
    Route::delete('/server-invites/{serverInvite}', [ServerInviteController::class, 'destroy']);

    // Room membership — kick/ban, gated by RoomMemberPolicy (see docs/roles-and-permissions.md).
    Route::delete('/rooms/{room}/members/{user}',    [RoomMemberController::class, 'destroy']);
    Route::get('/rooms/{room}/bans',                 [RoomMemberController::class, 'bans']);
    Route::post('/rooms/{room}/bans/{user}',         [RoomMemberController::class, 'ban']);
    Route::delete('/rooms/{room}/bans/{user}',       [RoomMemberController::class, 'unban']);

    Route::get('/conversations/{conversation}/messages',  [MessageController::class, 'indexConversation']);
    Route::post('/conversations/{conversation}/messages', [MessageController::class, 'storeConversation'])->middleware('throttle:messages');

    Route::patch('/messages/{message}',  [MessageController::class, 'update'])->middleware('throttle:messages');
    Route::delete('/messages/{message}', [MessageController::class, 'destroy']);

    // Comments — a message's own children, see docs/comments-and-voting.md.
    Route::get('/messages/{listedMessage}/comments',  [MessageController::class, 'indexComments']);
    Route::post('/messages/{message}/comments', [MessageController::class, 'storeComment'])->middleware('throttle:messages');

    // Conversations — creation is deferred to the first message send, see
    // ConversationController::store. These literal-segment routes must stay
    // registered before any future GET /conversations/{conversation} route.
    Route::get('/conversations/candidates', [ConversationController::class, 'candidates']);
    Route::get('/conversations/resolve',    [ConversationController::class, 'resolve']);
    Route::post('/conversations',           [ConversationController::class, 'store'])->middleware('throttle:conversations');
    Route::post('/conversations/{conversation}/participants', [ConversationController::class, 'addParticipants'])->middleware('throttle:conversations');

    // Reactions
    Route::post('/messages/{message}/reactions',           [ReactionController::class, 'store'])->middleware('throttle:reactions');
    Route::delete('/messages/{message}/reactions/{emoji}', [ReactionController::class, 'destroy'])->middleware('throttle:reactions');

    // Votes — see docs/comments-and-voting.md
    Route::post('/messages/{message}/votes',   [VoteController::class, 'store'])->middleware('throttle:reactions');
    Route::delete('/messages/{message}/votes', [VoteController::class, 'destroy'])->middleware('throttle:reactions');

    // Uploads
    Route::post('/upload', [UploadController::class, 'store'])->middleware('throttle:uploads');
    Route::post('/avatars', [AvatarController::class, 'store'])->middleware('throttle:uploads');

    // GIF picker — see docs/gif-picker.md and App\Support\Gifs.
    Route::get('/gifs/providers', [GifController::class, 'providers']);
    Route::get('/gifs/{provider}/search', [GifController::class, 'search'])->middleware('throttle:gifs');
    Route::get('/gifs/{provider}/trending', [GifController::class, 'trending'])->middleware('throttle:gifs');
    Route::post('/gifs/{provider}/send', [GifController::class, 'send'])->middleware('throttle:uploads');

    // GIF favorites — server-stored, permanent copies. See docs/gif-picker.md.
    Route::get('/gif-favorites',    [GifFavoriteController::class, 'index']);
    Route::post('/gif-favorites',   [GifFavoriteController::class, 'store'])->middleware('throttle:uploads');
    Route::delete('/gif-favorites/{favorite}', [GifFavoriteController::class, 'destroy']);
    Route::post('/gif-favorites/{favorite}/send', [GifFavoriteController::class, 'send'])->middleware('throttle:uploads');

    // GIF custom lists — URLs only, nothing fetched/stored server-side.
    Route::get('/gif-custom-urls',    [GifCustomUrlController::class, 'index']);
    Route::post('/gif-custom-urls',   [GifCustomUrlController::class, 'store'])->middleware('throttle:gifs');
    Route::delete('/gif-custom-urls/{gifCustomUrl}', [GifCustomUrlController::class, 'destroy']);

    // Room invites
    Route::get('/rooms/{room}/invites',  [RoomInviteController::class, 'index']);
    Route::post('/rooms/{room}/invites', [RoomInviteController::class, 'store'])->middleware('throttle:invites');
    Route::delete('/invites/{invite}',   [RoomInviteController::class, 'destroy']);

    // Notifications
    Route::get('/notifications',                [NotificationController::class, 'index']);
    Route::post('/notifications/read-all',       [NotificationController::class, 'markAllRead']);
    Route::post('/notifications/{notification}/read', [NotificationController::class, 'markRead']);

    // Notification preferences
    Route::get('/notification-preferences', [NotificationPreferenceController::class, 'index']);
    Route::put('/notification-preferences', [NotificationPreferenceController::class, 'update']);

    // Web push subscriptions — see docs/notifications.md's "Push delivery"
    Route::post('/push-subscriptions',   [PushSubscriptionController::class, 'store']);
    Route::delete('/push-subscriptions', [PushSubscriptionController::class, 'destroy']);

    // Theme preference — Settings' Appearance panel, see App\Support\Theme\ThemeTokens
    Route::get('/theme-preference', [ThemePreferenceController::class, 'show']);
    Route::put('/theme-preference', [ThemePreferenceController::class, 'update']);

    // Voice — ICE servers (STUN/TURN) and per-(user, client) device preference
    Route::get('/voice/ice-servers',        [VoiceIceServersController::class, 'index']);
    Route::get('/voice/device-preference',  [VoiceDevicePreferenceController::class, 'index']);
    Route::put('/voice/device-preference',  [VoiceDevicePreferenceController::class, 'update']);

    // User status — quick self-service action from the UserPanel popover, see
    // App\Support\Capabilities\StatusFeature.
    Route::patch('/user-status', [UserStatusController::class, 'update']);
});
