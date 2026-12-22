# Capabilities, Channel types, and Channel management

[← All docs](README.md) · See also: [service-layer.md](service-layer.md) ·
[roles-and-permissions.md](roles-and-permissions.md) · [voice.md](voice.md) ·
[architecture-vision.md](architecture-vision.md) ·
[build-a-channel-type.md](build-a-channel-type.md)

## Overview

What a channel or conversation can *do* is governed by a capability system with two
distinct roles:

- A **Feature** (`app/Support/Capabilities/`) is a capability *provider*. It declares
  the atomic operations it offers and any named groupings of them.
- A **ChannelType** (`app/Support/ChannelTypes/`) is a capability *consumer*. It
  requests a set of capability/group keys, which get resolved into a flat grant.

These are different jobs. Today's built-in types (`TextChannelType`, `VoiceChannelType`,
`AnnouncementChannelType`) each map to exactly one Feature, which makes the distinction
easy to miss, but `HybridConversationType` requests capabilities from two Features at
once (`['text.all', 'voice.all']`), which is the clearer illustration of the split. A
channel/conversation is never tied to a single Feature — it is tied to a ChannelType,
which composes whatever capabilities it needs from any number of Features.

## Feature

Interface: `App\Support\Capabilities\Feature`.

- `key(): string` — the namespace prefix for every capability this Feature defines
  (e.g. `text`, `voice`).
- `capabilities(): array<string, string>` — capability suffix → human description
  (e.g. `'read'`, `'send_text'`, `'send_images'`, `'send_video'` for text).
- `groups(): array<string, string[]>` — named aliases that expand to a subset of this
  Feature's own capability suffixes at registration time (e.g. `text`'s `send_all` =
  `['send_text', 'send_images', 'send_video']`).

Every Feature automatically gets an `all` group, auto-derived from `capabilities()` —
never hand-maintained, so it cannot drift stale as new atomic capabilities are added.

Features are registered in `App\Providers\FeatureServiceProvider::boot()`.

`StatusFeature` (`key='status'`, one capability `set_status`) is a registered Feature
with **no `ChannelType` consumer at all** — status isn't scoped to
any `Channel`/`Conversation` row, so there's nothing with a `type` column for it to
attach to via `ChannelTypeRegistry`. It's registered anyway so a future `ChannelType`
(or a future non-channel-scoped attachment point, if one is ever built) can request
`status.all` the same mechanical way `HybridConversationType` requests `text.all`/
`voice.all` — see `docs/status.md`. Real enforcement for status changes today is just
"is this the authenticated user acting on themself" (`UserStatusService`, see
`docs/service-layer.md`), not a `hasCapability()` check.

Capability keys are plain strings, not a PHP enum, unlike `App\Support\Permission` (the
closed, hand-maintained set for room RBAC — see `docs/roles-and-permissions.md`, a
different axis: RBAC gates *who* can act, capabilities gate *what a channel type can
do*). Capabilities must be definable by any Feature a future plugin registers, so the
vocabulary cannot be centrally closed — same free-string shape as `channels.type`. A
capability key, once shipped, is effectively permanent: `FeatureRegistryTest` documents
the boot-time failure (`InvalidArgumentException`) an unknown key produces.

## ChannelType

Interface: `App\Support\ChannelTypes\ChannelType`.

- `key(): string` — the value stored in `channels.type`.
- `label()`, `icon()`, `order()` — sidebar presentation.
- `capabilities(): array` — the capability/group keys this type requests, e.g.
  `['text.all']` or `['text.read', 'text.send_text']`. There is no default: an empty
  array is valid and means the type is granted nothing, not even reading messages.
- `defaultSettings(): array` — seed value for `Channel.settings` when a channel of this
  type is created with none supplied.
- `category(): string` — a free-form classification string, same convention as `key()`
  (no PHP/DB enum). `'standard'`, `'mod'`, and `'forum'` are used by built-in types
  today — `'forum'` groups `ForumChannelType` and `FeedChannelType` on the same tab in
  `CreateChannelPanel` (see `docs/comments-and-voting.md`) but requires the same `ManageChannels`
  permission as `'standard'` to create (only `'mod'` branches to a different
  permission — see below). Drives
  creation-time permission gating — see "Category-based creation gating" below.
