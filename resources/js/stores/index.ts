import { create } from 'zustand'
import type {
    AppNotification,
    Channel,
    Message,
    PaginatedMessages,
    ReactionSummary,
    UserStatus,
    VoiceParticipant,
} from '@/types'
import type { ConnectionQuality } from '@/services/connectionQuality'
import { DEFAULT_PRESET } from '@/services/theme'

// ── Channels ─────────────────────────────────────────────────────────────
// Keyed by roomId, mirroring useMessages' scopeId-keyed shape. Seeded from
// the Inertia page's `room.channels` prop on every page load (always fresh
// at that moment), then kept live by ChannelCreated/ChannelUpdated/
// ChannelDeleted/ChannelsReordered broadcasts on the room.{roomId} private
// channel — see services/echo.ts's subscribeRooms(). The creating/editing/
// deleting/reordering user's own tab updates this store directly from the
// HTTP response (the broadcast uses ->toOthers(), same convention as
// useMessages). Every add/update/reorder keeps the list sorted by
// `position` — ChannelSidebar relies on store order, it does not re-sort.

interface ChannelStore {
    channels: Record<string, Channel[]>

    setChannels: (roomId: string, channels: Channel[]) => void
    addChannel: (roomId: string, channel: Channel) => void
    updateChannel: (roomId: string, channel: Channel) => void
    removeChannel: (roomId: string, channelId: string) => void
    reorderChannels: (roomId: string, order: { id: string; position: number }[]) => void
}

const byPosition = (channels: Channel[]) => [...channels].sort((a, b) => a.position - b.position)

export const useChannels = create<ChannelStore>((set) => ({
    channels: {},

    setChannels: (roomId, channels) =>
        set((s) => ({ channels: { ...s.channels, [roomId]: byPosition(channels) } })),

    addChannel: (roomId, channel) =>
        set((s) => {
            const existing = s.channels[roomId] ?? []
            if (existing.some((c) => c.id === channel.id)) return s
            return { channels: { ...s.channels, [roomId]: byPosition([...existing, channel]) } }
        }),

    updateChannel: (roomId, channel) =>
        set((s) => ({
            channels: {
                ...s.channels,
                [roomId]: byPosition((s.channels[roomId] ?? []).map((c) => (c.id === channel.id ? channel : c))),
            },
        })),

    removeChannel: (roomId, channelId) =>
        set((s) => ({
            channels: {
                ...s.channels,
                [roomId]: (s.channels[roomId] ?? []).filter((c) => c.id !== channelId),
            },
        })),

    reorderChannels: (roomId, order) =>
        set((s) => {
            const positions = new Map(order.map((o) => [o.id, o.position]))
            const existing = s.channels[roomId] ?? []
            return {
                channels: {
                    ...s.channels,
                    [roomId]: byPosition(existing.map((c) => (positions.has(c.id) ? { ...c, position: positions.get(c.id)! } : c))),
                },
            }
        }),
}))

// ── Messages ─────────────────────────────────────────────────────────────
// Keyed by scopeId (channelId or conversationId) so multiple chats can
// live in memory at once without clobbering each other.
//
// `messages[scope]` is a *window* into history, not all of it: at most
// MAX_WINDOW_MESSAGES rows, which paging past drops from the far end rather
// than growing without bound. `windows[scope]` records what that dropping
// left behind — whether more history exists on each side and the cursor to
// re-fetch it with. A window with `hasNewer: true` is detached from the live
// tail, which is what suppresses live appends (see `add`) and shows the
// jump-to-present affordance. See docs/messages-and-pagination.md.

export const MAX_WINDOW_MESSAGES = 150

export interface MessageWindow {
    hasOlder: boolean
    olderCursor: string | null
    hasNewer: boolean
    newerCursor: string | null
}

const DETACHED_WINDOW: MessageWindow = {
    hasOlder: false,
    olderCursor: null,
    hasNewer: false,
    newerCursor: null,
}

interface MessageStore {
    messages: Record<string, Message[]>
    windows: Record<string, MessageWindow>
    typing: Record<string, string[]>

