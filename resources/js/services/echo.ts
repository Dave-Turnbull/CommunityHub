import Echo from 'laravel-echo'
import Pusher from 'pusher-js'
import { useChannels, useInvalidations, useMessages, useNotifications, usePresence, useTyping, useUnread } from '@/stores'
import * as cache from '@/services/messageCache'
import { handleRoomDeleted, isOpenScope, scheduleProfileSync, scheduleRoomSync, scheduleUserStateSync, type UserStateChangedEvent } from '@/services/roomSync'
import type { AppNotification, Channel, Message, ReactionSummary, UserStatus } from '@/types'

declare global {
    interface Window { Pusher: typeof Pusher; Echo: Echo<'reverb'> }
}

window.Pusher = Pusher

let echo: Echo<'reverb'> | null = null

function getEcho(): Echo<'reverb'> {
    if (!echo) {
        echo = new Echo({
            broadcaster: 'reverb',
            key:      import.meta.env.VITE_REVERB_APP_KEY,
            wsHost:   import.meta.env.VITE_REVERB_HOST,
            wsPort:   Number(import.meta.env.VITE_REVERB_PORT ?? 8080),
            wssPort:  Number(import.meta.env.VITE_REVERB_PORT ?? 8080),
            forceTLS: import.meta.env.VITE_REVERB_SCHEME === 'https',
            enabledTransports: ['ws', 'wss'],
        })
        window.Echo = echo
    }
    return echo
}

/** Subscribe to a channel or conversation. Returns a cleanup function. */
export function subscribe(
    scopeId: string,
    scopeType: 'channel' | 'conversation'
): () => void {
    const e = getEcho()
    const store = useMessages.getState()
    const name = `${scopeType}.${scopeId}`

    const chan = scopeType === 'channel' ? e.join(name) : e.private(name)

    // A comment rides the physical channel.{id}/conversation.{id} presence
    // channel of its root (no per-message channel — unbounded, see
    // docs/comments-and-voting.md) but logically belongs to a different
    // store scope: the parent message's id, not this channel/conversation's.
    // Every event here carries scope_type/scope_id so live comment/vote
    // updates route into the right windowed slice instead of the channel's.
    const targetScope = (ev: { scope_type?: string; scope_id?: string }) =>
        ev.scope_type === 'message' && ev.scope_id ? ev.scope_id : scopeId

    // Every live change is applied to the visible window AND to the cached run
    // behind it — a message edited or deleted while it sits outside the window
    // would otherwise page back in with its old content (see
    // services/messageCache.ts). The cache decides for itself what it can
    // safely take; the store's own window rules are independent of it.
    chan.listen('.MessageSent', (ev: { message: Message; scope_type?: string; scope_id?: string }) => {
        const scope = targetScope(ev)
        store.add(scope, ev.message)
        cache.appendLive(scope, ev.message)
        if (scope === scopeId) useTyping.getState().clear(scope, ev.message.author_id)
    })
    chan.listen('.MessageUpdated', (ev: { message: Message; scope_type?: string; scope_id?: string }) => {
        const scope = targetScope(ev)
        store.update(scope, ev.message)
        cache.patchMessage(scope, ev.message)
    })
    chan.listen('.MessageDeleted', (ev: { message_id: string; scope_type?: string; scope_id?: string }) => {
        const scope = targetScope(ev)
        store.remove(scope, ev.message_id)
        cache.dropMessage(scope, ev.message_id)
    })
    chan.listen('.ReactionChanged', (ev: { message_id: string; reactions: ReactionSummary[] }) => {
        store.setReactions(scopeId, ev.message_id, ev.reactions)
        cache.patchReactions(scopeId, ev.message_id, ev.reactions)
    })
    chan.listen('.MessageVoted', (ev: { message_id: string; score: number; scope_type?: string; scope_id?: string }) => {
        store.setVoteScore(targetScope(ev), ev.message_id, ev.score)
    })

    // Whispered by sendTyping() on this same channel. Only the sender's id
    // travels — a whisper is client-authored, so it is never trusted for
    // anything display-related; TypingIndicator resolves the name locally.
    chan.listenForWhisper('typing', (ev: { user_id?: unknown }) => {
        if (typeof ev?.user_id === 'string') useTyping.getState().touch(scopeId, ev.user_id)
    })

    return () => e.leave(name)
}