- `description(): string` — short help text shown next to this type in
  `CreateChannelPanel`.

### Category-based creation gating

`ChannelPolicy::create(User $user, Room $room, ?string $type = null)` branches on the
requested type's `category()`: a `'mod'`-category type (`announcement` today; a future
`'reports'` type would fall under it automatically with no code change here) requires
`Permission::ManageModChannels`. Every other category, plus all non-create channel
management (edit/delete/reorder/visibility), is gated by `Permission::ManageChannels` as
before. `ManageModChannels` *implies* `ManageChannels` — a role holding it can also create
`'standard'`-category channels and manage any existing channel. On top of those two
bucket permissions, a role can also hold an explicit per-category grant
(`RoleChannelCategory`) authorizing creation of just one category on its own — see
`docs/roles-and-permissions.md` for the full permission writeup, including the Roles UI's
category checklist.

`ChannelPolicy::creatableTypeKeys(User $user, Room $room): array` computes every
registered, user-creatable type key (excluding `conversation`) the viewer may create —
this backs `Web\ChannelController::show`'s `creatable_channel_types` Inertia prop, which
`ChannelSidebar`/`CreateChannelPanel` use to show only the "+ Add Channel" affordance and
type options the viewer is actually permitted to create.

`FeatureRegistry::resolveGrants(array $requested): array` expands every group into its
atomic members once, at the point something asks. Enforcement code never resolves
hierarchy itself — it only ever checks flat, fully-qualified atomic key membership (e.g.
`'text.send_text'`), via `Channel::hasCapability(string $key): bool` /
`Conversation::hasCapability(string $key): bool` (both delegate to
`ChannelTypeRegistry::hasCapability()`). `Channel::isTextCapable()` is a convenience
wrapper for `hasCapability('text.read')`.

Granular capabilities gate exactly the action they name, not a whole feature at once.
`TextMessageService::authorizeSend()` (see `docs/service-layer.md`) checks
`text.send_text` only when message content is present, and `text.send_images` /
`text.send_video` per attachment by its mime type — a channel granted
`['text.read', 'text.send_text']` (no `send_all`/`all`) can be posted to with plain text
but any attachment is rejected.

### Built-in types

Registered in `App\Providers\ChannelTypeServiceProvider::boot()` — a dedicated provider
(not folded into `AppServiceProvider`) so a future runtime-installed channel-type plugin
has an established pattern to imitate: register its own `ChannelType` implementation
from its own provider, nothing else in the app needs to change.

| Type | Capabilities | Category |
|---|---|---|
| `text` | `['text.all']` | `standard` |
| `announcement` | `['text.all']` | `mod` |
| `voice` | `['voice.all']` | `standard` |
| `conversation` (`HybridConversationType`) | `['text.all', 'voice.all']` | `standard` (inert — never user-creatable, see below) |
| `forum` | `['text.all', 'vote.all']` | `forum` |
| `message_and_comment` | `['text.all']` | `standard` |
| `feed` | `['text.all', 'vote.all']` | `forum` |

`channels.type` is a free string with no DB-level enum constraint. `routes/channels.php`'s
voice broadcast-auth gates check `hasCapability('voice.join')` rather than a literal
type-string comparison. `Web\RoomController::show`/`join` land on the room's first
*text-capable* channel via `ChannelTypeRegistry::typeKeysWithCapability('text.read')`
rather than a hardcoded `where('type', 'text')`.

### Announcement channels also gate *posting*, not just creation

