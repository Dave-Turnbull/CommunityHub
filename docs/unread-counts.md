# Unread counts

[← All docs](README.md) · See also: [messages-and-pagination.md](messages-and-pagination.md) ·
[notifications.md](notifications.md) · [roles-and-permissions.md](roles-and-permissions.md) ·
[conversations-and-invites.md](conversations-and-invites.md)

How the app knows where new messages are: a per-user read marker per channel and
conversation, the counts derived from it, and where they surface. Unread counts are
separate from [notifications](notifications.md) — they are computed from messages and
markers, not stored per message, and nothing here sends an email or an in-app notification.

## Read markers

`read_markers` (model `ReadMarker`, UUID PK) holds one row per `(user, channel)` or
`(user, conversation)` — exactly one of `channel_id`/`conversation_id` is set, the same
either/or shape as `messages`. `last_read_at` is the only payload. Two unique indexes,
`(user_id, channel_id)` and `(user_id, conversation_id)`, back an atomic upsert; rows
cascade away with the user, channel, or conversation.

`ReadMarkerService` owns every read and write:

- `markChannelRead(Channel, User)` — authorizes first (room member **and**
  `Channel::isVisibleTo`, else 403), then upserts `last_read_at = now()`.
- `markConversationRead(Conversation, User)` — participants only (403 otherwise).

Marking happens in three places: `POST /api/channels/{channel}/read` and
`POST /api/conversations/{conversation}/read` (204, unthrottled — they sit beside the
`/focus` routes), and the Inertia page controllers `Web\ChannelController::show` /
`Web\ConversationController::show`, which mark the scope read as part of the page load so
the response already reports it as 0.

## What counts as unread

A message counts when all of these hold:

- it is top-level (`parent_message_id` null) — comments never count, and a comment has no
  `channel_id`/`conversation_id` of its own anyway;
- `deleted_at` is null — soft-deleted rows, including `[deleted]` tombstones, are excluded;
- it was not authored by the viewer;
- `created_at` is strictly after the viewer's `last_read_at`.

With **no marker** the baseline is when the viewer joined that scope instead:
`room_members.joined_at` for a channel (membership is per room, so every channel in a room
shares one join time) and the `conversation_participants.created_at` for a conversation
(that pivot has no `joined_at`). A channel joined before markers existed therefore shows only
messages newer than the join, never the historical backlog. A scope the user has opened (or
marked) always uses the marker, which only moves forward.

Timestamps are second-precision (`timestamp(0)`-shaped, written as `Y-m-d H:i:s`), so a
message created in the same second as a marker is treated as read.

## Computing counts

All counts are set-based queries on the query builder — no per-row queries, and nothing
Postgres-specific, so the same SQL runs on the in-memory SQLite test database. The
comparison is `m.created_at > coalesce(rm.last_read_at, <join baseline>)` over a
`LEFT JOIN read_markers`.

| Method | Used by | Shape |
|---|---|---|
| `conversationUnreadCounts(User, ?ids)` | `HandleInertiaRequests` `conversations` prop (`unread_count`) | 1 query: `conversation_participants` ⨝ `messages` ⟕ `read_markers`, `GROUP BY conversation_id` |
| `channelUnreadCounts(roomId, User)` | `Web\ChannelController::show` → `room.channels[].unread_count` | `messages` ⨝ `channels` ⨝ `room_members` ⟕ `read_markers`, `WHERE c.room_id = ?`, `GROUP BY c.id` |
| `roomIdsWithUnread(User)` | `HandleInertiaRequests` `rooms` prop (`has_unread`) | same join without the room filter, `GROUP BY c.room_id` |

Both channel queries cost the same fixed number of queries however many channels or rooms
exist: the count itself plus one lookup of the viewer's roles (and their permissions).

### Channel visibility inside the query

Hidden channels must neither be counted nor light up a room, so the channel queries apply a
set-based mirror of `Channel::isVisibleTo()`:

```
(c.room_id IN (<rooms where the viewer holds a see-all role>)
 OR NOT EXISTS (SELECT 1 FROM channel_role_visibility v WHERE v.channel_id = c.id)
 OR EXISTS (SELECT 1 FROM channel_role_visibility v
            JOIN role_assignments ra ON ra.role_id = v.role_id
            WHERE v.channel_id = c.id AND ra.user_id = :viewer))
```