/**
 * Tell everyone else on this channel/conversation that `userId` is typing.
 * A client event on the channel subscribe() already holds — never a second
 * subscription, and never reaches PHP. Callers throttle.
 */
export function sendTyping(scopeType: 'channel' | 'conversation', scopeId: string, userId: string): void {
    const e = getEcho()
    const name = `${scopeType}.${scopeId}`
    const chan = scopeType === 'channel' ? e.join(name) : e.private(name)
    chan.whisper('typing', { user_id: userId })
}

type PresencePayload = {
    user_id: string
    status: UserStatus
    custom_status?: string | null
    custom_status_color?: string | null
}

/** Subscribe to the global presence channel. Returns a cleanup function. */
export function subscribePresence(): () => void {
    const e = getEcho()
    const { setPresence, setRosterLoaded, resetRoster } = usePresence.getState()

    // Start from a clean slate — a resubscribe (e.g. reconnect after a drop)
    // must go through the "fallback to seeded props until .here() answers
    // again" phase, not keep showing a now-stale roster as if it were live.
    resetRoster()

    const apply = (u: PresencePayload) =>
        setPresence(u.user_id, {
            status: u.status,
            customStatus: u.custom_status ?? null,
            customStatusColor: u.custom_status_color ?? null,
        })

    e.join('presence.global')
        .here((users: PresencePayload[]) => {
            users.forEach(apply)
            // Only now is `statuses` a trustworthy roster — see
            // resolvePresence() in stores/index.ts for what this flips on.
            setRosterLoaded(true)
        })
        // Use the joining member's actual configured status (idle/dnd/invisible),
        // not a hardcoded 'online' — a member showing up here is merely "has a tab
        // open," which isn't the same thing as their chosen status.
        .joining((u: PresencePayload) => apply(u))
        .leaving((u: { user_id: string }) =>
            setPresence(u.user_id, { status: 'offline', customStatus: null, customStatusColor: null }))
        // A user changing their own status (the popover, or the forced
        // online/offline on login/logout) — .here()/.joining() only fire once,
        // at connection time, so without this an already-open tab (including
        // the user's own) never sees the change until it reconnects.
        // UserStatusService::setStatus() always broadcasts the full snapshot,
        // so this always applies a self-consistent PresenceEntry.
        //
        // Deliberately gated on already having a roster entry: a broadcast
        // for a user this tab has never seen `.here()`/`.joining()` for is
        // not currently connected from this tab's point of view (e.g. a stale
        // event, or a race on disconnect) — applying it anyway would plant a
        // live 'online' entry for someone who isn't actually in the roster,
        // defeating the whole point of deriving online-ness from presence.
        // Keeps the store itself simple (setPresence stays a plain
        // overwrite) by pushing this one judgment call into the one place
        // that already decides what counts as "in the roster."
        .listen('.UserStatusChanged', (payload: PresencePayload) => {
            if (usePresence.getState().statuses[payload.user_id]) apply(payload)
        })
        // A user changed their display_name/avatar_url (settings save, or a
        // user-purpose avatar upload) — neither has a client store of its
        // own, so this delegates to roomSync.ts the same way subscribeRooms/
        // subscribeNotifications delegate RoomMemberJoined/UserStateChanged:
        // a debounced partial reload of the props that render a name/avatar
        // (`members`, `conversations`). Deliberately does not try to
        // live-patch already-rendered message rows' author snapshots — those
        // are point-in-time, out of scope by design.
        .listen('.UserProfileUpdated', () => scheduleProfileSync())

    return () => {
        e.leave('presence.global')
        resetRoster()
    }
}

/**
 * Join a voice call's presence channel — roster (`.here/.joining/.leaving`)
 * AND signaling transport (SDP offer/answer + ICE candidates as Reverb
 * client events, i.e. `.whisper()`/`.listenForWhisper()`) for
 * services/webrtc.ts. A dedicated `voice.*` channel, not a reuse of
 * subscribe()'s channel.{id}/conversation.{id} — those are the text-message
 * presence/private channels, and coupling voice signaling onto them would
 * tie two unrelated concerns to one socket subscription. Whisper payloads
 * never reach PHP, so there's no queue-latency concern for real-time SDP/ICE
 * exchange (a deliberate deviation from this app's usual ShouldBroadcast +
 * queued-worker broadcasting convention).
 */