`announcement`'s `['text.all']` capability grant is identical to plain `text`'s — the
capability layer alone would let any room member post there, same as any text channel.
The "only moderators can send" behavior (see the type's `description()`) instead comes
from RBAC, layered on top the same way `SendDirectMessages` gates a `Conversation`:
`TextMessageService::authorizeSend()` has a literal `$this->entity->type ===
'announcement'` branch requiring `Permission::PostAnnouncements`, alongside (not instead
of) the normal `text.send_text` capability check. This is deliberately **not** driven by
`category() === 'mod'` — category gates *creating* a channel (see above), a different
question from *posting into* one that already exists, and a future `'reports'`-type
`'mod'`-category type is not assumed to want the same posting restriction just because
it shares a category. See `docs/roles-and-permissions.md`'s "Default roles" and
`ChannelPolicy::post()` (the `can_post` Inertia prop `TextChannelContent` reads to hide
the composer — an affordance only; the Service call above is the actual boundary).

### Conversations join the same system without merging data models

`Conversation` and `Channel` remain separate Eloquent models/tables with their own
membership semantics (`Room::hasMember` vs. `Conversation::hasParticipant`).
`Conversation::typeKey(): string` always returns `'conversation'` — `dm` and `group`
behave identically today, so one registration covers both. `Conversation::hasCapability()`
mirrors `Channel`'s. `MessageController`'s conversation methods and the
`voice.conversation.{id}` broadcast-auth gate both check capability the same way the
channel-scoped equivalents do — conversations have no special-cased bypass.

## Frontend mirror

`resources/js/services/channelTypes.tsx` is the single registry — one
`ChannelTypeDescriptor` per type:
`key/label/icon/order/category/description/capabilities/isTextCapable`, plus optional
`Content` and `SidebarItem` components.

- `capabilities` mirrors the backend registration but is informational only today —
  there is no JS-side `FeatureRegistry`/group-expansion port (see
  [planned-work.md](planned-work.md)).
- `isTextCapable` is hand-set per type and is what actually drives
  `useChannelFocus`/`useChat` gating.
- `Channels/Show.tsx` and `DM/Show.tsx` both look up `channelTypeDescriptor(type).Content`
  to render a type's *entire* main-pane content. There is no default/fallback UI — a
  type with no `Content` renders an explicit "this channel type has no features enabled"
  empty state.
- `ChannelSidebar` looks up `.SidebarItem` per channel, falling back to a plain link
  when a type has none. Any type still renders in the sidebar, appended after known
  ones with an auto-generated label (`"drawing"` → `"Drawing Channels"`).
- `ChannelType` (`types/index.ts`) is `string`, not a closed union — the registry, not
  the type system, is where a type's existence is declared.
- `KNOWN_CHANNEL_TYPES` (the static list backing `CreateChannelPanel`'s type picker)
  excludes the `conversation` hybrid type (never user-creatable as a room channel) and
  has no backend round-trip. `CreateChannelPanel` filters it down to the
  `creatable_channel_types` prop (see "Category-based creation gating" above) and groups
  what's left by `category`.
- `Content`'s prop shape is not one fixed interface: a channel-scoped type's `Content`
  receives `{ channel, currentUser, initialMessages }`; the `conversation` type's
  receives `{ conversation, currentUser, initialMessages }`. Each registry entry is
  only ever backed by one kind of entity, so `Content` is typed loosely
  (`ComponentType<any>`) rather than as a discriminated union.

`resources/js/components/chat/TextChannelContent.tsx` is the text Feature's frontend
piece — it owns its own `useChat()` call (scope-agnostic, taking `scopeId`/`scopeType`
directly), so any registered type can drop it in without the page needing to know it's
there. `text`/`announcement` wrap it in a small `TextChannelTypeContent` adapter;
`HybridConversationContent` reuses it directly alongside `VoiceBar`.

### What frontend capability-checking can't do

The backend is the only real enforcement boundary. There is no frontend equivalent of
`FeatureRegistry` that gates which hooks a `Content` component is allowed to call —
React's Rules of Hooks means a component cannot be handed a dynamic subset of hooks to
call conditionally. Every capability that exposes *data* must be enforced on the
specific endpoint/query returning that data. `Web\ChannelController::show` currently
sends the room's member list, custom emojis, roles, and several `can_*` permission
booleans to every channel page regardless of type — a known gap relative to a
"channel types only see what they're granted" model.

## Channel management

Room admins can create/update/delete/reorder channels of any registered type, gated by
the `manage_channels` permission (see `docs/roles-and-permissions.md`).

`Api\ChannelController` (`POST /api/rooms/{room}/channels`, `PATCH`/`DELETE
/api/channels/{channel}`, `PATCH /api/rooms/{room}/channels/reorder`) validates `type`
against `ChannelTypeRegistry::registeredTypeKeys()` and seeds `channels.settings` (a
nullable JSON column, array-cast on `Channel`) from the type's `defaultSettings()` when
none is supplied. `channels.settings` is a flexible JSON bucket rather than a new column
per type — the seam for type-specific config without a migration every time a type is
added. A channel's `type` is immutable after creation.

`RoomController::store`'s two hardcoded `Channel::create()` calls are still the only way
a room's default `general`/`Voice Chat` channels come into existence — default
scaffolding at room creation, ad-hoc creation after. The scaffolding path hardcodes its
two type strings rather than validating against `registeredTypeKeys()` (moot for
literals), but both paths seed `settings` from the type's `defaultSettings()`.

### Creation path, file by file

1. `Web\ChannelController::show` computes `creatable_channel_types`
   (`ChannelPolicy::creatableTypeKeys()`) and passes it as an Inertia prop.
2. `ChannelSidebar` only renders the "+" button when that list is non-empty (a UI
   convenience — the same `Gate::authorize` re-runs server-side regardless). Clicking it
   calls back up to `Channels/Show`, which swaps its `mainView` state to render
   `CreateChannelPanel` in the main pane, in place of the channel content, and shows the
   "+" button as active while that panel is open (see "Inline panels" below).
3. The panel calls `createChannel()` (`resources/js/services/api.ts`).
4. `POST /api/rooms/{room}/channels` → `Api\ChannelController::store` re-checks
   authorization, validates `type`, creates the row (`position` = current max + 1,
   `settings` seeded from `defaultSettings()`), and broadcasts `ChannelCreated`.
5. The HTTP response updates the creator's own tab (`Channels/Show`'s `onCreated` calls
   `addChannel()` on the shared `useChannels` Zustand store, then switches `mainView`
   back to the channel) — no Inertia reload involved.
6. Every other room member's tab picks up the change from the broadcast (below).

### Renaming, reordering, and deleting

All three live in `ChannelPermissionsPanel`'s **Channel** section, the panel the channel
header's lock button opens (see "Inline panels" below). The section renders only with
`canManageChannels` (the `can_manage_channels` Inertia prop, `Gate::allows('manage',
$channel)` — `ChannelPolicy::manage`, the same ability `update`/`destroy`/`reorder`
authorize against). That is a *separate* gate from the panel's other half
(`can_manage_channel_visibility`), matching `Api\ChannelController::update`'s split
authorization: an actor can hold either one without the other, and the header button
shows when they hold *either*. It is also deliberately separate from
`creatable_channel_types`: a per-category create grant can make that list non-empty
without conferring `manage`.

The section acts on the channel the panel is open for — there is no per-channel-row menu
in `ChannelSidebar`.

- **Rename** is a text field plus a Rename button (Enter also commits), disabled while
  the value is blank or unchanged. It calls `updateChannel`; the response replaces the
  channel in `useChannels`, which is what the sidebar and the channel header both read
  their name from.
- **Move up / Move down** swap the channel with its neighbor *within its type group* (the
  sidebar groups by type) in the store's full channel list, send that whole id list to
  `reorderChannels`, and on success write the list back to the store with `position`
  renumbered. Move up is disabled on a group's first channel, Move down on its last.
  The reorder endpoint does not broadcast, so other clients see the new order only on
  their next page load.
- **Delete** takes two clicks: "Delete channel" reveals a confirmation line plus "Yes,
  delete"/"Keep channel". Confirming calls `deleteChannel`, removes the channel from the
  store, and `router.visit`s `/rooms/{id}`, which redirects to the room's first visible
  text channel (or `/` when none remains; the backend permits deleting a room's last
  channel). The panel is always open for the channel being viewed, so there is no
  "deleted some other channel" case to stay put for.

Failures surface as a single error line inside the section, cleared by the next action
(`describeApiError`). The acting client updates `useChannels` itself from each HTTP
response because the Channel* broadcasts use `->toOthers()`.

### Type icons

`ChannelTypeDescriptor.icon` (`resources/js/services/channelTypes.tsx`) is a
`LucideIcon` *component*, not a string. Consumers render it as
`<descriptor.icon className="w-4 h-4" />` (or assign it to a capitalized local first,
since JSX needs an uppercase identifier) and let it inherit `currentColor` from the
surrounding text — `ChannelSidebar`'s default row, `Channels/Show`'s channel header, and
`CreateChannelPanel`'s type picker all do exactly that. An unregistered type falls back
to `Hash`. The backend `ChannelType::icon()` is a separate string the frontend never
reads.

### Inline panels

`Channels/Show` tracks a `mainView: MainView` union (`types/index.ts`) — `{ type:
'channel' }` normally, or `{ type: 'create-channel' | 'invite' | 'room-settings' }` while
one of `ChannelSidebar`'s three room-management affordances ("+" Add channel, invite,
settings) is open. Its header and body both branch on `mainView.type`: the `'channel'`
case is the normal channel header/content described above; the other three render a small
header (icon, title, a close button that resets `mainView`) and the matching
panel — `CreateChannelPanel`/`InvitePanel`/`RoomSettingsPanel` — in place of the channel
content, none of them a centered modal. Room role management is not a `mainView` of its
own: it is the Roles tab inside `RoomSettingsPanel` (see
`docs/roles-and-permissions.md`). `ChannelSidebar` is purely presentational about
this: it takes `activeView: MainView` plus `onSelectCreateChannel`/`onSelectInvite`/
`onSelectRoomSettings` callbacks rather than owning any open/closed state itself, and gives the
triggering affordance the same active styling a selected channel row gets
(`activeView.type === '…'`), while a channel row is only "active" when `activeView.type
=== 'channel'` — so opening one of these panels visually deactivates whatever channel
was previously showing. This state is plain `useState`, not a Zustand store: only
`Channels/Show` needs it, and Inertia's default `preserveState: false` already remounts
the page (resetting it for free) on every channel switch.

