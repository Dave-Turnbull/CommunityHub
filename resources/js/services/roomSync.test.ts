import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { useUnread } from '@/stores'

const router = vi.hoisted(() => ({
    reload: vi.fn(),
    visit: vi.fn(),
    on: vi.fn(),
}))

vi.mock('@inertiajs/react', () => ({ router }))

describe('roomSync', () => {
    beforeEach(() => {
        vi.useFakeTimers()
        router.reload.mockClear()
        router.visit.mockClear()
        router.on.mockClear()
        useUnread.setState({
            channelUnread: {},
            conversationUnread: {},
            channelRoom: {},
            roomHasUnread: {},
            seededRoomId: null,
        })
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
        expect(router.reload).toHaveBeenCalledWith({ only: ['rooms'], onFinish: expect.any(Function) })
    })

    it('reloads only rooms for a room that is not currently open', async () => {
        const { scheduleRoomSync, resetRoomSync, setOpenRoomId } = await import('@/services/roomSync')
        resetRoomSync()
        setOpenRoomId('room-open')

        scheduleRoomSync('room-other')
        vi.runAllTimers()

        expect(router.reload).toHaveBeenCalledWith({ only: ['rooms'], onFinish: expect.any(Function) })
    })

    it('reloads rooms + members + room for the currently open room', async () => {
        const { scheduleRoomSync, resetRoomSync, setOpenRoomId } = await import('@/services/roomSync')
        resetRoomSync()
        setOpenRoomId('room-open')

        scheduleRoomSync('room-open')
        vi.runAllTimers()

        expect(router.reload).toHaveBeenCalledWith({ only: ['rooms', 'members', 'room'], onFinish: expect.any(Function) })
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
        expect(router.reload).toHaveBeenCalledWith({ only: ['rooms'], onFinish: expect.any(Function) })
    })

    it('resetRoomSync clears any pending timer and state', async () => {
        const { scheduleRoomSync, resetRoomSync, setOpenRoomId } = await import('@/services/roomSync')
        setOpenRoomId(null)
        scheduleRoomSync('room-1')

        resetRoomSync()
        vi.runAllTimers()

        expect(router.reload).not.toHaveBeenCalled()
    })

    it('an invalid response during an in-flight sync reload redirects home instead of showing the error modal', async () => {
        const { scheduleRoomSync, resetRoomSync, resetInvalidHandlerRegistration, setOpenRoomId } =
            await import('@/services/roomSync')
        resetInvalidHandlerRegistration()
        resetRoomSync()
        setOpenRoomId(null)

        scheduleRoomSync('room-1')
        vi.runAllTimers()

        const invalidHandler = router.on.mock.calls.find(([event]) => event === 'invalid')?.[1]
        expect(invalidHandler).toBeInstanceOf(Function)

        const event = { preventDefault: vi.fn() }
        invalidHandler!(event)

        expect(event.preventDefault).toHaveBeenCalled()
        expect(router.visit).toHaveBeenCalledWith('/')
    })

    it('an invalid response with no sync reload in flight is left untouched', async () => {
        const { resetRoomSync, resetInvalidHandlerRegistration, setOpenRoomId } = await import('@/services/roomSync')
        resetInvalidHandlerRegistration()
        resetRoomSync()
        setOpenRoomId(null)

        // Register the handler without any sync reload ever having been scheduled,
        // by driving one to completion first, then clearing state and firing 'invalid'
        // after it finished — an ordinary navigation's invalid event, not ours.
        const { scheduleRoomSync } = await import('@/services/roomSync')
        scheduleRoomSync('room-1')
        vi.runAllTimers()
        router.reload.mock.calls[0][0].onFinish()
        router.visit.mockClear()

        const invalidHandler = router.on.mock.calls.find(([event]) => event === 'invalid')?.[1]
        const event = { preventDefault: vi.fn() }
        invalidHandler!(event)

        expect(event.preventDefault).not.toHaveBeenCalled()
        expect(router.visit).not.toHaveBeenCalled()
    })

    it('clears the in-flight flag once the sync reload finishes, so a later invalid event is left untouched', async () => {
        const { scheduleRoomSync, resetRoomSync, resetInvalidHandlerRegistration, setOpenRoomId } =
            await import('@/services/roomSync')
        resetInvalidHandlerRegistration()
        resetRoomSync()
        setOpenRoomId(null)

        scheduleRoomSync('room-1')
        vi.runAllTimers()

        const { onFinish } = router.reload.mock.calls[0][0]
        onFinish()

        const invalidHandler = router.on.mock.calls.find(([event]) => event === 'invalid')?.[1]
        const event = { preventDefault: vi.fn() }
        invalidHandler!(event)

        expect(event.preventDefault).not.toHaveBeenCalled()
        expect(router.visit).not.toHaveBeenCalled()
    })

    describe('scheduleUserStateSync', () => {
        it('role_changed reloads rooms only when the event is not for the open room', async () => {
            const { scheduleUserStateSync, resetRoomSync, setOpenRoomId } = await import('@/services/roomSync')
            resetRoomSync()
            setOpenRoomId('room-open')

            scheduleUserStateSync({ reason: 'role_changed', room_id: 'room-other' })
            vi.runAllTimers()

            expect(router.reload).toHaveBeenCalledWith({ only: ['rooms'], onFinish: expect.any(Function) })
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

            expect(router.reload).toHaveBeenCalledWith({ only: ['conversations'], onFinish: expect.any(Function) })
        })

        it('read clears the matching useUnread scope directly, without scheduling any reload', async () => {
            const { scheduleUserStateSync, resetRoomSync, setOpenRoomId } = await import('@/services/roomSync')
            resetRoomSync()
            setOpenRoomId(null)
            useUnread.getState().bump('channel', 'chan-1')

            scheduleUserStateSync({ reason: 'read', scope_type: 'channel', scope_id: 'chan-1' })
            vi.runAllTimers()

            expect(useUnread.getState().channelUnread['chan-1']).toBe(0)
            expect(router.reload).not.toHaveBeenCalled()
        })

        it('read with no scope_type/scope_id is a no-op (no reload, no store write)', async () => {
            const { scheduleUserStateSync, resetRoomSync, setOpenRoomId } = await import('@/services/roomSync')
            resetRoomSync()
            setOpenRoomId(null)

            scheduleUserStateSync({ reason: 'read' })
            vi.runAllTimers()

            expect(router.reload).not.toHaveBeenCalled()
        })

        it('read for a channel whose room is not fully known schedules a rooms-only reload to reseed roomHasUnread', async () => {
            const { scheduleUserStateSync, resetRoomSync, setOpenRoomId } = await import('@/services/roomSync')
            resetRoomSync()
            setOpenRoomId(null)
            useUnread.getState().bump('channel', 'chan-1', 'room-other')

            scheduleUserStateSync({ reason: 'read', scope_type: 'channel', scope_id: 'chan-1', room_id: 'room-other' })
            vi.runAllTimers()

            expect(useUnread.getState().channelUnread['chan-1']).toBe(0)
            expect(router.reload).toHaveBeenCalledWith({ only: ['rooms'], onFinish: expect.any(Function) })
        })

        it('read for a channel in the currently-seeded room clears locally without scheduling a reload', async () => {
            const { scheduleUserStateSync, resetRoomSync, setOpenRoomId } = await import('@/services/roomSync')
            resetRoomSync()
            setOpenRoomId(null)
            useUnread.getState().seedChannels([{ id: 'chan-1', unread_count: 1 }], 'room-open')

            scheduleUserStateSync({ reason: 'read', scope_type: 'channel', scope_id: 'chan-1', room_id: 'room-open' })
            vi.runAllTimers()

            expect(useUnread.getState().channelUnread['chan-1']).toBe(0)
            expect(router.reload).not.toHaveBeenCalled()
        })

        it('read for a conversation never schedules a reload', async () => {
            const { scheduleUserStateSync, resetRoomSync, setOpenRoomId } = await import('@/services/roomSync')
            resetRoomSync()
            setOpenRoomId(null)

            scheduleUserStateSync({ reason: 'read', scope_type: 'conversation', scope_id: 'conv-1' })
            vi.runAllTimers()

            expect(router.reload).not.toHaveBeenCalled()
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

        it('an invalid response during an in-flight user-state sync reload redirects home', async () => {
            const { scheduleUserStateSync, resetRoomSync, resetInvalidHandlerRegistration, setOpenRoomId } =
                await import('@/services/roomSync')
            resetInvalidHandlerRegistration()
            resetRoomSync()
            setOpenRoomId(null)

            scheduleUserStateSync({ reason: 'conversation_added' })
            vi.runAllTimers()

            const invalidHandler = router.on.mock.calls.find(([event]) => event === 'invalid')?.[1]
            const event = { preventDefault: vi.fn() }
            invalidHandler!(event)

            expect(event.preventDefault).toHaveBeenCalled()
            expect(router.visit).toHaveBeenCalledWith('/')
        })
    })

    describe('scheduleProfileSync', () => {
        it('debounces into a single reload of members + conversations', async () => {
            const { scheduleProfileSync, resetRoomSync } = await import('@/services/roomSync')
            resetRoomSync()

            scheduleProfileSync()
            scheduleProfileSync()
            vi.runAllTimers()

            expect(router.reload).toHaveBeenCalledTimes(1)
            expect(router.reload.mock.calls[0][0].only.sort()).toEqual(['conversations', 'members'])
        })

        it('coalesces with a concurrent scheduleUserStateSync burst into one reload', async () => {
            const { scheduleProfileSync, scheduleUserStateSync, resetRoomSync, setOpenRoomId } =
                await import('@/services/roomSync')
            resetRoomSync()
            setOpenRoomId(null)

            scheduleProfileSync()
            scheduleUserStateSync({ reason: 'conversation_added' })
            vi.runAllTimers()

            expect(router.reload).toHaveBeenCalledTimes(1)
            expect(router.reload.mock.calls[0][0].only.sort()).toEqual(['conversations', 'members'])
        })
    })

    describe('setOpenScope / isOpenScope', () => {
        it('reports the scope set by setOpenScope and nothing else', async () => {
            const { setOpenScope, isOpenScope } = await import('@/services/roomSync')

            setOpenScope('channel', 'chan-1')

            expect(isOpenScope('channel', 'chan-1')).toBe(true)
            expect(isOpenScope('channel', 'chan-2')).toBe(false)
            expect(isOpenScope('conversation', 'chan-1')).toBe(false)
        })

        it('clearing the open scope makes isOpenScope false for the previously open scope', async () => {
            const { setOpenScope, isOpenScope } = await import('@/services/roomSync')

            setOpenScope('conversation', 'conv-1')
            expect(isOpenScope('conversation', 'conv-1')).toBe(true)

            setOpenScope(null, null)
            expect(isOpenScope('conversation', 'conv-1')).toBe(false)
        })
    })
})
