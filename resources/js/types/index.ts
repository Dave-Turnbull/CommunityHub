// 'custom' replaces the other 4 entirely rather than combining with them —
// custom_status/custom_status_color only ever hold something when status is
// 'custom' (see UserStatusService).
export type UserStatus  = 'online' | 'idle' | 'dnd' | 'offline' | 'custom'

// Open-ended on purpose — runtime types come from the channel-type registry
// (services/channelTypes.tsx), which mirrors App\Support\ChannelTypes on the
// backend. A closed union here would contradict the goal of channel types
// being pluggable without a frontend code change to widen it.
export type ChannelType = string

// auto: prefer P2P, fall back to TURN relay per-pair when direct fails (just
// normal ICE candidate priority given both STUN+TURN servers are supplied).
// direct: STUN only, no TURN servers sent — a pair that can't connect
// directly simply doesn't connect. relay: iceTransportPolicy 'relay', forces
// TURN for every pair. A property of the voice-capable channel/conversation
// itself (applies to every participant in that call equally), not a
// per-user preference — see channels.voice_mode / conversations.voice_mode.
export type VoiceConnectionMode = 'auto' | 'direct' | 'relay'

export interface User {
    id: string
    username: string
    display_name: string
    avatar_url: string | null
    banner_url?: string | null
    bio?: string | null
    status: UserStatus
    custom_status?: string | null
    custom_status_color?: string | null
}

// One entry per (text, color) pair a user has set as their custom status —
// see UserStatusService::recordRecentCustomStatus. Capped at 3, most recent
// first.
export interface RecentCustomStatus {
    text: string
    color: string
}

export interface Room {
    id: string
    name: string
    icon_url: string | null
    owner_id: string
    invite_code: string
    // True when any channel in the room the viewer can see has unread messages
    // — shared `rooms` prop only (HandleInertiaRequests). See docs/unread-counts.md.
    has_unread?: boolean
    channels?: Channel[]
    custom_emojis?: CustomEmoji[]
    // Present on ChannelPageProps.room (Web\ChannelController::show) — backs
    // ChannelPermissionsPanel's role checklist. Not loaded on every Room
    // payload (e.g. the shared sidebar rooms prop).
    roles?: Role[]
}

// Api\RoomController::reapplyCeiling's response shape — see
// services/api.ts's reapplyRoomCeiling.
export interface RoomCeilingState {
    permission_ceiling_unrestricted: boolean
    permissions: PermissionKey[]
    channel_categories: string[]
}

export interface RoomMember {
    id: string
    room_id: string
    user_id: string
    nickname: string | null
    user?: User
    // Web\ChannelController::show only — whether the viewer may DM this
    // member (SendDirectMessages at server tier + the member is in the
    // viewer's messageable set). Absent wherever a member list comes from
    // another endpoint, which is why it's optional rather than required.
    can_dm?: boolean
}

// Mirrors App\Support\Permission on the backend — see PermissionChecker.
// Administrator implies every other permission in whatever scope the role
// applies (room-scoped, or global/instance-wide when role.room_id is null).
export type PermissionKey =
    | 'administrator'
    | 'manage_room'
    | 'manage_roles'
    | 'manage_channels'
    | 'manage_mod_channels'
    | 'manage_members'
    | 'ban_members'
    | 'manage_messages'
    | 'manage_emojis'
    | 'see_all_channels'
    | 'manage_channel_visibility'
    | 'send_direct_messages'
    | 'post_announcements'
    | 'comment'
    | 'vote'
    | 'send_messages'
    | 'react'
    | 'create_room'
    | 'invite_server'
    | 'invite_members'

// Purely a UI grouping/labeling concern — doesn't change what any permission
// actually does, and any role can still be granted a permission from any
// group (see docs/roles-and-permissions.md's "Permission categories").
// Groups PermissionToggleList's checklist into headed sections; a
// permission's group is independent of which built-in role (Owner/
// Moderator/Member) happens to be seeded with it by default.
export type PermissionGroup = 'administration' | 'server' | 'membership' | 'channels' | 'content'

export const PERMISSION_GROUP_LABELS: Record<PermissionGroup, string> = {
    administration: 'Administration',
    server: 'Server',
    membership: 'Membership',
    channels: 'Channels',
    content: 'Content',
}