`ChannelVisibilityPanel` (the lock icon) is a different mechanic, not part of `mainView` —
see `docs/roles-and-permissions.md`'s "Channel visibility" for why it's absolutely
positioned below the channel header instead (reading as inline without actually
resizing/pushing the channel content, so the message list's scroll position never
moves), toggled independently of whichever `mainView` is showing.

### Realtime propagation

Channel events reach only members who can see the channel:

| Event | Unrestricted channel | Role-restricted channel |
|---|---|---|
| `ChannelCreated`, `ChannelUpdated` (carry the channel) | `room.{roomId}` | each viewer's `App.Models.User.{id}` |
| `ChannelDeleted` (ids only), `ChannelsReordered` (ids and positions) | `room.{roomId}` | `room.{roomId}` |

`room.{roomId}` is a private channel distinct from `channel.{id}` (per-channel presence)
and `voice.channel.{id}` (per-channel voice roster). `routes/channels.php` gates it on
`Room::hasMember`, so only id-only events may carry anything about a restricted channel
there; the store ignores an id it doesn't hold.

`Channel::broadcastAudience()` chooses the destination, and `Channel::viewerIds()` is
the set-based form of `Channel::isVisibleTo()` it uses for restricted channels. Both are
evaluated when the queued broadcast runs.