export function joinVoiceChannel(scopeType: 'channel' | 'conversation', scopeId: string) {
    const e = getEcho()
    const name = `voice.${scopeType}.${scopeId}`

    return { channel: e.join(name), leave: () => e.leave(name) }
}

/**
 * Announce that this tab just joined a voice call, over the current user's
 * own private channel (already subscribed everywhere via
 * subscribeNotifications() — no dedicated channel needed). Every other open
 * tab for the same user hears this and can decide to leave whatever call it
 * was in — see services/voiceCallGuard.ts, which is what actually acts on
 * it. Fire-and-forget, like every other whisper in this app; never reaches
 * PHP (see CLAUDE.md's Voice conventions on why voice signaling avoids the
 * backend for latency).
 */
export function announceVoiceJoin(userId: string, scopeType: 'channel' | 'conversation', scopeId: string): void {
    getEcho().private(`App.Models.User.${userId}`).whisper('voice-join', { scopeType, scopeId })
}

/**
 * Listen for another of this user's own tabs announcing a voice-call join.
 * Returns a cleanup function that removes only this listener — NOT
 * `e.leave(name)` — this channel is shared with subscribeNotifications()'s
 * own, independent, whole-session subscription to the same
 * `App.Models.User.{id}` channel; leaving it here would tear that down too
 * (the same class of bug as trap #32: two independent subscribers to one
 * channel need independent teardown, not a shared "last one out" leave).
 * See services/voiceCallGuard.ts for how this is used.
 */
export function subscribeVoiceCallGuard(
    userId: string,
    onOtherTabJoined: (scopeType: 'channel' | 'conversation', scopeId: string) => void
): () => void {
    const name = `App.Models.User.${userId}`
    const listener = (ev: { scopeType: 'channel' | 'conversation'; scopeId: string }) =>
        onOtherTabJoined(ev.scopeType, ev.scopeId)

    const channel = getEcho().private(name)
    channel.listenForWhisper('voice-join', listener)

    return () => channel.stopListeningForWhisper('voice-join', listener)
}

/**
 * Shared by subscribeRooms()'s room.{id} listener (the unrestricted-channel
 * path) and subscribeNotifications()'s per-user listener (the
 * visibility-restricted path, see ChannelActivity's broadcastOn()) — the
 * same event, the same bump logic, reached by two different channels.
 *
 * The open channel is only skipped when its message window is still
 * attached to the live tail (`!hasNewer` — see stores/index.ts's
 * MessageWindow): useMarkRead is about to mark it read, and `add()` already
 * applied the live message to the window, so a bump would double-count. A
 * detached window (the reader has paged away from the tail) never receives
 * the live message via `add()` — it's suppressed there too, see
 * useMessages.add — so the unread signal has to come from here instead, or
 * it is lost entirely.
 */
function bumpChannelActivity(ev: { room_id: string; channel_id: string }): void {
    if (isOpenScope('channel', ev.channel_id) && !useMessages.getState().windows[ev.channel_id]?.hasNewer) {
        return
    }
    useUnread.getState().bump('channel', ev.channel_id, ev.room_id)
}

/**
 * Subscribe to every room the user is in — ChannelCreated/ChannelUpdated/
 * ChannelDeleted/ChannelsReordered keep useChannels live for every room's
 * sidebar without a page reload; RoomMemberJoined/Left/RoomUpdated/
 * RoomDeleted have no client store of their own (the data is Inertia
 * props), so they instead schedule a debounced partial reload via
 * services/roomSync.ts. Private, not presence — nothing here needs a
 * member roster. One subscription per room id; returns a single cleanup
 * that leaves all of them.
 */