"See-all" is `Administrator` or `Permission::SeeAllChannels`, resolved from the viewer's
assigned roles in PHP: a global role holding either bypasses the clause entirely, a room role
adds that room to the `IN` list — the same global-plus-own-room union
`PermissionChecker::can()` uses. If `isVisibleTo`'s rules change, change
`ReadMarkerService::applyChannelVisibility` with them; `UnreadCountsTest` asserts parity for
the restricted, see-all-role, and global-administrator cases.

## Where it surfaces

- **`ChannelSidebar`** — an unread channel's name renders `font-semibold text-text-primary`
  and a count badge (capped at `99+`) sits in the shared row wrapper next to the hover `⋯`
  menu, so every channel type gets it. The active channel never shows one. The count reads
  the live `useUnread` store, falling back to the page's `channels` prop for the one render
  before `app.tsx` has seeded it (see "Live counts" below) — not the `useChannels` store,
  which only tracks channel metadata, not unread state.
- **`DMSidebar`** — renders the conversation's live `useUnread` count (falling back to its
  `unread_count` prop the same way) with the same `99+` cap.
- **`RoomRail`** — a dot on a room's icon. Reads `useUnread`'s `roomHasUnread[room.id]`,
  falling back to the shared `rooms` prop's own `has_unread` field only before that live
  store entry exists for the room at all (see "Live counts" below for how it's kept
  current).
- **`hooks/useMarkRead(scopeType, scopeId)`** — called from `Channels/Show` and `DM/Show`.
  While the page is open it POSTs the read endpoint whenever the scope's newest message in
  `useMessages` changes and the tab is visible (at most once every 2 seconds, trailing edge
  kept), and once when the tab becomes visible again. It also optimistically clears the
  scope in `useUnread` right before sending, so the reading tab's own badge drops
  immediately rather than waiting for the `.UserStateChanged` 'read' echo below. Failures
  are swallowed.

## Live counts

`stores/index.ts`'s `useUnread` (`channelUnread`/`conversationUnread`, both
`Record<id, number>`, plus `channelRoom: Record<channelId, roomId>` and
`roomHasUnread: Record<roomId, boolean>`) is the live counterpart to the props above —
it is what the sidebars and the rail dot in "Where it surfaces" actually render. Four
things keep it current:

- **Seeding** (`seedChannels`/`seedConversations`/`seedRoomHasUnread`) — `app.tsx`'s
  router `'navigate'` handler (and its `createInertiaApp` `setup()`, for the first load)
  calls `seedConversations`/`seedRoomHasUnread` on every navigation with the shared
  `conversations`/`rooms` props (always present), and `seedChannels` when the page's
  `room` prop nests a `channels` list — true today only for `Channels/Show`, see
  `Web\ChannelController::show` — passing that room's id too, so `channelRoom` knows
  which room each seeded channel belongs to and `seededRoomId` records that this room's
  *complete* channel list is now known. Seeding `channelUnread`/`conversationUnread`/
  `roomHasUnread` **replaces** the whole map with server truth; a scope missing from the
  seeded entries drops out entirely. This is also what a partial reload of
  `['rooms','conversations']` or `['room']` (roomSync.ts) re-triggers, since Inertia
  always resends the complete prop set, not a diff.
