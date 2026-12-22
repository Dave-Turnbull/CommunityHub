import { router } from '@inertiajs/react'
import { useVoice } from '@/stores'

const DEBOUNCE_MS = 1000

let timer: ReturnType<typeof setTimeout> | null = null
let pendingOnly = new Set<string>()
let pendingVisit = false
let currentRoomId: string | null = null
let currentChannelId: string | null = null
let endCall: (() => void) | null = null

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
    router.reload({ only })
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

export function setOpenChannelId(channelId: string | null): void {
    currentChannelId = channelId
}

/** Injected by app.tsx: importing services/webrtc.ts here would be circular. */
export function setCallEnder(leaveCall: () => void): void {
    endCall = leaveCall
}

/**
 * A channel this user can no longer reach, deleted or hidden from them. Ends a
 * call on it, and leaves its page if it is open — unmounting is what releases
 * the page's channel subscriptions. `/rooms/{room}` picks the destination.
 */
export function handleChannelRemoved(roomId: string, channelId: string): void {
    const voice = useVoice.getState()
    if (voice.scopeType === 'channel' && voice.scopeId === channelId) endCall?.()

    if (channelId !== currentChannelId) return
    currentChannelId = null
    router.visit(`/rooms/${roomId}`)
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
