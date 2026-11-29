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
        expect(router.reload).toHaveBeenCalledWith({ only: ['rooms'], onError: expect.any(Function) })
    })

    it('reloads only rooms for a room that is not currently open', async () => {
        const { scheduleRoomSync, resetRoomSync, setOpenRoomId } = await import('@/services/roomSync')
        resetRoomSync()
        setOpenRoomId('room-open')

        scheduleRoomSync('room-other')
        vi.runAllTimers()

        expect(router.reload).toHaveBeenCalledWith({ only: ['rooms'], onError: expect.any(Function) })
    })

    it('reloads rooms + members + room for the currently open room', async () => {
        const { scheduleRoomSync, resetRoomSync, setOpenRoomId } = await import('@/services/roomSync')
        resetRoomSync()
        setOpenRoomId('room-open')

        scheduleRoomSync('room-open')
        vi.runAllTimers()

        expect(router.reload).toHaveBeenCalledWith({ only: ['rooms', 'members', 'room'], onError: expect.any(Function) })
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
        expect(router.reload.mock.calls[0][0].only.sort()).toEqual(['members', 'room', 'rooms'])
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
        expect(router.reload).toHaveBeenCalledWith({ only: ['rooms'], onError: expect.any(Function) })
    })

    it('resetRoomSync clears any pending timer and state', async () => {
        const { scheduleRoomSync, resetRoomSync, setOpenRoomId } = await import('@/services/roomSync')
        setOpenRoomId(null)
        scheduleRoomSync('room-1')

        resetRoomSync()
        vi.runAllTimers()

        expect(router.reload).not.toHaveBeenCalled()
    })

    it('a partial reload that errors falls back to a full visit', async () => {
        const { scheduleRoomSync, resetRoomSync, setOpenRoomId } = await import('@/services/roomSync')
        resetRoomSync()
        setOpenRoomId(null)

        scheduleRoomSync('room-1')
        vi.runAllTimers()

        router.reload.mock.calls[0][0].onError()
        expect(router.visit).toHaveBeenCalledWith('/')
    })

    describe('scheduleUserStateSync', () => {
        it('role_changed reloads rooms only when the event is not for the open room', async () => {
            const { scheduleUserStateSync, resetRoomSync, setOpenRoomId } = await import('@/services/roomSync')
            resetRoomSync()
            setOpenRoomId('room-open')

            scheduleUserStateSync({ reason: 'role_changed', room_id: 'room-other' })
            vi.runAllTimers()

            expect(router.reload).toHaveBeenCalledWith({ only: ['rooms'], onError: expect.any(Function) })
        })

        it('channel_visibility reloads rooms + members + room when it matches the open room', async () => {
            const { scheduleUserStateSync, resetRoomSync, setOpenRoomId } = await import('@/services/roomSync')
            resetRoomSync()
            setOpenRoomId('room-open')

            scheduleUserStateSync({ reason: 'channel_visibility', room_id: 'room-open' })
            vi.runAllTimers()

            expect(router.reload.mock.calls[0][0].only.sort()).toEqual(['members', 'room', 'rooms'])
        })

        it('conversation_added reloads only conversations', async () => {
            const { scheduleUserStateSync, resetRoomSync, setOpenRoomId } = await import('@/services/roomSync')
            resetRoomSync()
            setOpenRoomId(null)

            scheduleUserStateSync({ reason: 'conversation_added' })
            vi.runAllTimers()

            expect(router.reload).toHaveBeenCalledWith({ only: ['conversations'], onError: expect.any(Function) })
        })

        it('read reloads both rooms and conversations', async () => {
            const { scheduleUserStateSync, resetRoomSync, setOpenRoomId } = await import('@/services/roomSync')
            resetRoomSync()
            setOpenRoomId(null)

            scheduleUserStateSync({ reason: 'read' })
            vi.runAllTimers()

            expect(router.reload.mock.calls[0][0].only.sort()).toEqual(['conversations', 'rooms'])
        })

        it('coalesces a mixed burst of room and user-state events into one reload with the union of keys', async () => {
            const { scheduleRoomSync, scheduleUserStateSync, resetRoomSync, setOpenRoomId } =
                await import('@/services/roomSync')
            resetRoomSync()
            setOpenRoomId('room-open')

            scheduleRoomSync('room-other')
            scheduleUserStateSync({ reason: 'conversation_added' })
            scheduleUserStateSync({ reason: 'channel_visibility', room_id: 'room-open' })
            vi.runAllTimers()

            expect(router.reload).toHaveBeenCalledTimes(1)
            expect(router.reload.mock.calls[0][0].only.sort()).toEqual(['conversations', 'members', 'room', 'rooms'])
        })

        it('a user-state reload that errors falls back to a full visit', async () => {
            const { scheduleUserStateSync, resetRoomSync, setOpenRoomId } = await import('@/services/roomSync')
            resetRoomSync()
            setOpenRoomId(null)

            scheduleUserStateSync({ reason: 'read' })
            vi.runAllTimers()

            router.reload.mock.calls[0][0].onError()
            expect(router.visit).toHaveBeenCalledWith('/')
        })
    })
})