    setWindow:    (scope: string, page: PaginatedMessages) => void
    prependOlder: (scope: string, page: PaginatedMessages) => void
    appendNewer:  (scope: string, page: PaginatedMessages) => void
    add:          (scope: string, message: Message) => void
    insert:       (scope: string, message: Message) => void
    update:       (scope: string, message: Message) => void
    remove:       (scope: string, messageId: string) => void
    setReactions: (scope: string, messageId: string, reactions: ReactionSummary[]) => void
    setVoteScore: (scope: string, messageId: string, score: number) => void
}

const pageWindow = (page: PaginatedMessages): MessageWindow => ({
    hasOlder: page.has_older,
    olderCursor: page.older_cursor,
    hasNewer: page.has_newer,
    newerCursor: page.newer_cursor,
})

const dedupe = (messages: Message[]): Message[] => {
    const seen = new Set<string>()
    return messages.filter((m) => !seen.has(m.id) && seen.add(m.id))
}

/**
 * Drops overflow from whichever end the reader is scrolling away from and
 * records the boundary as a cursor, so the dropped stretch is "gone but
 * re-fetchable" rather than indistinguishable from "does not exist".
 */
function trim(messages: Message[], window: MessageWindow, drop: 'newer' | 'older'): {
    messages: Message[]
    window: MessageWindow
} {
    if (messages.length <= MAX_WINDOW_MESSAGES) return { messages, window }

    if (drop === 'newer') {
        const kept = messages.slice(0, MAX_WINDOW_MESSAGES)
        return {
            messages: kept,
            window: { ...window, hasNewer: true, newerCursor: kept[kept.length - 1].id },
        }
    }

    const kept = messages.slice(messages.length - MAX_WINDOW_MESSAGES)
    return {
        messages: kept,
        window: { ...window, hasOlder: true, olderCursor: kept[0].id },
    }
}

export const useMessages = create<MessageStore>((set) => ({
    messages: {},
    windows: {},
    typing: {},

    setWindow: (scope, page) =>
        set((s) => ({
            messages: { ...s.messages, [scope]: page.data },
            windows: { ...s.windows, [scope]: pageWindow(page) },
        })),

    prependOlder: (scope, page) =>
        set((s) => {
            const current = s.windows[scope] ?? DETACHED_WINDOW
            const merged = dedupe([...page.data, ...(s.messages[scope] ?? [])])
            const { messages, window } = trim(
                merged,
                { ...current, hasOlder: page.has_older, olderCursor: page.older_cursor },
                'newer',
            )

            return {
                messages: { ...s.messages, [scope]: messages },
                windows: { ...s.windows, [scope]: window },
            }
        }),

    appendNewer: (scope, page) =>
        set((s) => {
            const current = s.windows[scope] ?? DETACHED_WINDOW
            const merged = dedupe([...(s.messages[scope] ?? []), ...page.data])
            const { messages, window } = trim(
                merged,
                { ...current, hasNewer: page.has_newer, newerCursor: page.newer_cursor },
                'older',
            )

            return {
                messages: { ...s.messages, [scope]: messages },
                windows: { ...s.windows, [scope]: window },
            }
        }),

    add: (scope, message) =>
        set((s) => {
            // A window detached from the live tail has unfetched messages
            // between its newest row and this one — appending here would
            // render a gap as if it were contiguous history. The forward page
            // fetch (or jump-to-present) picks the message up instead.
            if (s.windows[scope]?.hasNewer) return s

            const existing = s.messages[scope] ?? []
            // Guard against duplicates — the sender gets the message back from
            // the HTTP response AND (if not using toOthers) the websocket.
            if (existing.some((m) => m.id === message.id)) return s
            return { messages: { ...s.messages, [scope]: [...existing, message] } }
        }),

    // Puts a message back where it belongs chronologically rather than at the
    // end — what an optimistic delete needs when the server rejects it (see
    // services/messageActions.ts).
    insert: (scope, message) =>
        set((s) => {
            const existing = s.messages[scope] ?? []
            if (existing.some((m) => m.id === message.id)) return s

            const at = existing.findIndex((m) => m.created_at > message.created_at)
            const restored = at === -1
                ? [...existing, message]
                : [...existing.slice(0, at), message, ...existing.slice(at)]

            return { messages: { ...s.messages, [scope]: restored } }
        }),

    update: (scope, message) =>
        set((s) => ({
            messages: {
                ...s.messages,
                [scope]: (s.messages[scope] ?? []).map((m) => (m.id === message.id ? message : m)),
            },
        })),

    remove: (scope, messageId) =>
        set((s) => ({
            messages: {
                ...s.messages,
                [scope]: (s.messages[scope] ?? []).filter((m) => m.id !== messageId),
            },
        })),

    setReactions: (scope, messageId, reactions) =>
        set((s) => ({
            messages: {
                ...s.messages,
                [scope]: (s.messages[scope] ?? []).map((m) =>
                    m.id === messageId ? { ...m, reactions } : m
                ),
            },
        })),

    // A live MessageVoted broadcast only carries the aggregate score (see
    // MessageVoted::broadcastWith) — never the viewer's own `mine`, which is
    // per-viewer and only known from that viewer's own cast()/remove() HTTP
    // response. This patches score only, leaving `mine` as whatever this
    // client last set optimistically.
    setVoteScore: (scope, messageId, score) =>
        set((s) => ({
            messages: {
                ...s.messages,
                [scope]: (s.messages[scope] ?? []).map((m) =>
                    m.id === messageId ? { ...m, votes: { score, mine: m.votes?.mine ?? null } } : m
                ),
            },
        })),
}))