export function subscribeRooms(roomIds: string[], currentUserId: string | null): () => void {
    const e = getEcho()
    const store = useChannels.getState()
    const names = roomIds.map((roomId) => `room.${roomId}`)

    for (const roomId of roomIds) {
        const name = `room.${roomId}`

        e.private(name)
            .listen('.ChannelCreated', (ev: { channel: Channel }) => store.addChannel(roomId, ev.channel))
            .listen('.ChannelUpdated', (ev: { channel: Channel }) => store.updateChannel(roomId, ev.channel))
            .listen('.ChannelDeleted', (ev: { channel_id: string }) => store.removeChannel(roomId, ev.channel_id))
            .listen('.ChannelsReordered', (ev: { room_id: string; order: { id: string; position: number }[] }) =>
                store.reorderChannels(ev.room_id, ev.order))
            .listen('.RoomMemberJoined', () => scheduleRoomSync(roomId))
            // When the departing member is the current user (kicked/banned), a
            // partial reload of the open room's page would 403 — the viewer is
            // no longer a member, so Web\ChannelController::show aborts. Route
            // through handleRoomDeleted instead, same as an actual RoomDeleted.
            .listen('.RoomMemberLeft', (ev: { room_id: string; user_id: string }) =>
                ev.user_id === currentUserId ? handleRoomDeleted(roomId) : scheduleRoomSync(roomId))
            .listen('.RoomUpdated', () => scheduleRoomSync(roomId))
            .listen('.RoomDeleted', () => handleRoomDeleted(roomId))
            // Bumps the sidebar badge for a channel the viewer isn't
            // currently reading — see docs/unread-counts.md's "Live
            // activity pings".
            .listen('.ChannelActivity', (ev: { room_id: string; channel_id: string }) =>
                bumpChannelActivity(ev))
            // Bumps a per-room version counter so an open InvitePanel for
            // this room knows to refetch its invite list — see
            // stores/index.ts's useInvalidations. Payload is scalar only
            // (room_id), never invite data (room.{id} is all-members).
            .listen('.RoomInvitesChanged', (ev: { room_id: string }) =>
                useInvalidations.getState().bumpRoomInvites(ev.room_id))
    }

    return () => { for (const name of names) e.leave(name) }
}

/**
 * Subscribe to the instance-wide admin resync channel (admin.instance) —
 * one `.AdminStateChanged` listener telling every other open admin screen
 * (Settings' Roles/Server tabs) which area changed server-side, so it can
 * refetch instead of drifting out of sync with a concurrently-open tab. See
 * routes/channels.php's admin.instance gate (global ManageRoles, the same
 * audience InstanceSettingPolicy/the Roles tab already require) — a non-admin
 * never mounts a consumer of this, so there's no failed-auth noise in normal
 * use. Returns a cleanup function that leaves the channel.
 */
export function subscribeAdminState(onChange: (area: string) => void): () => void {
    const e = getEcho()
    const name = 'admin.instance'

    const listener = (ev: { area: string }) => onChange(ev.area)
    e.private(name).listen('.AdminStateChanged', listener)

    return () => e.leave(name)
}

/**
 * Subscribe to the current user's private channel — notifications,
 * `.UserStateChanged` (role/visibility/conversation/read-state changes with
 * no client store of their own — delegated to roomSync.ts the same way
 * subscribeRooms() delegates RoomMemberJoined/etc.), and a foundation for
 * any future user-targeted push. Returns a cleanup function.
 */
export function subscribeNotifications(userId: string): () => void {
    const e = getEcho()
    const store = useNotifications.getState()
    const name = `App.Models.User.${userId}`

    e.private(name)
        .listen('.NotificationCreated', (ev: { notification: AppNotification }) => store.add(ev.notification))
        .listen('.UserStateChanged', (ev: UserStateChangedEvent) => scheduleUserStateSync(ev))
        // Same shape as subscribeRooms()'s `.ChannelActivity` — bumps the DM
        // sidebar badge unless this conversation is the one currently open.
        .listen('.ConversationActivity', (ev: { conversation_id: string }) => {
            if (isOpenScope('conversation', ev.conversation_id)) return
            useUnread.getState().bump('conversation', ev.conversation_id)
        })
        // A visibility-restricted channel's ChannelActivity is broadcast
        // per-member on this private channel instead of room.{id} (see
        // ChannelActivity::broadcastOn) — same bump logic as
        // subscribeRooms()'s listener, reused via bumpChannelActivity.
        .listen('.ChannelActivity', (ev: { room_id: string; channel_id: string }) =>
            bumpChannelActivity(ev))

    return () => e.leave(name)
}
