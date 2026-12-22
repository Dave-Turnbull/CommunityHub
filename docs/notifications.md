# Notifications

[← All docs](README.md) · See also: [service-layer.md](service-layer.md) ·
[conversations-and-invites.md](conversations-and-invites.md) ·
[voice.md](voice.md)

## Delivery foundation

Every user has a private `App.Models.User.{id}` channel (`routes/channels.php`),
matching the naming Laravel's own `Notifiable::receivesBroadcastNotificationsOn()`
defaults to — the foundation for anything targeted at a specific user rather than a
room/DM scope.

`subscribeUserChannels()` (`services/echo.ts`, called from `app.tsx`) owns the tab's
subscription to it and is the only thing that leaves it. Every other consumer adds its
own listener and removes only that listener on cleanup.

`Notification::notify(userId, category, data)` (`app/Models/Notification.php`) creates
a row and broadcasts `NotificationCreated` on it in one call — this is the pattern for
any notification-worthy event, not a bare `broadcast(new NotificationCreated(...))` at
each call site. `$category` is stored as the `type` column and doubles as the
`NotificationPreference` lookup key.

The `user_notifications` table is deliberately not named `notifications` — Laravel's own
`Notifiable` trait expects a `notifications` table with `notifiable_type`/`notifiable_id`
morph columns, a different shape than this app's simple `user_id`-keyed one. The `User`
relation is `appNotifications()`, not `notifications()`.

### Producers

- `TextMessageService::send()` → `notifyOtherParticipants` — every DM message, category
  `direct_message`. DMs are never focus-suppressed.
- `TextMessageService::send()` → `notifyOtherRoomMembers` — every channel message, to
  every other room member (membership is at the room level, not per-channel), category
  `room_message`, default `in_app` off. Skips a focused recipient (see below).
- `RoomInviteController::store` — category `room_invite`, only when the invited email
  belongs to an existing `User`.
- `TextMessageService::send()` → `notifyParentAuthor` — a comment's immediate parent
  message's author only (not every ancestor, not every other thread participant),
  category `comment_reply`, default `in_app` on. Not focus-suppressed. See
  [comments-and-voting.md](comments-and-voting.md) — that doc also covers
  `notification_mutes`, a per-message mute table that exists but isn't enforced yet.
- `TextMessageService::send()` → `notifyMentions` — every @-mentioned, channel-room
  member in a channel message (top-level or comment), category `mention`, default
  `in_app` on. A username match requires room membership; the sender is never a
  candidate. Skips a focused recipient (see below) and a recipient the channel isn't
  currently visible to; for a comment, also skips the parent message's author
  (`comment_reply` already covers them). A resolved mention target is excluded from
  that same send's `notifyOtherRoomMembers` pass regardless of whether its own
  notification was suppressed — `mention` replaces `room_message` for that recipient,
  never both.

**A category with no producer wired up is inert** — adding a category to
`NotificationPreference::DEFAULTS` makes it visible and configurable, not functional.
Something must actually call `Notification::notify($userId, 'your_category', ...)` or
the preference does nothing.

## Focus suppression

Channel-scoped notifications (`room_message`, `mention`) are
suppressed while the recipient is looking at the channel. DMs are not covered by this —
they always notify immediately regardless of anything on the DM page.

`App\Support\ChannelFocus` is a pure cache wrapper (no table, no queue) tracking, per
`(userId, channelId)`, whether the channel is open right now — a 30s-TTL cache key
refreshed by a heartbeat from `hooks/useChannelFocus.ts` (POST `/api/channels/{channel}/focus`
on mount + every 15s, POST `.../blur` on unmount). `TextMessageService::send()` calls
`ChannelFocus::isFocused()` synchronously and skips `Notification::notify()` entirely
for a focused recipient — no delay, no queue, no grace period.

Any future channel-scoped category should check `ChannelFocus::isFocused()` the same way
before calling `Notification::notify()`.

## Preferences