// ── Presence ─────────────────────────────────────────────────────────────

export interface PresenceEntry {
    status: UserStatus
    customStatus: string | null
    customStatusColor: string | null
}

interface PresenceStore {
    statuses: Record<string, PresenceEntry>
    // True once `.here()` has delivered the initial presence.global roster
    // for the current subscription — see services/echo.ts's
    // subscribePresence(). Before this fires, `statuses` is necessarily
    // incomplete (we haven't heard from anyone yet), so readers fall back to
    // each user's seeded Inertia prop rather than treating "no live entry"
    // as "offline" — that would flash every user offline on every page load.
    // After it fires, `statuses` is authoritative: a user with no entry is
    // not in the roster, i.e. not connected, i.e. offline — regardless of
    // what their stored `status` column says. See resolvePresence() below,
    // which every "other user" consumer (Avatar, MemberList) should use
    // instead of reading `statuses` directly.
    rosterLoaded: boolean
    setPresence: (userId: string, entry: PresenceEntry) => void
    setRosterLoaded: (loaded: boolean) => void
    // Clears both statuses and rosterLoaded — called when a presence
    // subscription is torn down or restarted, so a resubscribe goes through
    // the same "fallback to seeded props until .here() fires again" phase
    // rather than briefly showing everyone offline from a stale roster, or
    // briefly showing a disconnected user's last-known live status as if it
    // were still live.
    resetRoster: () => void
}

export const usePresence = create<PresenceStore>((set) => ({
    statuses: {},
    rosterLoaded: false,
    setPresence: (userId, entry) =>
        set((s) => ({ statuses: { ...s.statuses, [userId]: entry } })),
    setRosterLoaded: (loaded) => set({ rosterLoaded: loaded }),
    resetRoster: () => set({ statuses: {}, rosterLoaded: false }),
}))

/**
 * The single rule every "other user" presence consumer (Avatar, MemberList)
 * should apply, rather than reading `statuses`/`rosterLoaded` directly:
 *
 * - A live roster entry for this user always wins (connected, authoritative).
 * - No live entry, roster not loaded yet: fall back to the seeded prop —
 *   avoids an offline flash on first paint, before `.here()` has had a
 *   chance to answer.
 * - No live entry, roster loaded, not self: the user is not connected —
 *   render offline regardless of their stored `status` column. This is the
 *   actual fix: a stale 'online' in the DB no longer persists past a
 *   disconnect.
 * - `isSelf` (the viewer's own display, e.g. UserPanel/their own avatar)
 *   always skips that last rule and uses the fallback — the current user is
 *   by definition connected, so "no live entry yet" just means the optimistic
 *   write/broadcast hasn't landed, not that they're offline.
 */