When an update changes `visibility_role_ids`, `Api\ChannelController::update` compares
the viewers before and after. Members who gain access receive `ChannelCreated`; members
who lose it receive `ChannelDeleted`; both are addressed to their own user channel. That
`ChannelDeleted` is sent without `->toOthers()`, because an actor who locks themselves
out gets no removal from the HTTP response.

A `ChannelDeleted` from either source also reaches `handleChannelRemoved()`
(`services/roomSync.ts`), so deletion and lost access behave the same: a tab with the
channel open visits `/rooms/{roomId}` (the first visible text channel, else `/`), which
unmounts the page and leaves its subscriptions, and a tab in a voice call on the channel
leaves the call whichever page it shows.

This is a cooperative client-side leave. Reverb authorizes a subscription when it is
made, so a client that ignores the event keeps an already-authorized `channel.{id}` or
`voice.channel.{id}` subscription until it reconnects. Changes to role assignments, role permissions, or deleted roles do not push sidebar updates; the next
page load reflects them.

`Api\ChannelController::store`/`update`/`destroy` each dispatch
`ChannelCreated`/`ChannelUpdated`/`ChannelDeleted` (`app/Events/`) with `->toOthers()`.
`ChannelUpdated`/`ChannelDeleted` are triggered by the sidebar row menu (see "Renaming,
reordering, and deleting"). `Api\ChannelController::reorder` additionally dispatches
`ChannelsReordered`, carrying the full post-reorder `order` array
(`[{id, position}, ...]`) rather than a delta.

The same `room.{roomId}` channel also carries room- and membership-level events:
`RoomMemberJoined` (`Room::addMember` — every join path, invite link or otherwise) with
the joining member's user payload; `RoomMemberLeft` (`RoomMembershipService::detach` —
the single chokepoint under kick/ban/leave) with just `room_id`/`user_id`; `RoomUpdated`
(`RoomService::update`, an owner transfer inside `RoomMembershipService`, and
`AvatarService::upload` for `purpose: 'room'`) with the room's `id`/`name`/`icon_url`/
`owner_id`; and `RoomDeleted` (`RoomService::delete`, dispatched before the room row and
its cascades are removed) carrying only the scalar `room_id` — never the model itself,
since by the time a queued listener processes it the row may already be gone.

