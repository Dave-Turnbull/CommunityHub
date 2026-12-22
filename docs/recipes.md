# Adding things — recipes

[← All docs](README.md) · See also: [conventions.md](conventions.md) ·
[testing.md](testing.md) · [build-a-channel-type.md](build-a-channel-type.md) · [planned-work.md](planned-work.md)

One recipe per kind of change: which files to touch, in what order, and which
existing path to reuse instead of building a parallel one.

- **New model + table:** migration with UUID PK → model with `HasUuids` (+ explicit
  `$table` if the pluralizer is wrong) → relations both directions.
- **New realtime action:** Api controller mutates → create/broadcast a
  `ShouldBroadcast` event `(scopeType, scopeId)` with `->toOthers()` → add a
  `.EventName` listener in `services/echo.ts` that updates the Zustand store.
- **New page:** Web controller returns `Inertia::render('Folder/Name', props)` →
  `resources/js/pages/Folder/Name.tsx` → add the route in `routes/web.php` →
  add the prop interface in `types/index.ts`.
- **New /api endpoint:** add under the `auth` group in `routes/api.php`, add the
  axios wrapper in `services/api.ts` (never call axios inline in a component).
- **New message mutation (pin, react-with-X, bulk delete, ...):** put it in
  `services/messageActions.ts` next to the existing three, following the same
  optimistic-write → await → reconcile-or-restore shape, and patch
  `services/messageCache.ts` alongside the store so a message changed outside the
  current window doesn't page back in stale. Have the endpoint return the
  authoritative payload the reconcile step needs (both reaction endpoints return the
  full `ReactionSummary[]` for exactly this). See `docs/messages-and-pagination.md`.
- **New way to land on a specific message (search result, pinned list, ...):**
  don't build a new fetch-and-scroll path — reuse "go to message" (see
  `docs/messages-and-pagination.md`'s "Jumping to a message"). Render a control
  that calls `useChat`'s `jumpToMessage(id)` (a no-op if the message is already
  in the window, otherwise an `?around=` fetch that replaces it) and set
  `MessageList`'s `scrollTo` to `{ id, token }` to scroll/flash it, the same two
  calls `TextChannelContent`'s reply-click handler already makes. A cross-scope
  result (a different channel/conversation than the one currently open) instead
  needs a full navigation to that scope's `?message={id}` URL — see
  `Web\MessageController::show`, the direct-link resolver.
