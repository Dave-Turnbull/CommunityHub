# CommunityHub documentation

Formal, standalone reference documentation for specific subsystems and features. These
files describe how the code currently works — they are not changelogs or narrated
histories of how a feature was built. The one deliberate exception is
[architecture-vision.md](architecture-vision.md), which states design *intent* rather
than current mechanics, and is clearly marked as such. For repo-wide orientation
(stack, run commands, hard rules, the short form of each convention), see `CLAUDE.md` at the
project root.

This page is the hub every doc links back to. Every file here (plus `CLAUDE.md`) starts
with a `[← All docs](README.md) · See also: ...` line and, where relevant, ends with
cross-links to the docs it most overlaps with — follow those rather than searching, they
encode the actual dependency graph between subsystems.

**New to the repo?** Start at [quickstart.md](quickstart.md), not here.

## Index

- [quickstart.md](quickstart.md) — boot the stack, seed demo data, make one real
  change and watch it go out over HTTP and the WebSocket. Read this first.
- [traps.md](traps.md) — every non-obvious gotcha already hit in this codebase,
  grouped by subsystem, so it doesn't get hit twice. `CLAUDE.md`'s own traps section
  is now just a short index into this file.
- [conventions.md](conventions.md) — the full reasoning and mechanics behind each
  cross-cutting rule `CLAUDE.md`'s `## Conventions` states in a line or two.
- [directory-map.md](directory-map.md) — the annotated per-file map of the repo:
  what each directory and notable file is for, with a pointer to its doc.
- [recipes.md](recipes.md) — one recipe per kind of change (new model, page,
  endpoint, realtime action, permission, capability, channel type, email,
  notification category, voice-adjacent feature).
- [testing.md](testing.md) — the backend and frontend suite setup, test
  conventions, and HTTP-level verification against the live dev stack.
- [deployment.md](deployment.md) — the dev and production compose files, the rules
  for running behind a reverse proxy, and every environment variable.
- [planned-work.md](planned-work.md) — **plans, not approved tasks.** Features that
  are scoped but deliberately unbuilt, each needing an explicit go-ahead.
- [architecture-vision.md](architecture-vision.md) — the design philosophy: base
  communication primitives (Features) composed into user-facing surfaces
  (ChannelTypes), the principles that keep that composition coherent, where the
  architecture is headed, and the current known gaps.
- [build-a-channel-type.md](build-a-channel-type.md) — tutorial: add a new channel
  type by composing existing capabilities, worked end-to-end (backend class,
  registration, frontend descriptor, tests) with zero new enforcement code.
- [capabilities-and-channel-types.md](capabilities-and-channel-types.md) — the
  Feature/ChannelType capability system, built-in channel types, and channel
  create/update/delete management.
- [service-layer.md](service-layer.md) — the `app/Services/{Operation}Service`
  convention: where a Feature's server-side operations and their authorization live.
- [voice.md](voice.md) — WebRTC call orchestration, presence vs. call-membership,
  signaling transport, the single-active-call guard, device preferences, TURN.
- [roles-and-permissions.md](roles-and-permissions.md) — the RBAC schema, permission
  resolution, default roles (room and global/instance-wide), the per-room rank
  hierarchy, channel visibility restriction, direct-message restriction, kick/ban, and
  every enforcement point.
- [notifications.md](notifications.md) — the notification model, producers, focus
  suppression, preferences, and the delivery surface.
- [messages-and-pagination.md](messages-and-pagination.md) — the two-way cursor
  endpoint, the trimmed client-side message window and its jump-to-present
  affordance, the contiguous-run message cache and its driver seam, and the
  optimistic edit/reaction/delete path.
- [message-formatting.md](message-formatting.md) — the render-only link and inline
  formatting syntax for message bodies, how ambiguous cases resolve, and the
  safety model.
- [conversations-and-invites.md](conversations-and-invites.md) — message scoping,
  conversation creation/deduplication, group participants, room invites, the
  three independently-toggleable server signup paths, and the optional default room
  accounts are joined to automatically.
- [auth-and-sso.md](auth-and-sso.md) — password login, the optional Authentik/OAuth
  login method (account linking vs. provisioning, the "auto sign-on" behavior), and
  why linking never trusts an IdP email claim alone, and password reset/change.
- [attachments.md](attachments.md) — upload storage (the private `local` disk, not
  `public`), why `Attachment::url` is a computed route rather than a direct storage
  link, `AttachmentPolicy`/`MessagePolicy` (an attachment is exactly as visible as its
  message), and why deleting a message really deletes its attachments even though the
  message itself only soft-deletes.
- [avatars.md](avatars.md) — client-side crop-to-square upload for user/room/
  conversation avatars, `Avatar`'s storage/serving/cleanup-on-replace model, and how it
  differs from the message-attachment path.
- [status.md](status.md) — the status/custom-status/color schema, `StatusFeature`,
  `UserStatusService`, the live-broadcast contract, and the `UserStatusPopover` UI.
- [comments-and-voting.md](comments-and-voting.md) — the polymorphic message scope
  (comments as messages whose parent is another message), the `comments_enabled`
  parameter + standalone `Permission::Comment`/`Vote`, the `vote` Feature, tombstone
  vs. cascade deletion, score+timeframe sorting, and the `forum` `ChannelType`.
- [unread-counts.md](unread-counts.md) — per-user read markers, what counts as unread (and
  the join-time baseline), the set-based count queries and how channel visibility is
  applied inside them, the sidebar/rail surfaces, and the "accurate as of last navigation"
  limitation.
- [e2ee-proposal.md](e2ee-proposal.md) — **proposal, not implemented/approved.**
  Requirements sketch for a purpose-built end-to-end-encrypted communication Feature
  and the multi-device key system it depends on.
- [responsive-layout.md](responsive-layout.md) — the breakpoint contract
  (`useBreakpoint.ts`), `AppShell`'s inline-vs-drawer rendering, how a drawer
  closes, and the `SidebarToggleButton` affordance.
- [gif-picker.md](gif-picker.md) — the multi-provider GIF search/trending picker
  (`GifProvider`/`GiphyProvider`/`KlipyProvider`, availability/cooldown failover,
  response caching), sending a picked GIF as an attachment, and the inline link
  auto-preview for bare `.gif`/`.webp`/`.mp4`/`.webm` message links.
- [theming.md](theming.md) — the CSS-variable-backed theme token system
  (backgrounds, panel borders, text, accent/status/feedback colors, radius,
  border width, typography), the
  built-in presets and per-variable overrides in Settings' Appearance panel
  (`ThemePreference`, `ThemeTokens`), and how to add another preset or a new token.

## Keeping this up to date

When a change adds or meaningfully alters a subsystem covered here, update the relevant
file in the same change — or add a new file if the subsystem doesn't have one yet, and
link it from this index. See `CLAUDE.md`'s "Docs" section for the ground rules.