- **Bumping** (`bump`) — `services/echo.ts`'s `.ChannelActivity` listener (on both
  `subscribeRooms()`'s `room.{id}` channel and `subscribeNotifications()`'s
  `App.Models.User.{id}` channel — see "Channel visibility" above for why it's on both)
  and `.ConversationActivity` listener (on `subscribeNotifications()`'s
  `App.Models.User.{id}` channel) each increment the named scope by one, *unless* that
  scope is the one currently open AND its `useMessages` window is still attached to the
  live tail (`!hasNewer` — `roomSync.ts`'s `setOpenScope()`/`isOpenScope()`, kept live by
  `app.tsx` from the page's `channel`/`conversation` prop, combined with `echo.ts`'s
  `bumpChannelActivity` reading `useMessages`' window state directly). An open-and-attached
  scope is left alone because `useMarkRead` is about to mark it read anyway (next bullet)
  and `useMessages.add` already applied the live message to the window — bumping too would
  double-count. An open-but-detached scope (the reader has paged away from the tail) never
  gets the live message via `add()` either (see stores/index.ts's `add`), so skipping the
  bump there would lose the unread signal entirely; it bumps normally instead. A channel
  bump also carries the `.ChannelActivity` payload's `room_id`, recording it in
  `channelRoom` and setting `roomHasUnread[room_id] = true` — this is what lights up the
  rail dot for a room other than the one currently open.
- **Clearing** (`clear`) — a `.UserStateChanged` reason `'read'` broadcast (another tab, or
  the page-load mark-read on a fresh navigation) makes `roomSync.ts`'s
  `scheduleUserStateSync()` clear the named `scope_type`/`scope_id` in `useUnread`
  directly — no `router.reload()` involved for the count itself, unlike every other
  `UserStateChanged` reason. `useMarkRead`'s own `send()` also clears optimistically
  before its request even resolves, for the reading tab itself. For a channel clear,
  `useUnread.clear` also zeroes `roomHasUnread[roomId]` itself whenever that room is the
  one whose full channel list is currently known (`seededRoomId` — always the open room,
  if any) and every one of its known channels now reads zero; otherwise (a cross-tab read
  for a room this tab isn't viewing, where only a partial channel list is known)
  `scheduleUserStateSync` instead schedules the same debounced `['rooms']` reload
  `scheduleRoomSync` uses, so the server's authoritative `has_unread` reseeds
  `roomHasUnread` for that room.

Two events carry the raw pings: `App\Events\ChannelActivity` and
`App\Events\ConversationActivity`. `TextMessageService::send()` broadcasts them only on the
top-level, Channel-/Conversation-scoped send path — never for a comment (`parent_message_id`
set) — the same top-level-only rule `channelUnreadCounts`/`conversationUnreadCounts` use, so
a ping always corresponds to a message that actually moves the count. The payload is a bare
id pair — `useUnread.bump` always increments by one rather than trusting a carried count.

`ChannelActivity` broadcasts on the channel's `room.{roomId}` (every member, `->toOthers()`)
when the channel is unrestricted; when it carries `ChannelRoleVisibility` rows, it instead
broadcasts once per room member who can actually see the channel (`Channel::isVisibleTo`),
each on that recipient's own `App.Models.User.{userId}` channel — a member without
visibility must never see the ping on `room.{id}`, since the client has no way to filter it
back out. `echo.ts` listens for `.ChannelActivity` on both `subscribeRooms()`'s `room.{id}`
and `subscribeNotifications()`'s `App.Models.User.{id}`, sharing one bump handler
(`bumpChannelActivity`). `ConversationActivity` is sent once per participant excluding the
sender, each on their own `App.Models.User.{userId}` channel, so the sender's own tab never
receives its own ping.

Both events implement `ShouldBroadcastNow` rather than the queued `ShouldBroadcast` most
events here use: a queued broadcast can land after a client-triggered reseed seeded from a
since-committed DB read, double-counting an already-correct bump — `ShouldBroadcastNow`
shrinks that window to near zero. (The window isn't fully eliminated and doesn't need to be:
every count is also a plain set-based query over the DB, so it self-corrects at the next
seed regardless.) See `UserStatusChanged` for the same precedent.

## Limitations

The underlying Inertia props are still only accurate **as of the last navigation/reload** —
`useUnread`'s live bump/clear layer (above) is what covers everything in between for a
channel's/conversation's sidebar row and a room's rail dot, as long as the tab has an
active Echo subscription to the relevant `room.{id}`/`App.Models.User.{id}` channel (i.e.
`app.tsx`'s app-level `subscribeRooms()`/`subscribeNotifications()` are running — see
`echo.ts`). What it does **not** cover: nothing here pushes a count to another browser
*process* (a different device, not just a different tab) faster than that device's own
Echo connection would already deliver the same ping.