Frontend: `services/echo.ts`'s `subscribeRooms()` (every `room.{roomId}`) and
`subscribeUserChannels()` (the viewer's `App.Models.User.{id}`) dispatch the channel
events into `useChannels` (`stores/index.ts`, keyed by `roomId`, same reducer-style
shape as `useMessages`, with the same id-based dup-guard on `addChannel`). `app.tsx`
owns both subscriptions. `ChannelSidebar` seeds `useChannels` from its `channels` prop on
mount/room-change and reads its channel list from the store.

## Extending this system

Three distinct things can be added here — pick the narrowest one that fits:

1. **A new capability on an existing Feature** (e.g. a `send_polls` suffix on
   `TextFeature`). Add the suffix to that Feature's `capabilities()` — the
   auto-derived `all` group picks it up automatically. Add a named group only if the
   capability should be bundleable with a subset of the others. Then: add the real
   `hasCapability('feature.send_polls')` enforcement check at the operation's call site
   (normally inside that Feature's Service — see `docs/service-layer.md`), and add the
   key/group to whichever `ChannelType::capabilities()` list(s) should grant it. A
   capability nobody's `ChannelType` requests is unreachable.
2. **A new ChannelType reusing existing Features.** Implement `ChannelType` with a
   `capabilities()` list drawn from Features that already exist, register it in
   `ChannelTypeServiceProvider::boot()`. No enforcement code to write — `hasCapability()`
   resolves through `FeatureRegistry` for any registered type automatically. Mirror it
   on the frontend in `channelTypes.tsx`'s `REGISTRY`.
3. **A new Feature** (the operation doesn't fit `text`/`voice` at all). Add a `Feature`
   implementation, register it in `FeatureServiceProvider::boot()`, give it a real
   backend enforcement site, build its frontend component/hook the way
   `TextChannelContent`/`VoiceChannelPanel` are built, then reference it from whichever
   `ChannelType`'s `Content` wants it.

Capability keys are effectively permanent once shipped — `FeatureRegistryTest`
documents the boot-time failure (`InvalidArgumentException`) an unknown key produces.
Don't rename one casually.

### `feed`

`FeedChannelType` composes the same two Features as `forum` —
`['text.all', 'vote.all']` — but is rendered as a social-media-style feed: full post
cards in a single column instead of `forum`'s compact row list. A post has no
title/description split — just a message body (like a tweet) with optional
attachments, so its composer is a plain `MessageInput` with no `showTitleField`.
Comments are flat, message-and-reply style (`max_comment_depth: 1`, the same depth
`message_and_comment` uses), not `forum`'s unlimited nesting. `category()` is
`'forum'` — it shares `ForumChannelType`'s category (and `CreateChannelPanel` tab)
rather than introducing a new one. Like `forum`/`message_and_comment`, this is purely
a composition of existing Features — no new capability, no new backend enforcement
site.