export const PERMISSION_GROUP_ORDER: PermissionGroup[] = ['administration', 'server', 'membership', 'channels', 'content']

export const PERMISSION_GROUPS: Record<PermissionKey, PermissionGroup> = {
    administrator: 'administration',
    manage_roles: 'administration',
    manage_room: 'administration',
    manage_emojis: 'administration',
    create_room: 'server',
    invite_server: 'server',
    send_direct_messages: 'server',
    invite_members: 'membership',
    manage_members: 'membership',
    ban_members: 'membership',
    manage_channels: 'channels',
    manage_mod_channels: 'channels',
    see_all_channels: 'channels',
    manage_channel_visibility: 'channels',
    manage_messages: 'content',
    send_messages: 'content',
    post_announcements: 'content',
    comment: 'content',
    react: 'content',
    vote: 'content',
}

// Which tier(s) a permission applies at — 'server' permissions are checked
// with room = null (App\Support\Permission's serverTierCases()) and are a
// no-op on a room-scoped role; 'room' permissions are checked against a
// specific room (roomTierCases()). `administrator`/`manage_roles` apply at
// both. Drives PermissionToggleList's section split: a global role's editor
// shows a "Server permissions" section (tier includes 'server') and a "Room
// permissions" section (tier includes 'room') separately, so it's never
// ambiguous which kind of grant a checkbox represents; a room role's editor
// only ever shows the room-tier set.
export const PERMISSION_TIERS: Record<PermissionKey, ('server' | 'room')[]> = {
    administrator: ['server', 'room'],
    manage_roles: ['server', 'room'],
    manage_room: ['room'],
    manage_emojis: ['room'],
    create_room: ['server'],
    invite_server: ['server'],
    send_direct_messages: ['server'],
    invite_members: ['room'],
    manage_members: ['room'],
    ban_members: ['room'],
    manage_channels: ['room'],
    manage_mod_channels: ['room'],
    see_all_channels: ['room'],
    manage_channel_visibility: ['room'],
    manage_messages: ['room'],
    send_messages: ['room'],
    post_announcements: ['room'],
    comment: ['room'],
    react: ['room'],
    vote: ['room'],
}

export const PERMISSION_LABELS: Record<PermissionKey, string> = {
    administrator: 'Administrator',
    manage_room: 'Manage Room',
    manage_roles: 'Manage Roles',
    manage_channels: 'Manage User Channels',
    manage_mod_channels: 'Manage Mod Channels',
    invite_members: 'Invite Members',
    manage_members: 'Manage Members',
    ban_members: 'Ban Members',
    manage_messages: 'Manage Messages',
    manage_emojis: 'Manage Emojis',
    see_all_channels: 'See All Channels',
    manage_channel_visibility: 'Manage Channel Visibility',
    post_announcements: 'Post Announcements',
    comment: 'Comment',
    vote: 'Vote',
    send_messages: 'Send Messages',
    react: 'React',
    // Global-scope-only (checked with room = null, see App\Support\Permission)
    // — granting these to a room-scoped role is a no-op, so RoleCard hides
    // them entirely there and only shows them for global roles (Settings'
    // Roles tab).
    send_direct_messages: 'Send Direct Messages',
    create_room: 'Create Rooms',
    invite_server: 'Invite to Server',
}