`NotificationPreference` (`app/Models/NotificationPreference.php`) is a sparse override
table, not a fully-seeded one — a user with zero rows gets `NotificationPreference::DEFAULTS`
for every category; a row only exists once they have changed something.
`NotificationPreference::for($userId, $category)` resolves the effective `{email,
in_app, push}` triple (override-or-default) and is what `Notification::notify()`
(gates the `in_app` row+broadcast and the push dispatch — see "Push delivery" below)
and `RoomInviteController::store` (gates the `Mail::send`) consult.

**Email is `room_invite`-only.** `NotificationPreference::EMAIL_SUPPORTED` (currently
`['room_invite']`) is the one category that actually sends mail — occasional events
only, by product decision. Every other category's `email` is a stored intent with no
mailer behind it, and is actively clamped rather than just unused: `for()` forces
`email` to `false` in the read path for any category not in `EMAIL_SUPPORTED`
regardless of what's stored, and `UserSettingsService::updateNotificationPreference`
rejects (422) a write that tries to turn `email` on for one — the same
enforce-both-ends shape as `IN_APP_LOCKED` below. The two channel-scoped categories
(`room_message`/`mention`) don't resolve `email` through their layer chain at all —
see "Preference layers" below.

API: `GET/PUT /api/notification-preferences` (`NotificationPreferenceController`,
delegating to `UserSettingsService` — see `docs/service-layer.md`). Frontend panel:
`components/settings/NotificationPreferences.tsx`, rendered inside `Settings/Index.tsx`'s
"Notifications" tab.

### `direct_message`'s `in_app` cannot be turned off

`NotificationPreference::IN_APP_LOCKED` (currently `['direct_message']`) is enforced
twice: `NotificationPreferenceController::update` (via `UserSettingsService`) rejects
(422) a write that tries to disable it, and `NotificationPreference::for()` forces
`in_app` to `true` in the read path regardless of what is stored, so a pre-existing bad
row cannot slip through either. The frontend mirrors the list as
`NOTIFICATION_IN_APP_LOCKED` (`types/index.ts`) purely to grey out the toggle — cosmetic
only; the backend rule is the actual enforcement. `push` for `direct_message` is
unaffected and freely toggleable; `email` is not — `direct_message` isn't in
`EMAIL_SUPPORTED` (see above), so its `email` stays clamped `false` regardless.

## Delivery surface

There is no notification bell. `NotificationFeed` (`components/messages/
NotificationFeed.tsx`) lives inside `DM/Index.tsx` (the "Messages" hub, below
`DMSidebar`), with filter chips for each category the user currently has `in_app`
enabled for — a chip (and that category's notifications) disappears the moment the
category is disabled, it does not just stop growing.

This filtering happens twice: `NotificationController::index` excludes disabled
categories at the query level (`whereIn('type', $enabledCategories)`) so the data never
leaves the server, and `NotificationFeed` filters again client-side against
`fetchNotificationPreferences()` before building the chip list. The backend filter is
what actually matters for privacy/correctness.

`RoomRail` calls `useNotifications(currentUserId)` itself, just for `unreadCount`, to
draw a badge on the "Messages" icon — the same hook `NotificationFeed` uses, so the
two independently re-fetch/re-subscribe on every page (matches the existing
presence-subscription redundancy pattern).

## Preference layers

Two channel-scoped categories — `room_message` and `mention` — resolve through
a four-layer chain instead of the plain global override-or-default `for()`
lookup every other category uses. Highest precedence first:

1. **The user's own per-channel override** (`ChannelNotificationPreference`,
   `user_id` + `channel_id` + `category`). The one layer with a true
   per-delivery tri-state: `in_app`/`push` are independently nullable — a
   stored `null` on either column means "inherit from the layer below",
   distinct from an explicit `true`/`false`. A row here is never a full
   category default; it only ever overrides the specific deliveries it has
   non-null values for.
2. **The user's own global `NotificationPreference` row** — the same row
   `for()` already reads for every other category.
3. **The room's default for this category** (`RoomNotificationDefault`,
   `room_id` + `category`). All-or-nothing per category, same shape as
   `NotificationPreference` — a row sets `in_app` and `push` together.
4. **`NotificationPreference::DEFAULTS`** — the hardcoded floor, same as
   always.

