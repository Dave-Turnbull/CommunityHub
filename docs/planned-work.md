# Planned work

[← All docs](README.md) · See also: [architecture-vision.md](architecture-vision.md) ·
[e2ee-proposal.md](e2ee-proposal.md)

Features that have been scoped but deliberately not built. Listing one here records
its known shape and open questions; it does not approve it.

**These are plans, not tasks in progress.** Do not implement any item below unless
the user explicitly asks for it by name — don't start it as a side effect of touching
notification code nearby, and don't treat its presence here as pre-approval. Each one
is a real architectural commitment (new tables, new UI surfaces, or a delivery
mechanism this app doesn't have yet) and deserves its own explicit go-ahead.

- **Frontend `ChannelCapabilityContext` + hook self-gating.** Each Feature's
  hook (`useChat`/a future `useCanvas`/etc.) would check a per-page context
  populated from the entity's resolved capabilities and throw a loud,
  clear error if used somewhere its capability wasn't granted — a
  programmer-error catcher, not a security control (the backend's `hasCapability()`
  checks remain the only real boundary — see `docs/capabilities-and-channel-types.md`).
  Deliberately deferred from the initial capability-system build: worth adding once
  there are enough Features for this class of mistake to actually be a papercut.
- **A persistent `MessageCacheDriver`, Capacitor/native SQLite in particular.**
  `services/messageCache.ts` is already driver-based and async precisely for this —
  `setMessageCacheDriver()` takes a `read`/`write`/`clear` triple, and a SQLite
  driver would store one run per scope as a `cached_messages` table keyed by
  `(scope_id, id)` ordered on `created_at` plus the run's two boundary flags. What
  is *not* designed yet, and needs deciding before any code: whether a persisted run
  may seed first paint (today the Inertia prop always wins, since it's server-fresh
  for that navigation — an offline-capable shell wants the opposite), how a run is
  invalidated across sessions when the server has moved on, and eviction policy for
  scopes a user hasn't opened in weeks. See `docs/messages-and-pagination.md`'s
  "Storage drivers" section.
- **Onboarding flow for first-time server owners.** Every user holds the global `Member`
  role by default, and that role is unrestricted (`has_room_permission_ceiling: false`)
  — so as shipped, *every* room is unrestricted and every permission is available to
  every room's Owner, until a server admin deliberately builds a restricted global role,
  configures its ceiling, and moves the relevant users onto *only* that role (not also
  the default Member — the union means holding any unrestricted role cancels a
  restriction out). Nothing in the product surfaces this today; a new server owner has
  no signal that this system exists or how to use it. A guided setup flow (e.g. shown
  once to the first bootstrapped Administrator) walking through "do you want to cap what
  rooms on this server can do — messaging, specific emoji sets, etc. — before anyone
  creates one" would make the ceiling system discoverable and usable without reading
  this doc first. Needs its own design pass (what it asks, when it's shown, whether it's
  skippable/revisitable from Settings later) before any code.
- **Runtime-installable channel-type plugins.** `App\Support\ChannelTypes\
  ChannelType` + `ChannelTypeRegistry` (see `docs/capabilities-and-channel-types.md`)
  is deliberately built as a **code-level** extension point — a new type ships
  in a normal deploy via its own service provider, no code in this app needs
  to change. Making that installable by a room owner *without* a deploy is a
  much bigger, security-sensitive undertaking that this milestone explicitly
  did not attempt: executing arbitrary third-party PHP inside the main
  Laravel process for every request touching that room is a serious
  multi-tenancy/RCE risk, and a frontend plugin bundle needs a real sandbox
  (a restricted-API iframe + postMessage bridge, not a raw dynamic
  `import()`) rather than trusting arbitrary JS with full DOM/network access.
  If this is ever built, look hard at an out-of-process contract instead of
  in-process code execution — e.g. the plugin author runs their own backend
  and CommunityHub calls declared webhook-style endpoints for
  server-side logic (similar to a Slack/Discord bot), while the frontend
  half loads in a sandboxed iframe with a typed SDK object instead of raw
  page access. This needs its own explicit design discussion before any code
  — don't start it as a side effect of touching `ChannelTypeRegistry`.
- **Code-gated ephemeral voice rooms.** A private voice channel type where clicking it
  prompts for a self-chosen 4/6/8-digit code rather than joining a fixed roster —
  entering the same code as someone else joins their spawned room; being one digit off
  puts you alone in a different one (no "wrong code" error, no enumeration signal). A
  real departure from every existing voice surface, which assumes a persisted `Channel`
  row is a hard precondition: `voice.channel.{id}`'s `Broadcast::channel` closure
  (`routes/channels.php`) does `Channel::find($id)` and denies auth outright if it
  returns null, and `VoiceSignalingService::canJoin()`/`ChannelPolicy` both take a real
  `Channel` model. A code-keyed room has no such row, so this needs either (a) a new,
  parallel presence-channel scheme (e.g. `voice.code.{roomId}.{code}`, room-membership
  checked directly with no `Channel`/`hasCapability()` involved — TURN/coturn creds
  already need no change, `VoiceSignalingService::iceServers()` is unscoped to any
  channel today) or (b) actually persisting a throwaway `Channel` row per code, which
  turns "ephemeral" into real rows needing a cleanup/expiry story. No existing pattern
  in this codebase to model an ephemeral, non-DB-backed room after — this would be a
  genuinely new concept, not an extension of `ChannelType`/`ChannelTypeRegistry`. Needs
  a design pass on: room lifecycle (expires when empty? after a timeout regardless?),
  whether codes are scoped per-room or instance-wide, and rate-limiting code entry
  (guessing adjacent codes to land in someone else's room is the obvious abuse case)
  before any code.