// One or two sentences per permission: what it allows, and — when the name
// could plausibly be read more broadly than it actually is — what it does
// NOT cover, pointing at the sibling permission that does. Shown under each
// toggle in PermissionToggleList. Keep these accurate to the backend
// enforcement site (see App\Support\Permission's docblocks) rather than
// aspirational — a description promising something the backend doesn't
// enforce is worse than no description.
export const PERMISSION_DESCRIPTIONS: Record<PermissionKey, string> = {
    administrator: 'Grants every other permission, everywhere this role applies. Reserved for the Owner role and cannot be granted anywhere else.',
    manage_room: "Edit this room's name, icon, and other room-level settings.",
    manage_roles: "Create, edit, delete, and assign roles ranked below this one's own. Cannot be used to edit a role of equal or higher rank.",
    manage_channels: "Create, edit, reorder, and delete standard channels. Doesn't include moderation-category channels like announcements — see Manage Mod Channels.",
    manage_mod_channels: 'Create and manage moderation-category channels (e.g. announcements), plus everything Manage User Channels allows.',
    invite_members: "Invite new people to this room. Doesn't include removing members — see Manage Members.",
    manage_members: "Remove (kick) members from this room. Doesn't include banning — see Ban Members — or inviting — see Invite Members.",
    ban_members: 'Kick a member and block them from rejoining this room.',
    manage_messages: "Not enforced anywhere yet — reserved for a future moderator ability to manage other members' messages.",
    manage_emojis: 'Not enforced anywhere yet — reserved for a future custom emoji management feature.',
    see_all_channels: 'See every channel in this room, including ones normally hidden by a visibility restriction.',
    manage_channel_visibility: "Restrict which roles can see a specific channel. Doesn't grant any other channel management ability on its own.",
    post_announcements: "Post into announcement-type channels. Doesn't grant the ability to create or manage those channels — see Manage Mod Channels.",
    comment: "Reply in threaded comments below a message. Doesn't cover posting an ordinary channel message — see Send Messages.",
    vote: 'Cast or remove an upvote/downvote on a post.',
    send_messages: "Send ordinary messages in a text channel. Doesn't cover replying in threaded comments (see Comment) or posting in announcement channels (see Post Announcements).",
    react: 'Add or remove an emoji reaction on a message.',
    send_direct_messages: 'Start and send direct messages to other users. An instance-wide permission — granting it to a room role has no effect.',
    create_room: 'Create new rooms. An instance-wide permission — granting it to a room role has no effect.',
    invite_server: 'Create server invites — links that let someone register an account, optionally limited to one email address. An instance-wide permission — granting it to a room role has no effect.',
}

export interface RolePermission {
    id: string
    permission: PermissionKey
}

// A role's explicit per-category channel-creation grant — see
// RoleChannelCategory/ChannelPolicy::create(). `category` mirrors
// ChannelType::category() (e.g. 'standard'/'mod'), a free string same as
// PermissionKey's underlying values.
export interface RoleChannelCategory {
    id: string
    category: string
}

export interface Role {
    id: string
    room_id: string | null
    name: string
    position: number
    is_default: boolean
    is_system: boolean
    role_permissions?: RolePermission[]
    channel_categories?: RoleChannelCategory[]
    users?: User[]
    // Gate::allows('manage', $role) for the current viewer — hierarchy-aware
    // (Role::outranks), not just "has manage_roles somewhere" — see
    // RolePolicy::manage. Only present on RoomRolesPanel/GlobalRolesSettings'
    // self-fetched roles, not every Role payload.
    can_manage?: boolean
    // Every permission/channel-creation-category the *viewer* may currently
    // add to this role — see PermissionCeiling::grantablePermissions().
    // Used to gray out a toggle the viewer couldn't save anyway instead of
    // letting them flip it and hit a 422. Removing an already-granted
    // permission is always allowed regardless of this list.
    grantable_permissions?: PermissionKey[]
    grantable_channel_categories?: string[]
    // Room-permission-ceiling fields — only ever present on a global role
    // (room_id: null). See docs/roles-and-permissions.md's "Room permission
    // ceilings". can_manage_ceiling is Gate::allows('manageCeiling', ...),
    // hierarchy-aware like can_manage but a distinct ability.
    can_manage_ceiling?: boolean
    has_room_permission_ceiling?: boolean
    room_permission_ceiling?: PermissionKey[]
    room_channel_category_ceiling?: string[]
    // The *viewer's own* ceiling capacity (not this role's) — see
    // PermissionCeiling::actorCeilingCapacity(). Same value on every global
    // role in a fetched list; used to gray out a ceiling checkbox the
    // viewer couldn't save.
    grantable_ceiling_permissions?: PermissionKey[] | 'unrestricted'
}

// The curated, fixed set of permissions a channel may override per-role —
// mirrors App\Support\Permission::channelOverridableCases() exactly. Not
// every one of these applies to every channel *type* — see
// services/channelTypes.tsx's `overridablePermissionsFor()`, which narrows
// this down further based on what the channel's type actually supports
// (e.g. 'vote' only for a forum, 'comment' only where comments are a real
// feature of that type's Content component).
export const CHANNEL_OVERRIDABLE_PERMISSIONS: PermissionKey[] = [
    'send_messages', 'post_announcements', 'comment', 'react', 'vote', 'manage_channel_visibility',
]