export function resolvePresence(
    statuses: Record<string, PresenceEntry>,
    rosterLoaded: boolean,
    userId: string,
    fallback: PresenceEntry,
    isSelf = false,
): PresenceEntry {
    const live = statuses[userId]
    if (live) return live
    if (isSelf || !rosterLoaded) return fallback
    return { status: 'offline', customStatus: null, customStatusColor: null }
}

// ── UI ───────────────────────────────────────────────────────────────────

interface UIStore {
    leftSidebarOpen: boolean
    memberListOpen: boolean
    toggleLeftSidebar: () => void
    setLeftSidebarOpen: (open: boolean) => void
    toggleMemberList: () => void
    setMemberListOpen: (open: boolean) => void
}

export const useUI = create<UIStore>((set) => ({
    leftSidebarOpen: false,
    memberListOpen: true,
    toggleLeftSidebar: () => set((s) => ({ leftSidebarOpen: !s.leftSidebarOpen })),
    setLeftSidebarOpen: (open) => set({ leftSidebarOpen: open }),
    toggleMemberList: () => set((s) => ({ memberListOpen: !s.memberListOpen })),
    setMemberListOpen: (open) => set({ memberListOpen: open }),
}))

// ── Typing ───────────────────────────────────────────────────────────────
// scopeId → userId → expiry timestamp (ms). Fed by echo.ts's `typing` whisper
// listener; there is no "stopped typing" event, an entry simply lapses
// TYPING_TTL_MS after the user's last whisper (or is cleared when their
// message arrives). Pruning is driven by TypingIndicator's interval.

export const TYPING_TTL_MS = 5000

interface TypingStore {
    expiries: Record<string, Record<string, number>>
    touch: (scope: string, userId: string) => void
    clear: (scope: string, userId: string) => void
    prune: (now?: number) => void
}

export const useTyping = create<TypingStore>((set) => ({
    expiries: {},

    touch: (scope, userId) =>
        set((s) => ({
            expiries: {
                ...s.expiries,
                [scope]: { ...s.expiries[scope], [userId]: Date.now() + TYPING_TTL_MS },
            },
        })),

    clear: (scope, userId) =>
        set((s) => {
            const current = s.expiries[scope]
            if (!current || !(userId in current)) return s
            const { [userId]: _removed, ...rest } = current
            return { expiries: { ...s.expiries, [scope]: rest } }
        }),

    prune: (now = Date.now()) =>
        set((s) => {
            let changed = false
            const expiries: Record<string, Record<string, number>> = {}
            for (const [scope, users] of Object.entries(s.expiries)) {
                const live = Object.entries(users).filter(([, at]) => at > now)
                if (live.length !== Object.keys(users).length) changed = true
                if (live.length) expiries[scope] = Object.fromEntries(live)
                else changed = true
            }
            return changed ? { expiries } : s
        }),
}))

// ── Notifications ────────────────────────────────────────────────────────

interface NotificationStore {
    notifications: AppNotification[]
    setNotifications: (notifications: AppNotification[]) => void
    add: (notification: AppNotification) => void
    markRead: (notificationId: string) => void
    markAllRead: () => void
}

export const useNotifications = create<NotificationStore>((set) => ({
    notifications: [],

    setNotifications: (notifications) => set({ notifications }),

    add: (notification) =>
        set((s) => {
            if (s.notifications.some((n) => n.id === notification.id)) return s
            return { notifications: [notification, ...s.notifications] }
        }),

    markRead: (notificationId) =>
        set((s) => ({
            notifications: s.notifications.map((n) =>
                n.id === notificationId ? { ...n, read_at: new Date().toISOString() } : n
            ),
        })),

    markAllRead: () =>
        set((s) => ({
            notifications: s.notifications.map((n) => ({ ...n, read_at: n.read_at ?? new Date().toISOString() })),
        })),
}))