`NotificationPreference::forChannel(userId, category, Channel $channel)`
implements the chain: it starts from `DEFAULTS`, replaces the whole
`in_app`/`push` pair with the room default if one exists, replaces it again
with the user's global row if one exists, then fills in only the non-null
fields from the channel override. `IN_APP_LOCKED` is reapplied at the end,
though in practice no channel-scoped category is in that list today. `email`
is never resolved through this chain at all — it's hard-set `false` on every
result, since neither `room_message` nor `mention` is in `EMAIL_SUPPORTED`
(see "Preferences" above). Neither `RoomNotificationDefault` nor
`ChannelNotificationPreference` even has an `email` column.

Both producers that notify for these categories —
`TextMessageService::notifyOtherRoomMembers` (`room_message`) and
`notifyMentions` (`mention`) — call `forChannel()` themselves and pass the
resolved `in_app` and `push` values straight into `Notification::notify()`'s
`$inApp`/`$push` parameters, bypassing that method's own internal `for()`
lookup (which only ever sees the global row, not the channel/room layers).
This is the *only* reason `notify()` takes those parameters — every other
call site passes nothing and keeps the original behavior. Focus suppression
(`ChannelFocus::isFocused()`) and the mention-vs-room_message exclusivity
(see "Producers" above) are both checked first, unchanged — the chain only
decides preference, not suppression.

**Room defaults and channel overrides are both sparse**, same convention as
`NotificationPreference` — no row for a `(room, category)` or
`(user, channel, category)` means "nothing set here, fall through". Setting
both deliveries of a room default back to "Default" deletes the row; the
same is true for a channel override. `RoomNotificationDefaultsService`
and `ChannelNotificationPreferenceService` (`app/Services/`) own all
reads/writes — `RoomPolicy::manageNotificationDefaults` (same `ManageRoom`
check as `RoomPolicy::update`) gates the room-default write;
`ChannelNotificationPreferenceService` gates its own writes/reads directly
(room membership + `Channel::isVisibleTo()` + `isTextCapable()` — a user may
only ever set their own rows).

API: `GET/PUT /api/rooms/{room}/notification-defaults`
(`RoomNotificationDefaultController`) — GET is any room member, PUT needs
`ManageRoom`. `GET/PUT /api/channels/{channel}/notification-preferences`
(`ChannelNotificationPreferenceController`) — both for the acting user's own
rows, any visible-to-them text channel. Frontend: RoomSettingsPanel's
self-fetching "Notifications" tab (room defaults, shown only with
`can_manage_notification_defaults`) and Channels/Show's bell button next to
the lock button (`ChannelNotificationPreferencesPanel`, self-fetching, text
channels only) for the per-channel override.
## Push delivery