// A channel-scoped override of one role's room-tier permission — row
// presence is the override itself, there's no third "inherit" value stored;
// absence of a row for a (channel, role, permission) triple means inherit.
// See PermissionChecker::canInChannel().
export interface ChannelPermissionOverride {
    id: string
    role_id: string
    permission: PermissionKey
    allowed: boolean
}

export interface Channel {
    id: string
    room_id: string
    name: string
    type: ChannelType
    topic: string | null
    position: number
    voice_mode: VoiceConnectionMode
    settings: Record<string, unknown> | null
    // Top-level messages from others since the viewer last read this channel,
    // as of the page load — see docs/unread-counts.md. Only on the
    // `room.channels` list (Web\ChannelController::show), not every Channel payload.
    unread_count?: number
    // Roles that may see this channel — empty/absent means visible to every
    // room member (opt-in restriction, see Permission.SeeAllChannels/
    // ManageChannelVisibility). Only present when the backend eager-loads it
    // (Web\ChannelController::show), not on every Channel payload.
    visibility_roles?: Role[]
    // Curated per-role permission overrides — see CHANNEL_OVERRIDABLE_PERMISSIONS
    // above. Only present when the backend eager-loads it, same as visibility_roles.
    permission_overrides?: ChannelPermissionOverride[]
    // Whether the viewer may send into this channel — true for every type
    // except 'announcement' (see ChannelPolicy::post/Permission::
    // PostAnnouncements). Only computed on Web\ChannelController::show's
    // active channel, not on every Channel payload (e.g. the sidebar list) —
    // drives whether TextChannelTypeContent renders MessageInput at all.
    can_post?: boolean
    // Whether this channel grants `text.send_images` — gates the composer's
    // file-attach button and GIF picker. Only computed on
    // Web\ChannelController::show's active channel, same caveat as can_post.
    can_send_images?: boolean
    // Whether the viewer may delete another member's message here —
    // Permission.ManageMessages at room tier (ChannelPolicy's post()
    // sibling check lives in Web\ChannelController::show directly, there's
    // no dedicated ChannelPolicy method since it isn't channel-specific).
    // Per-message eligibility also needs Role.effectiveModerationRank
    // against the specific author, checked server-side when a delete is
    // actually attempted — this only gates whether MessageRow offers the
    // affordance on others' messages at all. Only computed on
    // Web\ChannelController::show's active channel, same caveat as can_post.
    can_manage_messages?: boolean
}

export interface Attachment {
    id: string
    url: string
    filename: string
    mime_type: string
    size_bytes: number
    width: number | null
    height: number | null
}

// ── GIF picker — see docs/gif-picker.md ─────────────────────────────────

export interface GifProviderInfo {
    key: string
    display_name: string
    available: boolean
}

export interface GifItem {
    id: string
    title: string
    preview_url: string | null
    full_url: string | null
    width: number | null
    height: number | null
}

export interface GifResultPage {
    items: GifItem[]
    next_cursor: string | null
}

// A server-stored, permanent favorite — see docs/gif-picker.md's "Favorites".
export interface GifFavorite {
    id: string
    url: string
    mime_type: string
    width: number | null
    height: number | null
    source_url: string
    source_provider: string | null
    title: string | null
}

// One URL in a user's custom GIF list — nothing is fetched/stored
// server-side for these, the browser renders `url` directly.
export interface GifCustomUrl {
    id: string
    url: string
    position: number
}

export interface ReactionSummary {
    emoji: string
    count: number
    reacted: boolean
}

export interface VoteSummary {
    score: number
    mine: 1 | -1 | null
}

export interface Message {
    id: string
    channel_id: string | null
    conversation_id: string | null
    parent_message_id?: string | null
    root_message_id?: string | null
    depth?: number
    is_tombstoned?: boolean
    author_id: string
    content: string | null
    title?: string | null
    comment_count?: number
    type: string
    is_edited: boolean
    is_pinned: boolean
    reply_to_id: string | null
    created_at: string
    author?: User
    attachments?: Attachment[]
    reactions?: ReactionSummary[]
    votes?: VoteSummary
    reply_to?: Message
}