// ── Voice ────────────────────────────────────────────────────────────────
// RTCPeerConnection/MediaStream objects live in services/webrtc.ts's own
// module-level maps, never in a store (not serializable-safe, shouldn't
// trigger a store subscriber re-render on their own).

type VoiceConnectionState = 'idle' | 'connecting' | 'connected'

// "My own active call" state only — who ELSE is actually in a given call
// lives in useVoiceRoster below, since that's observable by anyone (e.g. the
// sidebar), not just someone who has joined. `selfParticipant` is non-null
// exactly while this browser tab has actually joined scopeType/scopeId's
// call — services/voicePresence.ts reads it to decide whether to re-announce
// this user's call-state to a newly arrived subscriber (see the comment
// there): merely being subscribed to the presence channel (as an observer)
// must NOT be mistaken for being in the call.
interface VoiceStore {
    scopeType: 'channel' | 'conversation' | null
    scopeId: string | null
    selfParticipant: VoiceParticipant | null
    selfMuted: boolean
    // Silences every remote participant's playback for this tab only — pure
    // local listening state, entirely independent of selfMuted (deafening
    // does not stop your own mic from sending) and of each participant's
    // individual useVoiceVolume level, which stays untouched underneath it —
    // see docs/voice.md and RemoteParticipantAudio.
    deafened: boolean
    connectionState: VoiceConnectionState

    setScope: (scopeType: 'channel' | 'conversation', scopeId: string, selfParticipant: VoiceParticipant) => void
    setSelfMuted: (muted: boolean) => void
    setDeafened: (deafened: boolean) => void
    setConnectionState: (state: VoiceConnectionState) => void
    reset: () => void
}

const VOICE_INITIAL_STATE = {
    scopeType: null,
    scopeId: null,
    selfParticipant: null,
    selfMuted: false,
    deafened: false,
    connectionState: 'idle' as VoiceConnectionState,
}

export const useVoice = create<VoiceStore>((set) => ({
    ...VOICE_INITIAL_STATE,

    setScope: (scopeType, scopeId, selfParticipant) => set({ scopeType, scopeId, selfParticipant }),
    setSelfMuted: (muted) => set({ selfMuted: muted }),
    setDeafened: (deafened) => set({ deafened }),
    setConnectionState: (state) => set({ connectionState: state }),
    reset: () => set(VOICE_INITIAL_STATE),
}))

// ── Mic sensitivity (send threshold) ────────────────────────────────────
// A live, shared mirror of VoiceDevicePreference's send_threshold (0-100),
// close_threshold_gap (0/10/20/30 — the hysteresis gap, see
// services/voiceActivation.ts's ThresholdPair), close_threshold_timeout_ms
// (the hang-time timeout, null = "Off" — see createHangTimeGate), and
// auto_gain_control — deliberately its own store, NOT part of useVoice,
// because useVoice.reset() runs on every leaveVoice() and these values must
// survive across calls (they're persisted device preferences, not per-call
// ephemeral state like selfMuted/deafened). Both AudioSettings.tsx (on load
// and on every slider/select/toggle change) and useVoiceChannel's join()
// (from the fetched device preference) write to this; services/webrtc.ts's
// voice activation gate and AudioSettings.tsx's mic-test loopback both read
// it live on every tick (via services/voiceActivation.ts's
// computeThresholds/createHangTimeGate), so a change takes effect
// immediately without needing to leave and rejoin a call — see docs/voice.md.
// Initial defaults here match VoiceDevicePreference's own column defaults,
// for the brief window before a fetched preference seeds this store.

interface MicSensitivityStore {
    threshold: number
    closeGap: number
    timeoutMs: number | null
    autoGainControl: boolean
    setThreshold: (threshold: number) => void
    setCloseGap: (closeGap: number) => void
    setTimeoutMs: (timeoutMs: number | null) => void
    setAutoGainControl: (autoGainControl: boolean) => void
}