A third delivery endpoint alongside `email`/`in_app` on `NotificationPreference` —
`push`, a boolean per category, default `false` everywhere (including
`direct_message`; unlike `in_app`, push is freely toggleable on every category,
`NotificationPreference::IN_APP_LOCKED` doesn't apply to it).

### Setup

Push is "configured" exactly when `config('push.enabled')` is true, which
`config/push.php` derives from the presence of both `VAPID_PUBLIC_KEY` and
`VAPID_PRIVATE_KEY` env vars (`VAPID_SUBJECT` defaults to
`mailto:admin@example.com`). Generate a keypair with `php artisan
push:vapid-keys` and set the two values it prints. Everything fails soft off
this one flag: `POST /api/push-subscriptions` returns a 503 with a
user-readable message when push isn't configured (`PushSubscriptionService`
throws `PushNotConfiguredException`, caught by `PushSubscriptionController`),
and the frontend's device section (`NotificationPreferences.tsx`) never
renders at all — gated on the `pushEnabled` Inertia shared prop
(`HandleInertiaRequests::share()`), which also threads through
`vapidPublicKey` (null whenever push is disabled) for `pushManager.subscribe()`.
The same `pushEnabled` prop also gates the Push column/toggles on every
per-category notification surface — the global panel
(`NotificationPreferences.tsx`), a room's notification defaults
(`RoomSettingsPanel.tsx`'s `RoomNotificationDefaultsSection`), and a user's
own per-channel override (`ChannelNotificationPreferencesPanel.tsx`) — not
just the device section; `RoomSettingsPanel`/`Channels/Show.tsx` thread it
down as a plain prop from their own typed Inertia props rather than each
calling `usePage()` again. Unlike email's `EMAIL_SUPPORTED` clamp, this is
visibility-only: there's no backend rejection of a push write once keys are
set, since stored intent stays valid and deliverable either way. Keep in
mind the two are different scopes: `NotificationPreference.push` (and the
room/channel layers above it) is per-user, applying to every device that
user has subscribed; enrolling a specific browser to actually receive push
is the separate, per-device "This device" step below. A category's push
toggle being on says nothing about whether *this* device will see anything
— that depends on whether this device has run through "This device" too.

### Subscriptions

`push_subscriptions` (`App\Models\PushSubscription`) stores one row per
browser subscription: `user_id`, `endpoint` (globally unique, not
user-scoped), `p256dh`/`auth` (the subscription's encryption keys), and an
optional `content_encoding`. `PushSubscriptionService::subscribe()` upserts
on `endpoint` — a browser can reassign the same endpoint to a different user
(a shared/kiosk device logging in as someone else), so re-subscribing an
existing endpoint re-owns the row to the new caller rather than erroring.
`unsubscribe()` only ever deletes the caller's own row for that endpoint.

Frontend: `resources/js/services/push.ts` owns every browser API
touchpoint — `enablePushOnThisDevice()` registers `public/service-worker.js`,
requests `Notification` permission, calls `pushManager.subscribe()` (the
VAPID public key needs `base64UrlToUint8Array()` first — browsers hand back
base64url, `pushManager.subscribe()` wants a raw `Uint8Array`), and POSTs the
result; `disablePushOnThisDevice()` unsubscribes and DELETEs. Kept out of
`NotificationPreferences.tsx` itself so the component stays
presentation-only.

### Delivery and pruning

`Notification::notify()` dispatches the queued `SendPushNotification` job
(`ShouldQueue`, runs on the `worker` container — see trap #18 for why a
worker restart is needed after changing `VAPID_*` env vars) whenever the
resolved preference's `push` is true and `config('push.enabled')` — a check
independent of the `in_app` gate right above it, so a category can be
push-only. This sits inside the same call, after focus suppression has
already decided whether `notify()` runs at all: a channel-scoped
notification `ChannelFocus` suppresses never reaches push either, which is
correct — push is not a separate escalation path around focus suppression.

For most categories, "the resolved preference's `push`" means
`NotificationPreference::for()`'s plain global-row-or-default lookup, the
same as `email`/`in_app`. `room_message`/`mention` are the exception: like
`in_app`, `push` for these two is resolved through the four-layer
`forChannel()`/`forChannelMany()` chain (see "Preference layers" above —
`room_notification_defaults.push` is all-or-nothing per category,
`channel_notification_preferences.push` is independently nullable), and the
producer passes that resolved value into `notify()`'s `$push` parameter
rather than letting it fall back to the plain global row.

The job loads every subscription the target user has, sends via
`Minishlink\WebPush\WebPush` (bound as a singleton in
`AppServiceProvider::register()`, configured from `config/push.php`'s VAPID
values — mockable in tests via `app()->instance(WebPush::class, ...)`), and
deletes any subscription the push service reports expired or gone (a 404/410
response — `MessageSentReport::isSubscriptionExpired()`). The payload sent to
the browser is deliberately compact (`Notification::pushPayload()`): category,
a title/body derived from the same producer data the in-app feed uses, and a
URL to open — not the full notification `data` array. `public/service-worker.js`
is a plain, dependency-free script (no build step; Vite/nginx both serve
`/public` files unchanged) whose `push` handler calls `showNotification()` and
whose `notificationclick` handler focuses an existing tab on that URL or opens
a new one.

## Adding a new category

See [recipes.md](recipes.md)'s "New notification category" recipe for the full two-halves checklist
(configurable vs. functional).
