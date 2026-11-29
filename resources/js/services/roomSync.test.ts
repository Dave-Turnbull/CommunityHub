import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const router = vi.hoisted(() => ({
    reload: vi.fn(),
    visit: vi.fn(),
}))

vi.mock('@inertiajs/react', () => ({ router }))

describe('roomSync', () => {
    beforeEach(() => {
        vi.useFakeTimers()
        router.reload.mockClear()
        router.visit.mockClear()
    })

    afterEach(() => {
        vi.useRealTimers()
    })

    it('debounces a single scheduleRoomSync call for ~1s', async () => {
        const { scheduleRoomSync, resetRoomSync, setOpenRoomId } = await import('@/services/roomSync')
        resetRoomSync()
        setOpenRoomId(null)

        scheduleRoomSync('room-1')
        expect(router.reload).not.toHaveBeenCalled()

        vi.advanceTimersByTime(999)
        expect(router.reload).not.toHaveBeenCalled()

        vi.advanceTimersByTime(1)
        expect(router.reload).toHaveBeenCalledTimes(1)
        expect(router.reload).toHaveBeenCalledWith({ only: ['rooms'] })
    })

    it('reloads only rooms for a room that is not currently open', async () => {
        const { scheduleRoomSync, resetRoomSync, setOpenRoomId } = await import('@/services/roomSync')
        resetRoomSync()
        setOpenRoomId('room-open')

        scheduleRoomSync('room-other')
        vi.runAllTimers()

        expect(router.reload).toHaveBeenCalledWith({ only: ['rooms'] })
    })

    it('reloads rooms + members + room + channels for the currently open room', async () => {
        const { scheduleRoomSync, resetRoomSync, setOpenRoomId } = await import('@/services/roomSync')
        resetRoomSync()
        setOpenRoomId('room-open')

        scheduleRoomSync('room-open')
        vi.runAllTimers()

        expect(router.reload).toHaveBeenCalledWith({ only: ['rooms', 'members', 'room', 'channels'] })
    })

    it('coalesces a burst of events into a single reload with the union of keys', async () => {
        const { scheduleRoomSync, resetRoomSync, setOpenRoomId } = await import('@/services/roomSync')
        resetRoomSync()
        setOpenRoomId('room-open')

        scheduleRoomSync('room-other')
        vi.advanceTimersByTime(500)
        scheduleRoomSync('room-open')
        vi.advanceTimersByTime(500)
        expect(router.reload).not.toHaveBeenCalled()

        vi.advanceTimersByTime(500)

        expect(router.reload).toHaveBeenCalledTimes(1)
        expect(router.reload.mock.calls[0][0].only.sort()).toEqual(['channels', 'members', 'room', 'rooms'])
    })

    it('handleRoomDeleted schedules a full visit for the currently open room, discarding pending partial reloads', async () => {
        const { handleRoomDeleted, scheduleRoomSync, resetRoomSync, setOpenRoomId } = await import('@/services/roomSync')
        resetRoomSync()
        setOpenRoomId('room-open')

        scheduleRoomSync('room-other')
        handleRoomDeleted('room-open')
        vi.runAllTimers()

        expect(router.visit).toHaveBeenCalledWith('/')
        expect(router.reload).not.toHaveBeenCalled()
    })

    it('handleRoomDeleted for a room that is not open just schedules a rooms-only reload', async () => {
        const { handleRoomDeleted, resetRoomSync, setOpenRoomId } = await import('@/services/roomSync')
        resetRoomSync()
        setOpenRoomId('room-open')

        handleRoomDeleted('room-other')
        vi.runAllTimers()

        expect(router.visit).not.toHaveBeenCalled()
        expect(router.reload).toHaveBeenCalledWith({ only: ['rooms'] })
    })

    it('resetRoomSync clears any pending timer and state', async () => {
        const { scheduleRoomSync, resetRoomSync, setOpenRoomId } = await import('@/services/roomSync')
        setOpenRoomId(null)
        scheduleRoomSync('room-1')

        resetRoomSync()
        vi.runAllTimers()

        expect(router.reload).not.toHaveBeenCalled()
    })
})