export const useMicSensitivity = create<MicSensitivityStore>((set) => ({
    threshold: 0,
    closeGap: 20,
    timeoutMs: 2000,
    autoGainControl: true,
    setThreshold: (threshold) => set({ threshold }),
    setCloseGap: (closeGap) => set({ closeGap }),
    setTimeoutMs: (timeoutMs) => set({ timeoutMs }),
    setAutoGainControl: (autoGainControl) => set({ autoGainControl }),
}))

// ── Voice roster ─────────────────────────────────────────────────────────
// "Who is currently ACTUALLY IN this channel/conversation's call" — shared,
// observable state, keyed by `${scopeType}.${scopeId}`, independent of
// whether the current user has joined. NOT the same thing as who's merely
// subscribed to the scope's presence channel — ChannelSidebar subscribes
// too, just to observe, without opening a mic. Populated exclusively by
// services/voicePresence.ts's `call-state` whisper handling (an explicit
// "I'm actually in the call" announcement), never by raw presence
// membership — see the trap this fixed in CLAUDE.md before changing it.

interface VoiceRosterStore {
    rosters: Record<string, VoiceParticipant[]>

    setRoster: (key: string, participants: VoiceParticipant[]) => void
    upsertParticipant: (key: string, participant: VoiceParticipant) => void
    removeParticipant: (key: string, userId: string) => void
    setParticipantMuted: (key: string, userId: string, muted: boolean) => void
    clearRoster: (key: string) => void
}

export const useVoiceRoster = create<VoiceRosterStore>((set) => ({
    rosters: {},

    setRoster: (key, participants) =>
        set((s) => ({ rosters: { ...s.rosters, [key]: participants } })),

    upsertParticipant: (key, participant) =>
        set((s) => {
            const existing = s.rosters[key] ?? []
            const others = existing.filter((p) => p.userId !== participant.userId)
            return { rosters: { ...s.rosters, [key]: [...others, participant] } }
        }),

    removeParticipant: (key, userId) =>
        set((s) => ({
            rosters: { ...s.rosters, [key]: (s.rosters[key] ?? []).filter((p) => p.userId !== userId) },
        })),

    setParticipantMuted: (key, userId, muted) =>
        set((s) => ({
            rosters: {
                ...s.rosters,
                [key]: (s.rosters[key] ?? []).map((p) => (p.userId === userId ? { ...p, muted } : p)),
            },
        })),

    clearRoster: (key) =>
        set((s) => {
            const { [key]: _removed, ...rest } = s.rosters
            return { rosters: rest }
        }),
}))

// ── Speaking ─────────────────────────────────────────────────────────────
// Whether each remote peer's incoming audio is currently above a fixed level
// threshold — purely local to this tab (each client independently analyzes
// the decoded audio it receives), never whispered/broadcast, and therefore
// kept out of useVoiceRoster's shared, whisper-populated participant state.
// Keyed directly by userId, not by scope, since services/webrtc.ts only ever
// has peer connections open for the one call this tab is currently in (see
// docs/voice.md's "Single active call" section).

interface SpeakingStore {
    speaking: Record<string, boolean>
    setSpeaking: (userId: string, isSpeaking: boolean) => void
    clear: () => void
}

export const useSpeaking = create<SpeakingStore>((set) => ({
    speaking: {},

    setSpeaking: (userId, isSpeaking) =>
        set((s) => {
            if ((s.speaking[userId] ?? false) === isSpeaking) return s
            return { speaking: { ...s.speaking, [userId]: isSpeaking } }
        }),

    clear: () => set({ speaking: {} }),
}))

// ── Voice volume ─────────────────────────────────────────────────────────
// Per-remote-participant *local playback* volume (0..1, default 1) — a
// personal "how loud does this person sound to me" preference. Never shared,
// never affects what anyone sends; kept separate from useVoiceRoster (shared,
// whisper-driven) for the same reason as useSpeaking above. Not persisted
// across sessions — resets to 1 (100%) on reload, same as useSpeaking.

interface VoiceVolumeStore {
    volumes: Record<string, number>
    setVolume: (userId: string, volume: number) => void
}

export const useVoiceVolume = create<VoiceVolumeStore>((set) => ({
    volumes: {},
    setVolume: (userId, volume) =>
        set((s) => ({ volumes: { ...s.volumes, [userId]: volume } })),
}))

