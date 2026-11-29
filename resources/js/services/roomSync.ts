import { router } from '@inertiajs/react'

const DEBOUNCE_MS = 1000

let timer: ReturnType<typeof setTimeout> | null = null
let pendingOnly = new Set<string>()
let pendingVisit = false
let currentRoomId: string | null = null
let syncReloadInFlight = false
let invalidHandlerRegistered = false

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
 * list. `read` touches both `rooms`/`conversations`, since either sidebar's
 * unread badge can be cleared from another tab.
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
            return ['rooms', 'conversations']
    }
}

/**
 * Debounce/coalesce `.UserStateChanged` broadcasts the same way
 * `scheduleRoomSync` does for room/member broadcasts — sharing `pendingOnly`
 * and the one timer means a burst mixing both kinds of event still lands as
 * a single reload with the union of every implied key.
 */
export function scheduleUserStateSync(ev: UserStateChangedEvent): void {
    userStateReasonKeys(ev).forEach((key) => pendingOnly.add(key))
    schedule()
}
