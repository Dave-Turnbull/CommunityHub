# Directory map

[← All docs](README.md) · See also: [service-layer.md](service-layer.md) ·
[capabilities-and-channel-types.md](capabilities-and-channel-types.md) · [quickstart.md](quickstart.md)

The annotated, per-file map of the repo: what each directory and notable file is for,
with a pointer to the doc that covers it in depth. `CLAUDE.md` carries only the
top-level outline; this is the full version. Paths in `see docs/...` pointers are
relative to the repo root.

```
app/
  Events/                     ShouldBroadcast events (Message*, ReactionChanged,
                               NotificationCreated, Channel*, Room* — see docs/
                               capabilities-and-channel-types.md)
  Console/Commands/
    BootstrapGlobalAdmin.php  `app:bootstrap-admin {email}` — the one bootstrap path for
                               the first instance-wide Administrator role, see docs/
                               roles-and-permissions.md
  Jobs/                       queued jobs, run by the `worker` container —
                               EnrollExistingUsersInDefaultRoom (see docs/
                               conversations-and-invites.md's "Default room")
  Http/Controllers/
    Web/                      Inertia page controllers (return Inertia::render).
                               SettingsController::show computes can_manage_global_roles
                               (see docs/roles-and-permissions.md), which gates whether
                               Settings/Index.tsx's Roles tab renders at all;
                               MessageController::show is the "go to message" direct-link
                               resolver — GET /messages/{message} checks the same
                               visibility a normal page load would (via MessagePolicy,
                               see docs/attachments.md), then redirects to
                               the channel/conversation with ?message= (see docs/
                               messages-and-pagination.md's "Jumping to a message");
                               AttachmentController::show is the only place an
                               attachment's bytes are ever served from — GET
                               /attachments/{attachment}, gated by AttachmentPolicy
                               (see docs/attachments.md), never a direct storage URL;
                               GifFavoriteController::show is the same for a GIF
                               favorite's bytes — GET /gif-favorites/{favorite}, gated
                               by GifFavoritePolicy (any authenticated user, mirroring
                               avatar serving — see docs/gif-picker.md's "Favorites");
                               AvatarController::show is the equivalent for avatars — GET
                               /avatars/{avatar}, gated only by the route's own `auth`
                               group (an avatar is as visible as its owner already is),
                               see docs/avatars.md;
                               EmailVerificationController is notice/verify/resend —
                               always registered regardless of
                               config('verification.enabled'), see
                               EnsureEmailIsVerifiedIfRequired; AuthentikController is
                               redirect/callback/showLinkAccount/linkAccount — the
                               optional OAuth login method, gated per-request by
                               config('services.authentik.enabled'), see
                               docs/auth-and-sso.md; PasswordResetController is
                               showForgot/sendLink/showReset/reset — the guest
                               forgot/reset-password flow, see docs/auth-and-sso.md's
                               "Password reset and change"
    Web/Concerns/              AcceptsPendingRoomInvite — the pending-room-invite
                               completion step shared by AuthController and
                               AuthentikController (both can be the last step of a
                               login/register flow), see docs/auth-and-sso.md
    Api/                      JSON controllers (axios targets), thin translators over
                               app/Services/ — see docs/service-layer.md.
                               AvatarController is store — POST /api/avatars, uploads a
                               user/room/conversation avatar (see docs/avatars.md);
                               ChannelFocusController is the focus/blur heartbeat
                               endpoint (see docs/notifications.md); ReadMarkerController
                               is channel/conversation mark-read (see docs/unread-counts.md);
                               ConversationController
                               (distinct from Web\ConversationController) handles
                               candidates/resolve/store/addParticipants (see docs/
                               conversations-and-invites.md); VoiceIceServersController/
                               VoiceDevicePreferenceController (see docs/voice.md);
                               GifController is providers/search/trending/send — the
                               GIF picker, backed by GifSearchService (see
                               docs/gif-picker.md); GifFavoriteController is
                               index/store/destroy/send for permanent GIF favorites,
                               backed by GifFavoriteService; GifCustomUrlController is
                               index/store/destroy for a user's custom GIF-URL list,
                               backed by GifCustomUrlService (see docs/gif-picker.md's
                               "Favorites"/"Custom lists");
                               ChannelController (distinct from Web\ChannelController) is
                               store/update/destroy/reorder — channel CRUD, plus
                               visibility_role_ids and permission_overrides on update (see
                               docs/roles-and-permissions.md's "Channel visibility"/"Room
                               permission ceilings") — both gated separately from the rest
                               of update, both behind the same ManageChannelVisibility
                               ability (docs/capabilities-and-channel-types.md);
                               RoleController is index/store/update/destroy/addMember/
                               removeMember for room roles, plus indexGlobal/storeGlobal/
                               reorderGlobal for instance-wide roles — index/indexGlobal
                               back RoomRolesPanel.tsx/Settings' self-fetching Roles tab
                               respectively, and decorate every returned Role with
                               can_manage/grantable_permissions/grantable_channel_categories
                               plus (global roles only) can_manage_ceiling/
                               grantable_ceiling_permissions/the current ceiling state
                               (see docs/roles-and-permissions.md); RoleRoomCeilingController
                               is update — a global role's room-permission ceiling, gated
                               by RolePolicy::manageCeiling (see docs/
                               roles-and-permissions.md's "Room permission ceilings");
                               RoomMemberController is
                               destroy/ban/bans/unban — kick/ban a room member, bans lists
                               a room's bans (see docs/
                               roles-and-permissions.md's "Kick and ban");
                               RoomController (distinct from Web\RoomController) is
                               update/destroy/leave — rename/re-icon (ManageRoom), delete
                               (owner only), leave (any non-owner member), see docs/
                               roles-and-permissions.md's "Room settings: edit, leave,
                               delete";
                               ThemePreferenceController is
                               show/update for the Appearance panel's preset + per-variable
                               overrides (see docs/theming.md); InstanceSettingsController
                               is show/update for the three signup-path toggles plus
                               rooms/updateDefaultRoom for the optional default room
                               accounts auto-join (see docs/conversations-and-invites.md's
                               "Default room"), backing
                               Settings' self-fetching "Server" tab, gated by
                               InstanceSettingPolicy (see docs/conversations-and-
                               invites.md's "Server invites"); ServerInviteController is
                               index/store/destroy — list outstanding, create, and revoke
                               account-creation invites, all gated by
                               ServerInvitePolicy/Permission::InviteServer
    Controller.php            empty abstract base — Laravel ships none by default, keep it
  Http/Middleware/
    HandleInertiaRequests.php shares auth.user, rooms (with has_unread), conversations
                               (with unread_count — docs/unread-counts.md),
                               recentCustomStatuses (see docs/status.md),
                               registrationPaths (see docs/conversations-and-
                               invites.md's "Server invites"), flash
    EnsureEmailIsVerifiedIfRequired.php  wraps Laravel's stock
                               EnsureEmailIsVerified so verification enforcement
                               is a runtime config('verification.enabled') toggle
                               rather than baked into route registration —
                               always on the authenticated route group in
                               routes/web.php; see config/verification.php
  Mail/                       Mailable classes (RoomInviteMail, ServerInviteMail, PasswordResetMail),
                               ShouldQueue — sent via the `worker` container, Mailpit
                               catches them in dev
  Models/                     all UUID-keyed (HasUuids); Notification is the exception to
                               the "table name matches model" convention — see trap #22
                               (UserOAuthIdentity is the same class of exception —
                               Laravel's pluralizer mangles "OAuth" into "o_auth", see
                               docs/auth-and-sso.md — but for a different reason: an
                               explicit $table on a normally-well-pluralized name, not a
                               reserved-shape collision).
                               User always implements MustVerifyEmail — inert on its own,
                               only enforced when EnsureEmailIsVerifiedIfRequired's runtime
                               config check is on, see config/verification.php.
                               NotificationPreference/VoiceDevicePreference — see docs/
                               notifications.md and docs/voice.md; RoomNotificationDefault
                               (a room's default per category, sparse) and
                               ChannelNotificationPreference (a user's own per-channel
                               override, sparse, independently-nullable in_app/push — no
                               email column, see docs/notifications.md's "Preferences") —
                               the two extra layers in NotificationPreference::forChannel's
                               resolution chain, see docs/notifications.md's "Preference
                               layers"; ReadMarker (per-user
                               last-read time per channel/conversation) — see docs/
                               unread-counts.md; Role/RolePermission/
                               RoleAssignment, ChannelRoleVisibility, RoomBan,
                               RoleRoomPermissionCeiling/RoleRoomChannelCategoryCeiling
                               (a global role's room-permission ceiling),
                               RoomPermissionCeiling/RoomChannelCategoryCeiling (a room's
                               own snapshotted ceiling), ChannelPermissionOverride
                               (schema only, not yet consumed) — see docs/
                               roles-and-permissions.md's "Room permission ceilings";
                               RecentCustomStatus — see docs/
                               status.md; ThemePreference
                               (one row per user: preset + jsonb overrides) — see docs/
                               theming.md; Vote, NotificationMute (schema only, not yet
                               enforced) — see docs/comments-and-voting.md;
                               InstanceSetting (single-row, instance-wide settings — the
                               three signup-path toggles plus default_room_id, the optional
                               room accounts auto-join; the toggles are lazily seeded from
                               config/registration.php's env defaults via
                               InstanceSetting::current()), ServerInvite (grants account
                               creation, distinct from RoomInvite which grants room
                               membership) — see docs/conversations-and-invites.md's
                               "Server invites"; UserOAuthIdentity (a user's linked
                               OAuth identities — join table, not columns on User, so
                               password + OAuth login can coexist) — see docs/
                               auth-and-sso.md; GifFavorite (a permanent per-user copy
                               of a GIF/clip's bytes on the private `local` disk, plus
                               InstanceSetting.max_gif_favorites, the per-user cap),
                               GifCustomUrl (a user's custom GIF-URL list — URL +
                               position only, nothing fetched/stored) — see docs/
                               gif-picker.md's "Favorites"/"Custom lists";
                               Avatar (owner_type/owner_id, no FK —
                               the three owner types don't share a table) — a cropped
                               user/room/conversation avatar, see docs/avatars.md
  Policies/                   authorization seams beyond simple membership checks —
                               see docs/roles-and-permissions.md and docs/
                               conversations-and-invites.md. RoomPolicy::update/delete
                               gate room edit (ManageRoom) and delete (owner only), see
                               docs/roles-and-permissions.md; RoomMemberPolicy backs
                               RoomMember (Laravel's convention-based auto-discovery
                               maps the RoomMember model to it) — kick/ban, a different
                               hierarchy comparison than RolePolicy's, see docs/
                               roles-and-permissions.md; MessagePolicy::view is "can this
                               user see this message" (channel room-membership +
                               visibility, or conversation participancy — a comment
                               defers to its root ancestor's scope, see docs/
                               comments-and-voting.md) starting from a
                               Message row — used by Web\MessageController::show and by
                               AttachmentPolicy::view, which defers to it once an
                               attachment is on a sent message (uploader-only before
                               that) — see docs/attachments.md; InstanceSettingPolicy and
                               ServerInvitePolicy both reuse the same ManageRoles-at-
                               global-tier check as managing global roles — see docs/
                               conversations-and-invites.md's "Server invites";
                               GifFavoritePolicy::view allows any authenticated user
                               (mirroring avatar serving) — see docs/gif-picker.md's
                               "Favorites"
  Providers/
    ChannelTypeServiceProvider.php  registers every built-in ChannelType — see docs/
                               capabilities-and-channel-types.md (ForumChannelType,
                               MessageAndCommentChannelType — see docs/
                               comments-and-voting.md)
    FeatureServiceProvider.php      registers every built-in Feature — see docs/
                               capabilities-and-channel-types.md (TextFeature/
                               VoiceFeature/StatusFeature — the latter has no
                               ChannelType consumer yet, see docs/status.md;
                               VoteFeature — see docs/comments-and-voting.md)
    AppServiceProvider.php    wires Socialite's 'authentik' driver
                               (Event::listen(SocialiteWasCalled::class, ...)) — see
                               docs/auth-and-sso.md; registration is unconditional,
                               reachability is gated per-request elsewhere; also
                               registers the named per-user API rate limiters
                               (`messages`/`uploads`/`reactions`/`invites`/
                               `conversations`, limits in config/rate_limits.php)
  Services/                   {Operation}Service classes — see docs/service-layer.md.
                               Not the same thing as Support/Capabilities' Feature — a
                               Feature declares what a capability *is*, a Service is
                               where the operation actually lives and gets authorized.
                               AvatarService is upload (three authorization branches by
                               purpose: self-only/ManageRoom/participancy) plus
                               cleanupReplaced/deleteAllFor, the orphan-cleanup paths for a
                               hand-typed URL overwrite/clear and owner deletion, see docs/
                               avatars.md; RoomMembershipService is kick/ban/leave + the owner-transfer
                               flow when the target is a room's Owner (see docs/
                               roles-and-permissions.md); RoomService is room edit/delete
                               (edit cleans up an overwritten icon_url via AvatarService;
                               delete also clears attachment files, the room's icon
                               Avatar rows+files, and room-keyed
                               notifications the DB can't cascade); VoteService — see docs/
                               comments-and-voting.md; DefaultRoomService — every default-room
                               enrolment path (account creation, email verification, the
                               bulk job) plus the post-signup landing path, see docs/
                               conversations-and-invites.md's "Default room";
                               ServerInviteService — creation +
                               token validation for account-creation invites, see docs/
                               conversations-and-invites.md's "Server invites";
                               AuthentikLoginService — OAuth identity resolution
                               (linked/linkable/provision), see docs/auth-and-sso.md;
                               ReadMarkerService — mark-read + set-based unread counts
                               (conversations, channels, rooms), see docs/unread-counts.md;
                               GifSearchService — provider availability/cooldown
                               failover + response caching for the GIF picker, see
                               docs/gif-picker.md; AttachmentUploadService — the
                               shared "store bytes, create the Attachment row" path
                               behind both UploadController and GifController::send,
                               see docs/gif-picker.md/docs/attachments.md;
                               GifFavoriteService — add (SSRF-guarded download +
                               per-user cap)/remove for permanent GIF favorites, see
                               docs/gif-picker.md's "Favorites"; GifCustomUrlService —
                               CRUD for a user's custom GIF-URL list, nothing fetched
                               server-side, see docs/gif-picker.md's "Custom lists"
  Support/                    ChannelFocus (see docs/notifications.md); Permission/
                               PermissionChecker/PermissionCeiling (the last is the
                               grant-time "can only grant what you hold" primitive, room
                               and server tier both — see docs/
                               roles-and-permissions.md's "Room permission ceilings");
                               ChannelTypes/ + Capabilities/ (see docs/
                               capabilities-and-channel-types.md); Gifs/ — GifProvider
                               interface + GiphyProvider/KlipyProvider/
                               GifProviderRegistry/GifResultPage, plus
                               PrivateNetworkGuard (pure IP-range SSRF classification —
                               private/loopback/link-local/multicast for IPv4+IPv6,
                               including IPv4-mapped IPv6 and non-canonical IP literal
                               forms) and SafeUrlFetcher (the redirect-following,
                               content-type/size-capped downloader built on it), see
                               docs/gif-picker.md's "Favorites"; Theme/ThemeTokens —
                               the CSS-variable/preset allow-list ThemePreferenceController
                               validates against, mirrors resources/js/services/theme.ts
                               (see docs/theming.md)
bootstrap/
  app.php                     THE wiring file — routing, middleware groups
  providers.php               provider list (App\Providers\AppServiceProvider,
                               App\Providers\FeatureServiceProvider,
                               App\Providers\ChannelTypeServiceProvider)
config/                       hand-written; app.php has NO 'providers' key (see traps).
                               mail.php/services.php only override specific keys — the
                               rest is silently merged from framework defaults (trap #19);
                               turn.php is first-party voice infra config (coturn) — see
                               docs/voice.md
database/
  factories/                  one factory per model, all use HasFactory
  migrations/                 timestamped 2024_01_01_0000NN_*, UUID PKs
  seeders/DatabaseSeeder.php  demo data; never runs automatically.
                               DemoConversationSeeder holds the multi-week #general
                               backlog and also runs standalone (--class=...) against
                               an already-seeded DB — see docs/messages-and-pagination.md
docker/
  app/Dockerfile              multi-stage, multi-target (composer binary also copied into
                               app_runtime, see traps): composer_build → node_build (frontend,
                               `npm run build`) → nginx_runtime (nginx + built assets, no PHP)
                               → app_runtime (php-fpm; unnamed-default-equivalent, last in the
                               file, so dev's docker-compose.yml — no `target:` set — still
                               builds it unchanged). Only compose.yaml (production) builds
                               node_build/nginx_runtime; dev serves assets from the `vite`
                               dev-server container instead — see docs/deployment.md
  app/entrypoint.sh           mkdir storage, key:gen, wait-for-db, migrate, storage:link
  nginx/default.conf
resources/
  css/
    app.css                   theme variable definitions ([data-theme="classic"]) +
                               @layer base — see docs/theming.md
  views/
    app.blade.php              sets <html data-theme="classic">
    emails/                   plain Blade mail views (room-invite.blade.php) — no
                               markdown mail layout in this repo, keep them simple
  js/
    app.tsx                   Inertia bootstrap + QueryClientProvider; also owns the
                               one global presence subscription (see trap #38) and the
                               one global subscribeRooms() subscription (every room in
                               the shared `rooms` prop, resubscribed only when that id
                               set changes), and subscribeUserChannels() (the signed-in
                               user's own channel) — all keyed off router's 'navigate'
                               event, not any page; also tracks the currently-open room and
                               channel ids for services/roomSync.ts and hands it
                               webrtc's leaveVoice; mounts VoiceAudioHost beside <App>
                               so call playback is page-independent (see docs/voice.md)
    pages/                    one file per Inertia page (Auth — Login, Register,
                               ForgotPassword, ResetPassword, ..., Channels, DM, Rooms,
                               Settings, Invite — the invite-accept landing page).
                               Room role management has no page of its own — it's
                               RoomRolesPanel.tsx, the content of RoomSettingsPanel's
                               Roles tab (see docs/roles-and-permissions.md and
                               the ChannelSidebar/Channels entries below). Its
                               instance-wide equivalent is a Settings tab instead — see
                               components/settings/GlobalRolesSettings.tsx below
    components/
      chat/                   MessageList (the scroll container: a sentinel per
                               paging direction + element-anchored scroll
                               preservation, plus the `scrollTo` prop that scrolls to
                               and briefly flashes a "go to message" landing target),
                               MessageContent (renders a message/comment/forum-post
                               body's links + fixed inline formatting from
                               `services/messageFormat.ts` tokens — render-only, never
                               `dangerouslySetInnerHTML`; previews stay plain text — see
                               docs/message-formatting.md; also renders an inline
                               media preview below a `.gif`/`.webp`/`.mp4`/`.webm`
                               link, suppressible via its `showLinkPreviews` prop —
                               see docs/gif-picker.md),
                               MessageRow (its reply-context block is a button that
                               jumps to the replied-to message, rendering
                               ReplyPreviewContent for what it's replying to; its
                               optional "comment" popout — see
                               `commentsEnabled`/`maxCommentDepth`/`broadcastScope`,
                               forwarded from TextChannelContent via MessageList — is
                               how the `message_and_comment` channel type surfaces
                               inline comments, see docs/comments-and-voting.md),
                               CommentThread (a message's comment tree — recursive,
                               lazy-loaded children, shared by MessageRow's popout and
                               ForumChannelContent's post detail — see docs/
                               comments-and-voting.md),
                               ReplyPreviewContent (the reply-target preview shared by
                               MessageRow's reply-context and MessageInput's "Replying
                               to…" bar — an actual thumbnail for an image attachment,
                               not just its filename; text content if present alongside
                               it; a paperclip-plus-filename fallback only for a non-image
                               attachment with no content; nothing extra if neither),
                               MessageAttachments
                               (renders a message's `attachments[]` as inline embeds —
                               image/video thumbnail or a generic paperclip download link —
                               reusable anywhere a list of Attachment needs rendering,
                               not just MessageRow), AttachmentPreviewModal (the
                               lightbox MessageAttachments opens on an image/video
                               thumbnail click), MessageInput (its file-attach button
                               and GifPicker trigger are both gated by its
                               `canSendImages` prop, default true — see docs/
                               gif-picker.md; its
                               `leading` slot is where the jump-to-present button
                               renders, in line with the compose box, when a composer is
                               shown at all — `TextChannelContent` renders that same
                               button standalone instead when `canPost` is false, since
                               jumping to the present isn't a posting action and must
                               keep working even with no composer to hold it; it also
                               owns a composer-scoped error stack — see conventions.md's
                               bullet on composer errors; also reused as-is for
                               a forum post/comment composer, `scopeType: 'message'`
                               sending via `sendComment`, `showTitleField` for a
                               post's optional headline — see docs/
                               comments-and-voting.md),
                               TextChannelContent (owns the highlight state "go to
                               message" scrolls/flashes) — see docs/
                               messages-and-pagination.md's "Jumping to a message"
                               and docs/capabilities-and-channel-types.md;
                               TypingIndicator (the fixed-height "X is typing…" line above
                               the composer — see docs/messages-and-pagination.md's "Typing
                               indicators");
                               ForumChannelContent (the `forum` channel type's post
                               list + detail view) — see docs/comments-and-voting.md
      layout/                 AppShell (wraps every authenticated page: room rail +
                               sidebar + main content + optional right panel, owns
                               inline-vs-drawer responsive behavior — see docs/
                               responsive-layout.md), SidebarToggleButton (the hamburger
                               affordance that opens the left sidebar drawer below
                               `md` — see docs/responsive-layout.md), RoomRail
                               (unread dot from a room's `has_unread`), ChannelSidebar
                               (per-row unread badge from `unread_count` — see docs/
                               unread-counts.md; the "+ Add channel"/invite-people/
                               room-settings affordances don't open modals —
                               they call back up to Channels/Show, which swaps its
                               `mainView` state and renders the matching panel in place
                               of the channel content, showing that affordance as
                               "active" the same way an active channel row is — see
                               docs/capabilities-and-channel-types.md; channel rows carry
                               no per-row menu — rename/move/delete live in
                               ChannelPermissionsPanel, see that doc's "Renaming,
                               reordering, and deleting"), DMSidebar (unread_count badge),
                               MemberList (renders a per-member ⋯ action menu for every
                               member but the viewer whenever a roomId is passed, e.g.
                               from Channels/Show; its items are gated individually —
                               "Send message" on the member's own can_dm prop (see
                               docs/conversations-and-invites.md), Kick/Ban on
                               canManageMembers/canBanMembers — see docs/
                               roles-and-permissions.md),
                               ChannelPermissionsPanel (two independently-gated halves:
                               a "Channel" section — rename/move up/move down/delete,
                               gated on can_manage_channels, see docs/
                               capabilities-and-channel-types.md's "Renaming, reordering,
                               and deleting" — and, gated on
                               can_manage_channel_visibility, visibility — who sees this
                               channel — plus, filtered to what the channel's type
                               actually supports, per-role curated permission overrides,
                               one panel/one save — see docs/roles-and-permissions.md's
                               "Room permission ceilings". Channels/Show's lock button
                               opens it on *either* permission; unlike the `mainView` panels
                               above, this one is toggled by Channels/Show independently
                               of `mainView`: absolutely positioned below the channel
                               header (not a modal, not a floating Radix popover) so it
                               reads as inline without resizing the channel content
                               beneath it or moving the message list's scroll position;
                               closes on a second click of the lock button, a click
                               outside the header, or Cancel/a successful save), UserPanel
                               (the avatar+name trigger — see docs/status.md),
                               UserStatusPopover (the popup itself: status switcher,
                               custom status color+text+save, recent statuses,
                               Settings/Logout — see docs/status.md), InvitePanel,
                               CreateChannelPanel, RoomSettingsPanel (tabbed via ui/Tabs:
                               "Overview" — name/icon edit, leave, delete, each section
                               gated by can_manage_room/can_delete_room/ownership —
                               "Roles" (RoomRolesPanel, only when can_manage_roles) and
                               "Bans", the room's ban list with per-row Unban, present
                               only when can_ban_members; opened by ChannelSidebar's
                               settings button, shown to every member) — these render inline in
                               Channels/Show's main pane (see `mainView` above), not as
                               centered modals
      roles/                  RoleCard — one role's permission checklist + member
                               management, scope-agnostic (every API call is keyed by
                               role id, not room id) so it backs both RoomRolesPanel.tsx
                               and Settings' Roles tab — see docs/roles-and-permissions.md.
                               Splits a global role's checklist into "Server permissions"
                               (server-tier) and "Room permissions" (room-tier) sections;
                               a room role only ever shows the latter. RoomRolesPanel
                               self-fetches via GET /api/rooms/{room}/roles
                               (Api\RoleController::index) the same way
                               GlobalRolesSettings.tsx self-fetches the Settings Roles tab;
                               it renders bare (no pane wrapper/modal chrome) so its
                               host tab owns the layout.
                               PermissionToggleList — the one shared, Toggle-switch-based
                               permission checklist (grouped by PERMISSION_GROUPS, each
                               row labeled + described from PERMISSION_DESCRIPTIONS, grayed
                               out per `grantable`) reused by RoleCard, RoomCeilingSection,
                               and ChannelPermissionsPanel — adding a new permission means
                               extending the PermissionKey/PERMISSION_* maps once, not
                               touching any of these three surfaces. RoomCeilingSection —
                               a global role's room-permission-ceiling editor (only
                               rendered when `role.can_manage_ceiling` is true), reuses
                               PermissionToggleList scoped to room-tier permissions,
                               PATCHes /api/settings/roles/{role}/room-ceiling. TriStateOverride
                               — the Inherit/Allow/Deny segmented control
                               ChannelPermissionsPanel's override grid uses (a channel
                               override has a real third state a binary Toggle can't
                               represent — see PermissionChecker::canInChannel())
      rooms/                  OwnerTransferModal — the confirmation shown when
                               kicking/banning a room's Owner would make the acting
                               admin the new Owner, see docs/roles-and-permissions.md
      messages/                NotificationFeed (see docs/notifications.md); UserPicker
                               — see docs/conversations-and-invites.md; VoteControl —
                               see docs/comments-and-voting.md
      settings/                NotificationPreferences (see docs/notifications.md);
                               AudioSettings (see docs/voice.md); AppearanceSettings —
                               the Settings → Appearance panel: preset picker + a
                               generated control per theme variable (see docs/theming.md);
                               GlobalRolesSettings — the Roles tab, self-fetching (GET
                               /api/settings/roles) like the other settings tabs rather
                               than Inertia-prop-driven, only rendered when
                               SettingsController::show's can_manage_global_roles is
                               true (see docs/roles-and-permissions.md);
                               RegistrationSettings — the "Server" tab: the three signup-
                               path toggles, the default-room picker (explicit Save/Clear,
                               PUT /api/settings/instance/default-room) + a "generate
                               server invite" affordance + the outstanding-invites list with
                               per-row Revoke, self-fetching (GET/PATCH
                               /api/settings/instance, GET /api/server-invites), only
                               rendered when can_manage_instance_settings is true (see
                               docs/conversations-and-invites.md's "Server invites")
      voice/                  VoiceChannelPanel, VoiceBar — a channel/conversation's
                               main-pane voice UI. Both render ParticipantVolumeControl
                               per remote participant (speaking-ring Avatar + volume
                               Popover only — no audio). Both also ring the current user's
                               own avatar from useVoiceChannel's `selfSpeaking`. VoiceAudioHost, mounted once in
                               app.tsx beside the Inertia <App>, renders the actual hidden
                               <audio> playback element (RemoteParticipantAudio) for every
                               remote participant of the active call, so playback never
                               depends on which page is showing — see docs/voice.md.
                               VoiceChannelSidebarItem lives in
                               sidebar/, not here — see below
      sidebar/                Components that render *inside* ChannelSidebar's per-
                               channel-type row slot (`ChannelTypeDescriptor.
                               SidebarItem` — see docs/capabilities-and-channel-types.md),
                               as opposed to voice/'s main-pane content. VoiceChannelSidebarItem
                               (the row — a hover icon button toggles join/leave;
                               double-clicking anywhere on the row also joins, but never
                               leaves, see docs/voice.md) composes the VoiceParticipantList molecule
                               (who's in the call including the current user, muted or
                               not, each row's avatar ringed while its `speaking` flag is set) — kept separate because it's the "list of people/status
                               under a sidebar row" shape a future sidebar addition (a
                               music player's listener count, a per-channel elapsed-time
                               display) would also want, not something specific to voice
                               itself. See docs/voice.md.
      emoji/ ui/               EmojiPicker (wraps its lazy-loaded picker chunk in an
                               error boundary — a failed dynamic import degrades to a
                               small in-place fallback instead of crashing the channel
                               view, and calls the optional `onError` prop so a caller
                               like MessageInput can also surface it in its own error
                               stack), Avatar, Tooltip, Tabs (generic tabbed
                               container), Toggle (custom, no Radix Switch dependency),
                               Popover, DropdownMenu (thin Radix wrappers — EmojiPicker
                               and MessageRow's edit/delete menu are built on these
                               rather than importing Radix directly; UserStatusPopover
                               is too, see docs/status.md)
      gif/                     GifPicker (same lazy-chunk + error-boundary pattern as
                               EmojiPicker above, wrapping GifPickerPanel — provider
                               tabs plus Favorites/Custom tabs, debounced
                               search/trending, infinite-scroll grid, send-and-attach,
                               a hover star on every tile toggling a favorite, and a
                               `onInsertText` path for a Custom tile — see
                               docs/gif-picker.md)
    hooks/                    useChat (one scope's message window: loadOlder/
                               loadNewer/jumpToPresent/commitSent — see docs/
                               messages-and-pagination.md), useAutoScroll, useNotifications,
                               useChannelFocus (see docs/notifications.md), useMarkRead
                               (best-effort mark-read while a page is open — see docs/
                               unread-counts.md),
                               useVoiceChannel (see docs/voice.md)
    services/                 api.ts (axios — the only place a component may call axios
                               directly), channelTypes.tsx (frontend channel-type
                               registry; its `icon` field is a lucide-react icon
                               component, not a string — see docs/
                               capabilities-and-channel-types.md),
                               echo.ts (Reverb subscriptions; `typing` whisper via
                               `sendTyping`/`subscribe`'s listener; `subscribeRooms()`
                               is the one app-level subscription per room.{id} for
                               Channel*/ChannelsReordered (kept live in useChannels;
                               `subscribeUserChannels()` receives the ones addressed
                               to individual users on App.Models.User.{id})
                               plus RoomMemberJoined/Left/RoomUpdated/RoomDeleted,
                               which have no client store and instead delegate to
                               roomSync.ts), roomSync.ts (debounces/coalesces
                               room/member broadcasts with no client store into a
                               partial `router.reload({ only: [...] })`, or a full
                               `router.visit('/')` when the room deleted is the one
                               currently open; tracks the open room and channel ids for
                               app.tsx to set, and leaves a removed channel's page and
                               voice call), voicePresence.ts,
                               webrtc.ts, voiceCallGuard.ts, voiceActivation.ts,
                               connectionQuality.ts (getStats()-based per-peer quality
                               polling, no signaling involved — see docs/voice.md),
                               messageCache.ts (per-scope contiguous run of fetched
                               history behind a swappable async driver) and
                               messageActions.ts (the optimistic reaction/edit/delete
                               path) — see docs/messages-and-pagination.md,
                               messageFormat.ts (pure linear-time tokenizer for link/
                               inline-format rendering — see docs/message-formatting.md),
                               audioLevel.ts (dBFS level-meter math shared by the
                               AudioSettings mic test and voice activation — see
                               docs/voice.md), clientId.ts (localStorage-persisted
                               per-browser-install id), theme.ts (the token catalogue:
                               THEME_VARIABLES/THEME_PRESETS, resolveThemeValues/
                               applyThemeValues, hex↔"R G B" triplet conversion — see
                               docs/theming.md)
    stores/                   Zustand: useMessages (windowed + trimmed, see docs/
                               messages-and-pagination.md), usePresence, useUI, useNotifications,
                               useTyping (per-scope typing expiries — see docs/
                               messages-and-pagination.md),
                               useChannels (see docs/capabilities-and-channel-types.md),
                               useVoice, useVoiceRoster, useSpeaking, useVoiceVolume,
                               useRemoteStreamVersion, useConnectionQuality, useMicSensitivity
                               (send-threshold hysteresis + live AGC override — see docs/voice.md),
                               useTheme (current preset + per-variable overrides — see docs/theming.md)
    types/                    all shared interfaces + Inertia page-prop types;
                               `ChannelType` is `string`, not a closed union
    test/setup.ts             Vitest setup — @testing-library/jest-dom matchers +
                               an IntersectionObserver stub (jsdom has none, and
                               MessageList constructs one per paging direction)
    **/*.test.ts(x)           co-located next to the file under test
routes/
  web.php                     guest + auth Inertia routes; the authenticated group
                               carries EnsureEmailIsVerifiedIfRequired, and the
                               /email/verify|resend routes sit in their own
                               auth-only (not verified-gated) group so they're
                               reachable regardless of the flag. /auth/authentik/
                               redirect|callback and /auth/link-account are always
                               registered too — see docs/auth-and-sso.md for why
                               that gate lives in the controller, not here.
                               /forgot-password and /reset-password are guest-only
                               (PUT /settings/password is the logged-in change form)
  api.php                     /api/* under auth (session), axios targets, including
                               /settings/roles (global role list/store/reorder, self-
                               fetched by Settings' Roles tab), /rooms/{room}/
                               members|bans (kick/ban — see docs/roles-and-permissions.md),
                               PATCH/DELETE /rooms/{room} + POST /rooms/{room}/leave (room
                               settings — same doc),
                               /settings/instance (signup-path toggles plus
                               max_gif_favorites, self-fetched by
                               Settings' Server tab; plus /settings/instance/rooms and
                               /settings/instance/default-room for the default room) and /server-invites (list/create/revoke —
                               see docs/conversations-and-invites.md's "Server invites");
                               /gif-favorites (index/store/destroy) +
                               /gif-favorites/{favorite}/send, /gif-custom-urls
                               (index/store/destroy) — see docs/gif-picker.md's
                               "Favorites"/"Custom lists";
                               write-heavy POST/PATCH routes carry `->middleware('throttle:<name>')`
                               (see the rate-limit bullet in docs/conventions.md) — GETs, focus/blur,
                               voice, notifications and settings/role CRUD are unthrottled;
                               /channels/{channel}/read + /conversations/{conversation}/read
                               (mark-read, see docs/unread-counts.md)
  channels.php                broadcast auth: channel.{id} presence (now also checks
                               Channel::isVisibleTo() — see docs/
                               roles-and-permissions.md's "Channel visibility"),
                               conversation.{id} private, room.{id} private (see docs/
                               capabilities-and-channel-types.md), voice.channel.{id}/
                               voice.conversation.{id} presence (see docs/voice.md)
  console.php
tests/
  Feature/                    one folder per feature area (Auth, Rooms, Channels,
                               Messages, Comments, Voting, Conversations, Reactions,
                               Uploads, Settings, Broadcasting, Invites, Notifications,
                               Voice, Roles, RateLimiting, ReadMarkers, Security,
                               UserStatus) — routes through the real HTTP kernel
  Unit/Models/                pure model logic (reactionSummary, hasMember, sharesRoomWith,
                               Role::effectiveModerationRank, ...)
  Unit/Support/               ChannelFocus cache-logic tests — no HTTP, no RefreshDatabase;
                               PermissionCheckerTest — pure Role/RoleAssignment logic;
                               PermissionEnumStabilityTest — pins every Permission case's
                               string value, since nothing else validates it against
                               role_permissions rows (see docs/roles-and-permissions.md);
                               FeatureRegistryTest — group/wildcard expansion, unknown-key
                               rejection, against a throwaway fake Feature, no HTTP
phpunit.xml                   sqlite :memory:, null broadcaster, sync queue — see docs/testing.md
vitest.config.ts              jsdom env, '@' alias, loads resources/js/test/setup.ts;
                               pool: 'threads' — see trap #25
```