// ── Remote stream version ────────────────────────────────────────────────
// services/webrtc.ts's `remoteStreams` Map holds the actual MediaStream
// objects and deliberately stays out of a store (not serializable-safe,
// shouldn't itself trigger re-renders — see the Voice section above). This
// is purely a "something changed" tick a component can subscribe to so it
// knows to re-read services/webrtc.ts's `getRemoteStream(userId)` and
// re-attach a fresh stream to an <audio> element, without ever putting the
// MediaStream itself in React/Zustand state.

interface RemoteStreamVersionStore {
    version: number
    bump: () => void
}

export const useRemoteStreamVersion = create<RemoteStreamVersionStore>((set) => ({
    version: 0,
    bump: () => set((s) => ({ version: s.version + 1 })),
}))

// ── Connection quality ───────────────────────────────────────────────────
// Per-remote-peer connection quality tier, purely local (each side polls its
// own RTCPeerConnection.getStats() for that peer — see
// services/connectionQuality.ts) — never whispered, since every figure it's
// based on already lives on the peer connection object itself. Same keying
// rationale as useSpeaking/useVoiceVolume: by userId, not by scope.

interface ConnectionQualityStore {
    quality: Record<string, ConnectionQuality>
    setQuality: (userId: string, quality: ConnectionQuality) => void
}

export const useConnectionQuality = create<ConnectionQualityStore>((set) => ({
    quality: {},

    setQuality: (userId, quality) =>
        set((s) => {
            if (s.quality[userId] === quality) return s
            return { quality: { ...s.quality, [userId]: quality } }
        }),
}))

// ── Theme ────────────────────────────────────────────────────────────────
// The Appearance panel's current preset + per-variable overrides — see
// services/theme.ts for what those mean and resources/js/components/
// settings/AppearanceSettings.tsx for the only place that writes to this
// store. Pure data, same as useMicSensitivity: applying a value to the DOM
// (services/theme.ts's applyThemeValues()) is a side effect the component/
// app.tsx bootstrap triggers explicitly, not something this store does
// itself on every set — keeps this store trivially testable without a DOM.

interface ThemeStore {
    preset: string
    overrides: Record<string, string>

    hydrate: (preset: string, overrides: Record<string, string>) => void
    setPreset: (preset: string) => void
    setOverride: (key: string, value: string) => void
}

export const useTheme = create<ThemeStore>((set) => ({
    preset: DEFAULT_PRESET,
    overrides: {},

    hydrate: (preset, overrides) => set({ preset, overrides }),
    setPreset: (preset) => set({ preset, overrides: {} }),
    setOverride: (key, value) => set((s) => ({ overrides: { ...s.overrides, [key]: value } })),
}))

// ── Unread counts ────────────────────────────────────────────────────────
// Live counterpart to the per-navigation `unread_count`/`has_unread` Inertia
// props (see docs/unread-counts.md) — seeded from those props wherever
// app.tsx observes them (so a partial reload of ['rooms','conversations']
// or ['room'] reseeds too), then kept live by `.ChannelActivity`/
// `.ConversationActivity` broadcasts (services/echo.ts) incrementing a
// scope's count, and `.UserStateChanged` reason 'read' (services/
// roomSync.ts) zeroing it. Seeding REPLACES the whole map with server
// truth (a scope missing from the seed entries drops out entirely);
// `bump`/`clear` only ever touch the one scope named.
//
// `channelRoom` is what makes RoomRail's dot room-aware for rooms other than
// the open one: a channel's room id, populated by `seedChannels` (passed the
// open room's id — the only page whose `room` prop nests `channels[]`) and by
// `bump('channel', id, roomId)` (the `.ChannelActivity` payload carries
// `room_id` — see services/echo.ts). `seededRoomId` records which room's
// *complete* channel list is currently known (always the open room, if any) —
// that's the one case `clear()` can derive "every channel in this room is
// now read" from a client-side count; for any other room it can only have a
// partial view (whichever channels have bumped since the room was last open),
// so it never asserts the room is read, and roomSync.ts falls back to
// reseeding `roomHasUnread` from the server's `has_unread` instead — see
// `scheduleUserStateSync`'s 'read' branch.
interface UnreadEntry {
    id: string
    unread_count?: number
}