export interface RoomBan {
    id: string
    user: Pick<User, 'id' | 'username' | 'display_name' | 'avatar_url'>
    banned_by: Pick<User, 'id' | 'username' | 'display_name'> | null
    banned_at: string
}

export interface RoomInvite {
    id: string
    room_id: string
    email: string
    invited_by: User
    expires_at: string
    created_at: string
}

export interface ServerInvite {
    id: string
    email: string | null
    invited_by: Pick<User, 'id' | 'username' | 'display_name' | 'avatar_url'>
    expires_at: string
    created_at: string
}

export interface CustomEmoji {
    id: string
    room_id: string
    name: string
    image_url: string
}

export interface ConversationParticipant {
    id: string
    user_id: string
    user?: User
}

export interface Conversation {
    id: string
    type: 'dm' | 'group'
    name: string | null
    icon_url: string | null
    unread_count: number
    voice_mode: VoiceConnectionMode
    participants?: ConversationParticipant[]
    last_message?: Message
    // See Channel.can_send_images — same gate, only computed on
    // Web\ConversationController::show's active conversation.
    can_send_images?: boolean
}

/**
 * One page of history, always oldest-first, with a flag + cursor per
 * direction — `has_newer` is false only for a page that reaches the live tail.
 * See docs/messages-and-pagination.md and TextMessageService::list().
 */
export interface PaginatedMessages {
    data: Message[]
    has_older: boolean
    older_cursor: string | null
    has_newer: boolean
    newer_cursor: string | null
}

// ── Voice ─────────────────────────────────────────────────────────────────

export interface IceServer {
    urls: string | string[]
    username?: string
    credential?: string
}

// Keyed by (user, client_id) — see services/clientId.ts — not just user,
// since mic/speaker choice is per browser install.
export interface VoiceDevicePreference {
    client_id: string
    input_device_id: string | null
    output_device_id: string | null
    // 0-100; 0 means voice activation is off and the mic always transmits.
    send_threshold: number
    // 0/10/20/30 — hysteresis gap subtracted from send_threshold to get the
    // "close" threshold; 0 means no gap (single-threshold behavior).
    close_threshold_gap: number
    // 500-5000 (step 500) or null ("Off") — forces the gate closed if the
    // level hasn't hit the open threshold again within this many ms, even if
    // still above the close threshold (handles continuous background noise
    // sitting in the hysteresis band). null is a real, meaningful stored
    // value here, not "unset" — see services/voiceActivation.ts's
    // createHangTimeGate and docs/voice.md.
    close_threshold_timeout_ms: number | null
    // getUserMedia audio-processing constraints — applied at the next
    // getUserMedia call (join or mic test), not live-reactive like
    // send_threshold, since they're fixed at stream-acquisition time.
    echo_cancellation: boolean
    noise_suppression: boolean
    auto_gain_control: boolean
}

export interface VoiceParticipant {
    userId: string
    displayName: string
    avatarUrl: string | null
    muted: boolean
}

interface NotificationBase {
    id: string
    user_id: string
    read_at: string | null
    created_at: string
}

export interface DirectMessageNotificationData {
    conversation_id: string
    // null when this notification is "you were added to a group" rather than
    // an actual message — see ConversationController::addParticipants.
    message_id: string | null
    sender_id: string
    sender_name: string
    preview: string
}

export interface RoomMessageNotificationData {
    room_id: string
    room_name: string
    channel_id: string
    channel_name: string
    message_id: string
    sender_id: string
    sender_name: string
    preview: string
}

export interface MentionNotificationData {
    room_id: string
    room_name: string
    channel_id: string
    channel_name: string
    message_id: string
    sender_id: string
    sender_name: string
    preview: string
}

export interface RoomInviteNotificationData {
    room_id: string
    room_name: string
    invited_by: string
    invite_token: string
}

export interface CommentReplyNotificationData {
    message_id: string
    parent_message_id: string
    root_message_id: string
    replier_id: string
    replier_name: string
    preview: string
}

