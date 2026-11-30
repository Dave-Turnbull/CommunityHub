<?php

namespace App\Http\Middleware;

use App\Models\Conversation;
use App\Models\InstanceSetting;
use App\Models\RecentCustomStatus;
use App\Models\Room;
use App\Services\ReadMarkerService;
use Illuminate\Http\Request;
use Inertia\Middleware;

class HandleInertiaRequests extends Middleware
{
    protected $rootView = 'app';

    /**
     * Props shared with every Inertia page.
     * Rooms + conversations power the top room bar and the left sidebar everywhere.
     */
    public function share(Request $request): array
    {
        $user = $request->user();

        return array_merge(parent::share($request), [
            'appName' => config('app.name'),

            // The user-facing upload size ceiling (config/uploads.php) — threaded
            // through so MessageInput's client-side check matches whatever the
            // server actually enforces, without hardcoding a duplicate number.
            'maxUploadSizeBytes' => config('uploads.max_size_kb') * 1024,

            // Which signup paths are currently open — see
            // App\Models\InstanceSetting. Shared globally (not just on
            // Settings) since the guest-facing Login page's "Register" link
            // needs it too. AuthController re-checks these server-side on
            // every GET/POST /register regardless of what this prop shows.
            'registrationPaths' => function () {
                $settings = InstanceSetting::current();

                return [
                    'manual'      => $settings->signup_manual_enabled,
                    'emailInvite' => $settings->signup_email_invite_enabled,
                    'oauth'       => $settings->signup_oauth_enabled,
                ];
            },

            // Whether the "Log in with Authentik" button should render at
            // all — see AuthentikController, docs/auth-and-sso.md.
            'authentikEnabled' => (bool) config('services.authentik.enabled'),

            // Whether web push is configured (VAPID keys set) — gates the
            // whole "Enable on this device" device section in
            // NotificationPreferences, see docs/notifications.md's "Push
            // delivery". vapidPublicKey is null when push is disabled.
            'pushEnabled'   => (bool) config('push.enabled'),
            'vapidPublicKey' => config('push.enabled') ? config('push.vapid_public_key') : null,

            'auth' => [
                'user' => $user?->only([
                    'id', 'username', 'display_name', 'avatar_url',
                    'banner_url', 'bio', 'status', 'custom_status', 'custom_status_color',
                ]),
            ],

            'recentCustomStatuses' => fn () => $user
                ? RecentCustomStatus::recentForUser($user->id)
                : [],

            'rooms' => function () use ($user) {
                if (! $user) {
                    return [];
                }

                $unreadRoomIds = array_flip(app(ReadMarkerService::class)->roomIdsWithUnread($user));

                return Room::whereHas('members', fn ($q) => $q->where('user_id', $user->id))
                    ->get(['id', 'name', 'icon_url', 'owner_id', 'invite_code'])
                    ->each(fn (Room $room) => $room->setAttribute('has_unread', isset($unreadRoomIds[$room->id])));
            },

            'conversations' => function () use ($user) {
                if (! $user) {
                    return [];
                }

                $conversations = Conversation::whereHas('participants', fn ($q) => $q->where('user_id', $user->id))
                    ->with(['participants.user:id,username,display_name,avatar_url,status', 'lastMessage'])
                    ->latest('updated_at')
                    ->limit(50)
                    ->get();

                $unread = app(ReadMarkerService::class)->conversationUnreadCounts($user, $conversations->modelKeys());

                return $conversations->each(fn ($c) => $c->unread_count = $unread[$c->id] ?? 0);
            },

            'flash' => [
                'success' => $request->session()->get('success'),
                'error'   => $request->session()->get('error'),
            ],
        ]);
    }
}