interface RoomHasUnreadEntry {
    id: string
    has_unread?: boolean
}

interface UnreadStore {
    channelUnread: Record<string, number>
    conversationUnread: Record<string, number>
    channelRoom: Record<string, string>
    roomHasUnread: Record<string, boolean>
    seededRoomId: string | null

    seedChannels: (entries: UnreadEntry[], roomId?: string) => void
    seedConversations: (entries: UnreadEntry[]) => void
    seedRoomHasUnread: (entries: RoomHasUnreadEntry[]) => void
    bump: (scope: 'channel' | 'conversation', id: string, roomId?: string) => void
    clear: (scope: 'channel' | 'conversation', id: string) => void
}

const toUnreadMap = (entries: UnreadEntry[]): Record<string, number> =>
    Object.fromEntries(entries.map((e) => [e.id, e.unread_count ?? 0]))

export const useUnread = create<UnreadStore>((set) => ({
    channelUnread: {},
    conversationUnread: {},
    channelRoom: {},
    roomHasUnread: {},
    seededRoomId: null,

    seedChannels: (entries, roomId) =>
        set((s) => {
            const channelRoom = { ...s.channelRoom }
            if (roomId) entries.forEach((e) => { channelRoom[e.id] = roomId })
            return {
                channelUnread: toUnreadMap(entries),
                channelRoom,
                seededRoomId: roomId ?? null,
            }
        }),

    seedConversations: (entries) => set({ conversationUnread: toUnreadMap(entries) }),

    seedRoomHasUnread: (entries) =>
        set({
            roomHasUnread: Object.fromEntries(entries.map((e) => [e.id, e.has_unread ?? false])),
        }),

    bump: (scope, id, roomId) =>
        set((s) => {
            if (scope === 'conversation') {
                return { conversationUnread: { ...s.conversationUnread, [id]: (s.conversationUnread[id] ?? 0) + 1 } }
            }
            return {
                channelUnread: { ...s.channelUnread, [id]: (s.channelUnread[id] ?? 0) + 1 },
                channelRoom: roomId ? { ...s.channelRoom, [id]: roomId } : s.channelRoom,
                roomHasUnread: roomId ? { ...s.roomHasUnread, [roomId]: true } : s.roomHasUnread,
            }
        }),

    clear: (scope, id) =>
        set((s) => {
            if (scope === 'conversation') {
                return { conversationUnread: { ...s.conversationUnread, [id]: 0 } }
            }

            const channelUnread = { ...s.channelUnread, [id]: 0 }
            const roomId = s.channelRoom[id]
            if (!roomId || roomId !== s.seededRoomId) return { channelUnread }

            const stillUnread = Object.entries(s.channelRoom).some(
                ([cid, rid]) => rid === roomId && (channelUnread[cid] ?? 0) > 0,
            )
            if (stillUnread) return { channelUnread }
            return { channelUnread, roomHasUnread: { ...s.roomHasUnread, [roomId]: false } }
        }),
}))

// ── Live invalidation counters ───────────────────────────────────────────
// Tiny, purpose-built counters a live-only broadcast bumps and a mounted
// consumer watches for change — not a cache of any data itself, just a
// signal to go refetch. `roomInvites` is keyed by roomId, bumped by
// services/echo.ts's subscribeRooms() on `.RoomInvitesChanged`, watched by
// InvitePanel to resync its invite list across concurrently-open tabs.
interface InvalidationsStore {
    roomInvites: Record<string, number>
    bumpRoomInvites: (roomId: string) => void
}

export const useInvalidations = create<InvalidationsStore>((set) => ({
    roomInvites: {},

    bumpRoomInvites: (roomId) =>
        set((s) => ({ roomInvites: { ...s.roomInvites, [roomId]: (s.roomInvites[roomId] ?? 0) + 1 } })),
}))