// Discriminated on `type` — narrow with `if (n.type === '...')` before reading `data`.
export type AppNotification =
    | (NotificationBase & { type: 'direct_message'; data: DirectMessageNotificationData })
    | (NotificationBase & { type: 'room_message'; data: RoomMessageNotificationData })
    | (NotificationBase & { type: 'room_invite'; data: RoomInviteNotificationData })
    | (NotificationBase & { type: 'comment_reply'; data: CommentReplyNotificationData })
    | (NotificationBase & { type: 'mention'; data: MentionNotificationData })

// User-level notification preference categories. Room defaults and per-channel
// overrides layer on top of these — see docs/notifications.md's "Preference layers".
export type NotificationCategory = 'room_invite' | 'room_message' | 'direct_message' | 'comment_reply' | 'mention'

// Shared between Settings' NotificationPreferences panel and the Messages
// page's NotificationFeed filter chips, so a label never drifts between the
// two surfaces. "direct_message" reads as "Messages" — see NotificationFeed
// and NotificationPreference::IN_APP_LOCKED for why it can't be disabled.
export const NOTIFICATION_CATEGORY_LABELS: Record<NotificationCategory, string> = {
    room_invite: 'Room Invites',
    room_message: 'Room Messages',
    direct_message: 'Messages',
    comment_reply: 'Comment Replies',
    mention: 'Mentions',
}

// Mirrors NotificationPreference::IN_APP_LOCKED on the backend, which is the
// actual source of truth (rejects the write); this only drives the UI so the
// toggle looks locked instead of just failing silently on click.
export const NOTIFICATION_IN_APP_LOCKED: NotificationCategory[] = ['direct_message']

// Mirrors NotificationPreference::EMAIL_SUPPORTED on the backend, which is
// the actual source of truth (clamps the read, rejects the write) — email
// delivery only exists for occasional events. Every other category's
// `email` is a stored intent with no mailer behind it.
export const NOTIFICATION_EMAIL_SUPPORTED: NotificationCategory[] = ['room_invite']

export interface NotificationPreference {
    category: NotificationCategory
    email: boolean
    in_app: boolean
    push: boolean
}

// The room-relevant/channel-overridable category set — a strict subset of
// NotificationCategory. See RoomNotificationDefault::CATEGORIES/
// ChannelNotificationPreference::CATEGORIES on the backend.
export type ChannelScopedNotificationCategory = 'room_message' | 'mention'

export const CHANNEL_SCOPED_NOTIFICATION_CATEGORIES: ChannelScopedNotificationCategory[] = ['room_message', 'mention']

// A room's default for one category — null per delivery means "Default"
// (no row; falls through to NotificationPreference::DEFAULTS, or a member's
// own global override, which outranks this layer). See
// docs/notifications.md's "Preference layers". No `email` field — neither
// channel-scoped category is in NOTIFICATION_EMAIL_SUPPORTED.
export interface RoomNotificationDefault {
    category: ChannelScopedNotificationCategory
    in_app: boolean | null
    push: boolean | null
}

// A user's own per-channel override for one category — null per delivery
// means "inherit from the layer below" (their own global row, then the
// room default, then DEFAULTS). in_app/push are independently nullable
// here — a real per-delivery tri-state. No `email` field, same reason as
// RoomNotificationDefault above.
export interface ChannelNotificationPreference {
    category: ChannelScopedNotificationCategory
    in_app: boolean | null
    push: boolean | null
}

// ── Inertia shared props ─────────────────────────────────────────────────
// Which signup paths are currently open — see App\Models\InstanceSetting,
// HandleInertiaRequests::share(). Gates whether Login.tsx shows a "Register"
// link and whether Register.tsx offers the plain (non-invite) form.
export interface RegistrationPaths {
    manual: boolean
    emailInvite: boolean
    oauth: boolean
}

export interface SharedProps {
    appName: string
    maxUploadSizeBytes: number
    auth: { user: User }
    rooms: Room[]
    conversations: Conversation[]
    recentCustomStatuses: RecentCustomStatus[]
    registrationPaths: RegistrationPaths
    // Whether to show a "Log in with Authentik" button — see
    // AuthentikController, docs/auth-and-sso.md.
    authentikEnabled: boolean
    // Whether web push is configured server-side (VAPID keys set) — gates
    // NotificationPreferences' device section. vapidPublicKey is null
    // whenever pushEnabled is false. See docs/notifications.md's "Push
    // delivery".
    pushEnabled: boolean
    vapidPublicKey: string | null
    flash: { success?: string; error?: string }
}