- **New feature, either side:** add the Feature/Vitest test alongside it (see
  [testing.md](testing.md)), then update the relevant `CLAUDE.md` section or `/docs/*.md`
  file in the same change (see `CLAUDE.md`'s `## Docs`).
- **New Feature operation (send X, join Y, change Z):** don't write it inline in a
  controller — add or extend an `app/Services/{Operation}Service.php` class (see
  `docs/service-layer.md`). The method does its own authorization first
  (`hasCapability()`/`PermissionChecker`/membership/ownership, whichever applies), then
  the operation itself; the controller becomes validate-request → call the Service →
  return JSON. If the operation is genuinely client-orchestrated (like voice — see
  `docs/voice.md`), the Service can be thin or absent on the backend and the real logic
  lives in a same-named frontend module under `resources/js/services/` instead —
  "give it a Service" means "put the logic in one clearly-owned place," not "put it on
  the backend."
- **New permission-gated action:** if the action needs a genuinely new
  permission, add a case to `App\Support\Permission` (and know that adding
  the case alone does nothing — see the trap-#24-shaped warning in
  `docs/roles-and-permissions.md`). Add a policy method (`create`/`manage`, or a new
  ability name) that calls `PermissionChecker::can($user, Permission::Whatever,
  $room)` — see `ChannelPolicy`/`RolePolicy` for the shape — rather than an
  inline `abort_unless($room->hasMember(...))`. Call it via `Gate::authorize(...)`
  in the controller. If the frontend needs to conditionally show the
  affordance (a button, a menu item), compute a `can_xxx` boolean server-side
  with `Gate::allows(...)` and thread it through as an Inertia prop — don't
  re-implement the permission check in JS.
- **New capability on an *existing* Feature (not a whole new Feature):** add a suffix
  to that Feature's `capabilities()` array (e.g. a new `'send_polls' => '...'` entry on
  `TextFeature`) — the auto-derived `all` group picks it up with no extra step. Add a
  named group in `groups()` only if the new capability should be bundleable with a
  subset of the others (see `docs/capabilities-and-channel-types.md`). Then, the two
  things that make it real rather than inert (same trap shape as trap #24): (1) add the
  actual `hasCapability('feature.send_polls')` enforcement check at the operation's real
  call site, normally inside that Feature's Service (`docs/service-layer.md`); (2) add
  the new key/group to whichever `ChannelType::capabilities()` list(s) should grant it —
  a capability nobody's `ChannelType` requests is unreachable. Capability keys are
  effectively permanent once shipped (`FeatureRegistryTest` documents the boot-time
  failure an unknown key produces) — don't rename one casually.
- **New built-in channel type reusing existing Features (text/voice):**
  implement `App\Support\ChannelTypes\ChannelType` (see `docs/
  capabilities-and-channel-types.md` for the shape) with a `capabilities()` returning
  the capability/group keys you want granted, a `category()` (`'standard'` or `'mod'` —
  `'mod'` requires `Permission::ManageModChannels` to create, see `docs/
  roles-and-permissions.md`'s "Channel creation is category-gated"), and a `description()`
  for the create-channel UI, then register it in `ChannelTypeServiceProvider::boot()`. No
  separate allow-list to update — `hasCapability()` resolves through `FeatureRegistry`
  automatically, and `ChannelPolicy::creatableTypeKeys()` picks the new type up
  automatically too. On the frontend, add a matching entry to
  `services/channelTypes.tsx`'s `REGISTRY` (icon/label/order/category/description/
  capabilities, plus a `Content` component and a `SidebarItem` if it needs custom
  sidebar rendering; omit either to get an empty-state main pane / a plain link).
  `KNOWN_CHANNEL_TYPES`'s ordering falls out automatically.
- **New built-in channel type needing a genuinely new Feature (not just
  text/voice):** first add the Feature — `App\Support\Capabilities\Feature` (see
  `docs/capabilities-and-channel-types.md` for the shape), register it in
  `FeatureServiceProvider::boot()`, and give it a real backend enforcement site (a
  Service/controller checking `hasCapability()` — see `docs/service-layer.md` for why
  a permission with no enforcement site is a real trap, same shape as trap #24). On the
  frontend, build the Feature's own component (own hook or state, own UI) the way
  `TextChannelContent`/`VoiceChannelPanel` are built, then reference it from whichever
  `ChannelType`'s `Content` wants it. The Feature's entry-point hook calls
  `useRequireCapability('feature.suffix', 'useThing')` (`hooks/useRequireCapability.tsx`),
  so using it in a type that isn't granted the capability throws. Both of the above are the code-level
  extensibility mechanism available today — see [planned-work.md](planned-work.md) for the larger,
  not-yet-built runtime-installable plugin version of this same idea, and don't start
  building that without an explicit go-ahead.
- **New outbound email:** add a `Mailable` in `app/Mail/` (`implements
  ShouldQueue` so it goes through the `worker` container, not the request), a
  plain Blade view in `resources/views/emails/`, send via
  `Mail::to($x)->send(new SomeMail(...))`. Check it lands in Mailpit
  (`localhost:8025`) — and remember to `docker compose restart worker` after
  changing any `MAIL_*` env var (see trap #18).
- **New notification category — two halves, both required (see trap #24 for what
  happens if you skip the second), full detail in `docs/notifications.md`:**
  1. *Make it configurable:* add it to `NotificationPreference::DEFAULTS`, the
     `NotificationCategory` union in `types/index.ts`, and a label in
     `NOTIFICATION_CATEGORY_LABELS`.
  2. *Make it fire:* call `Notification::notify($userId, 'your_category', [...data])`
     at the triggering action, checking `ChannelFocus::isFocused()` first if it's
     channel-scoped, and `NotificationPreference::for()['email']` if it needs email too —
     but email only actually sends for a category in
     `NotificationPreference::EMAIL_SUPPORTED` (currently just `room_invite`); adding a
     new email-sending category means adding it there too (it's clamped `false`
     otherwise, both on read and on write) *and* adding a real `Mailable`
     (`app/Mail/`) — the preference alone sends nothing.
     A channel-scoped category should resolve through
     `NotificationPreference::forChannel($userId, $category, $channel)` instead of
     `for()`, and pass the result's `in_app`/`push` into `notify()`'s `$inApp`/`$push`
     parameters rather than letting `notify()` re-check `for()` itself — see
     docs/notifications.md's "Preference layers" for why (`room_message`/`mention`
     are the existing example).

  On the frontend, add a `{Category}NotificationData` interface in `types/index.ts`
  and a matching arm to the `AppNotification` discriminated union, then a `case` to the
  `present()` switch in `components/messages/NotificationFeed.tsx`. `tsconfig.json`
  sets `noImplicitReturns` specifically so a forgotten `case` here is a real compile
  error rather than a silent `undefined` at runtime — don't remove that flag.
- **New voice-adjacent feature:** don't reach for a new `ShouldBroadcast` event for
  anything latency-sensitive (SDP/ICE, mute state) — whisper on the existing
  `voice.channel.{id}`/`voice.conversation.{id}` presence channel instead (see
  `docs/voice.md`), and mint a new dedicated `voice.*` channel rather than
  reusing `channel.{id}`/`conversation.{id}` if a new scope needs its own roster/auth
  rule. To observe or join a voice scope, always go through
  `services/voicePresence.ts`'s `subscribeVoiceRoster()` — never call `services/
  echo.ts`'s `joinVoiceChannel()` directly a second time for the same scope (see trap
  #32). `RTCPeerConnection`/`MediaStream` objects go in `services/webrtc.ts`'s
  module-level maps; the current user's own call state (mute/connection/scope) goes
  in `useVoice`; the shared, anyone-can-read participant list goes in `useVoiceRoster`
  — never merge these three. `useVoiceChannel` is shared by every surface that can
  join/leave/display a given scope's call (`VoiceChannelPanel`, `VoiceBar`,
  `VoiceChannelSidebarItem`) — don't add an unmount-triggered `leaveVoice()` to it or
  a new consumer, `webrtc.ts`'s `joinVoice()` already leaves any previous call itself
  (see trap #37). Anything that has to keep working across navigation (remote audio
  playback is the existing case) mounts from `app.tsx`, not from a page or a call-UI
  component — see `VoiceAudioHost`.
