import { router } from '@inertiajs/react'
import { useUnread } from '@/stores'

const DEBOUNCE_MS = 1000

let timer: ReturnType<typeof setTimeout> | null = null
let pendingOnly = new Set<string>()
let pendingVisit = false
let currentRoomId: string | null = null
let syncReloadInFlight = false
let invalidHandlerRegistered = false
let openScopeType: 'channel' | 'conversation' | null = null
let openScopeId: string | null = null

/**
 * None of this module's partial reloads ever submit form data, so there is
 * no legitimate 422-shaped validation error they could fail with. The
 * failure mode we actually care about — the user lost visibility of the
 * room/channel they're on, or was demoted while viewing a mod channel — is
 * a non-Inertia response (a plain `abort(403)`), which Inertia surfaces as
 * a global 'invalid' event, not `onError` (that only fires for
 * Inertia-formatted validation errors). So instead of wiring `onError` on
 * each reload, we register a single `router.on('invalid', ...)` listener
 * the first time this module is used, and only act on it while one of our
 * own debounced reloads is in flight — otherwise it's an ordinary
 * navigation's invalid response and none of our business.
 */
function ensureInvalidHandlerRegistered(): void {
    if (invalidHandlerRegistered) return
    invalidHandlerRegistered = true
    router.on('invalid', (event) => {
        if (!syncReloadInFlight) return
        event.preventDefault()
        router.visit('/')
    })
}

/** Test-only: allow a fresh module state across test files/runs. */
export function resetInvalidHandlerRegistration(): void {
    invalidHandlerRegistered = false
    syncReloadInFlight = false
}

function flush() {
    timer = null
    if (pendingVisit) {
        pendingVisit = false
        pendingOnly.clear()
        router.visit('/')
        return
    }
    const only = Array.from(pendingOnly)
    pendingOnly.clear()
    if (only.length === 0) return
    ensureInvalidHandlerRegistered()
    syncReloadInFlight = true
    router.reload({
        only,
        onFinish: () => {
            syncReloadInFlight = false
        },
    })
}

function schedule() {
    if (timer) clearTimeout(timer)
    timer = setTimeout(flush, DEBOUNCE_MS)
}

/** The room id of the page currently open, or null off any room page. Kept
 * live by app.tsx's router 'navigate' handler — roomSync has no other way
 * to know which room a RoomUpdated/RoomMemberJoined/etc. broadcast landed on
 * is the one currently showing. */
export function setOpenRoomId(roomId: string | null): void {
    currentRoomId = roomId
}

export function getOpenRoomId(): string | null {
    return currentRoomId
}

/** The channel/conversation scope the page currently open is showing, or
 * null off either page type. Kept live by app.tsx's router 'navigate'
 * handler from the page's `channel`/`conversation` prop — echo.ts's
 * `.ChannelActivity`/`.ConversationActivity` listeners check this to skip
 * bumping useUnread for the scope the viewer is already reading (useMarkRead
 * will mark it read instead). */
export function setOpenScope(scopeType: 'channel' | 'conversation' | null, scopeId: string | null): void {
    openScopeType = scopeType
    openScopeId = scopeId
}

export function isOpenScope(scopeType: 'channel' | 'conversation', scopeId: string): boolean {
    return openScopeType === scopeType && openScopeId === scopeId
}

/**
 * Debounce (~1s trailing) and coalesce bursts of room/member broadcasts into
 * one partial Inertia reload. A room not currently open only needs the
 * sidebar's `rooms` prop refreshed; the open room's own page also needs its
 * member list/room props. A `RoomDeleted` for the open room instead
 * schedules a full navigation away (via `scheduleRoomVisit`) — there is no
 * page left to partially reload.
 */
export function scheduleRoomSync(roomId: string): void {
    const only = roomId === currentRoomId ? ['rooms', 'members', 'room'] : ['rooms']
    only.forEach((key) => pendingOnly.add(key))
    schedule()
}

export function scheduleRoomVisit(): void {
    pendingVisit = true
    schedule()
}

export function handleRoomDeleted(roomId: string): void {
    if (roomId === currentRoomId) {
        scheduleRoomVisit()
        return
    }
    scheduleRoomSync(roomId)
}

export function resetRoomSync(): void {
    if (timer) clearTimeout(timer)
    timer = null
    pendingOnly.clear()
    pendingVisit = false
}

/**
 * A user's display_name/avatar_url changed (see `UserProfileUpdated`,
 * fired from SettingsController::update and AvatarService's user-purpose
 * upload). Shares `pendingOnly`/the debounce timer with
 * `scheduleRoomSync`/`scheduleUserStateSync` so a burst mixing these lands
 * as one reload. `members` resyncs the open room's own member list;
 * `conversations` resyncs the DM list's participant display. Pages
 * without either prop simply ignore the extra reload key.
 */
export function scheduleProfileSync(): void {
    pendingOnly.add('members')
    pendingOnly.add('conversations')
    schedule()
}

export type UserStateReason = 'role_changed' | 'channel_visibility' | 'conversation_added' | 'read'

export interface UserStateChangedEvent {
    reason: UserStateReason
    scope_type?: string
    scope_id?: string
    room_id?: string
}

/**
 * Maps a `.UserStateChanged` reason to the partial-reload keys it implies.
 * `role_changed`/`channel_visibility` can change what's in the sidebar for
 * every room, plus the open room's own member list/room props if the event
 * names the room currently open — same "is this the open room" split
 * `scheduleRoomSync` already makes. `conversation_added` only affects the DM
 * list. `read` implies no reload at all — see `scheduleUserStateSync`.
 */
function userStateReasonKeys(ev: UserStateChangedEvent): string[] {
    switch (ev.reason) {
        case 'role_changed':
        case 'channel_visibility':
            return ev.room_id && ev.room_id === currentRoomId
                ? ['rooms', 'members', 'room']
                : ['rooms']
        case 'conversation_added':
            return ['conversations']
        case 'read':
            return []
    }
}

/**
 * Debounce/coalesce `.UserStateChanged` broadcasts the same way
 * `scheduleRoomSync` does for room/member broadcasts — sharing `pendingOnly`
 * and the one timer means a burst mixing both kinds of event still lands as
 * a single reload with the union of every implied key.
 *
 * `read` is handled entirely differently: another tab marking the scope
 * read doesn't change anything a reload would fetch that `useUnread.clear`
 * doesn't already fix locally (see stores/index.ts) *when the affected
 * room's full channel list is already known* — i.e. it's the currently
 * open room. For a channel read in a room this tab isn't viewing,
 * `useUnread.clear` only has a partial view of that room's channels (just
 * the ones that happened to bump), so it can't safely conclude the room's
 * dot should go dark — this schedules the same debounced `['rooms']`
 * reload `scheduleRoomSync` uses, which reseeds `roomHasUnread` from the
 * server's authoritative `has_unread` instead.
 */
export function scheduleUserStateSync(ev: UserStateChangedEvent): void {
    if (ev.reason === 'read') {
        if ((ev.scope_type === 'channel' || ev.scope_type === 'conversation') && ev.scope_id) {
            const unread = useUnread.getState()
            const roomId = ev.room_id ?? (ev.scope_type === 'channel' ? unread.channelRoom[ev.scope_id] : undefined)
            unread.clear(ev.scope_type, ev.scope_id)

            if (ev.scope_type === 'channel' && roomId && roomId !== unread.seededRoomId) {
                pendingOnly.add('rooms')
                schedule()
            }
        }
        return
    }

    userStateReasonKeys(ev).forEach((key) => pendingOnly.add(key))
    schedule()
}