export interface ChannelPageProps extends SharedProps {
    room: Room
    channel: Channel
    // The channel type's resolved atomic capability keys ('text.read', never a
    // group key like 'text.all'). A page prop rather than a Channel attribute so
    // that replacing the channel from an API response can't drop it.
    capabilities: string[]
    members: RoomMember[]
    custom_emojis: CustomEmoji[]
    // null for a voice channel — see ChannelController::show, MessageController's
    // matching guard against posting/listing text into a voice channel.
    messages: PaginatedMessages | null
    // Set from a "go to message" direct link's ?message= (Web\MessageController
    // redirects here after checking visibility) — when present, `messages` is
    // already a window centered on it (TextMessageService::list's `around`
    // cursor), and TextChannelContent scrolls to and briefly highlights it on
    // mount. Null on a normal page load. See docs/messages-and-pagination.md.
    highlight_message_id: string | null
    // ChannelPolicy::creatableTypeKeys($user, $room) — every registered
    // channel type key the viewer may create here. Drives ChannelSidebar's
    // "+ Add Channel" button (shown iff non-empty) and CreateChannelPanel's
    // per-category filtering — see Permission.ManageModChannels.
    creatable_channel_types: string[]
    // Gate::allows('create', [Role::class, $room]) — drives ChannelSidebar's "Roles" button.
    can_manage_roles: boolean
    // Gate::allows('manage', $channel) — ChannelPolicy::manage, the same ability
    // behind rename/delete/reorder. Not derivable from creatable_channel_types
    // (a per-category create grant lacks it). Gates ChannelSidebar's row menu.
    can_manage_channels: boolean
    // Gate::allows('manageVisibility', $channel) — separate from
    // creatable_channel_types, see Permission.ManageChannelVisibility.
    can_manage_channel_visibility: boolean
    // Whether the viewer holds ManageMembers/BanMembers at all in this room
    // — not per-target eligibility (see RoomMemberPolicy::kick/ban, checked
    // server-side when a kick/ban is actually attempted).
    can_manage_members: boolean
    can_ban_members: boolean
    // Gate::allows against CustomEmojiPolicy::create — ManageEmojis at room
    // tier. Gates RoomSettingsPanel's Emojis tab.
    can_manage_emojis: boolean
    // Gate::allows('update'/'delete', $room) — RoomPolicy: ManageRoom, and owner-only.
    // Each gates a section of RoomSettingsPanel.
    can_manage_room: boolean
    can_delete_room: boolean
    // Gate::allows('manageNotificationDefaults', $room) — RoomPolicy, same
    // ManageRoom gate as can_manage_room today, kept separate for the
    // reason documented on RoomPolicy::manageNotificationDefaults. Gates
    // RoomSettingsPanel's "Notifications" tab.
    can_manage_notification_defaults: boolean
    // Gate::allows('reapplyCeiling', $room) — RoomPolicy::reapplyCeiling: the
    // room's current Owner, or a global ManageRoles holder. Gates
    // RoomSettingsPanel's "Reapply server ceiling" row.
    can_reapply_ceiling: boolean
}

export interface DMPageProps extends SharedProps {
    conversation: Conversation
    // See ChannelPageProps.capabilities.
    capabilities: string[]
    messages: PaginatedMessages
    // See ChannelPageProps.highlight_message_id — same "go to message" mechanic.
    highlight_message_id: string | null
}

// Which panel Channels/Show's <main> is currently showing — 'channel' is the
// normal channel content; the others are ChannelSidebar-triggered panels
// that render in place of it (see docs/capabilities-and-channel-types.md).
// Not persisted across navigation: Inertia's default preserveState:false
// remounts Channels/Show on every channel switch, resetting this for free.
export type MainView =
    | { type: 'channel' }
    | { type: 'create-channel' }
    | { type: 'invite' }
    | { type: 'room-settings' }
