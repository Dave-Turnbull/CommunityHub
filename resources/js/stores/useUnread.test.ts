import { beforeEach, describe, expect, it } from 'vitest'
import { useUnread } from '@/stores'

describe('useUnread', () => {
    beforeEach(() => {
        useUnread.setState({
            channelUnread: {},
            conversationUnread: {},
            channelRoom: {},
            roomHasUnread: {},
            seededRoomId: null,
        })
    })

    it('seedChannels replaces the whole channelUnread map with server truth', () => {
        useUnread.getState().bump('channel', 'stale-chan')

        useUnread.getState().seedChannels([
            { id: 'chan-1', unread_count: 3 },
            { id: 'chan-2', unread_count: 0 },
        ])

        expect(useUnread.getState().channelUnread).toEqual({ 'chan-1': 3, 'chan-2': 0 })
        expect(useUnread.getState().channelUnread['stale-chan']).toBeUndefined()
    })

    it('seedChannels defaults a missing unread_count to 0', () => {
        useUnread.getState().seedChannels([{ id: 'chan-1' }])

        expect(useUnread.getState().channelUnread).toEqual({ 'chan-1': 0 })
    })

    it('seedConversations replaces the whole conversationUnread map with server truth', () => {
        useUnread.getState().bump('conversation', 'stale-conv')

        useUnread.getState().seedConversations([{ id: 'conv-1', unread_count: 5 }])

        expect(useUnread.getState().conversationUnread).toEqual({ 'conv-1': 5 })
        expect(useUnread.getState().conversationUnread['stale-conv']).toBeUndefined()
    })

    it('bump increments a channel scope from zero/missing', () => {
        useUnread.getState().bump('channel', 'chan-1')
        useUnread.getState().bump('channel', 'chan-1')

        expect(useUnread.getState().channelUnread['chan-1']).toBe(2)
    })

    it('bump increments a conversation scope independently of channel scope', () => {
        useUnread.getState().bump('conversation', 'conv-1')

        expect(useUnread.getState().conversationUnread['conv-1']).toBe(1)
        expect(useUnread.getState().channelUnread['conv-1']).toBeUndefined()
    })

    it('bump on top of a seeded count increments from that count, not from zero', () => {
        useUnread.getState().seedChannels([{ id: 'chan-1', unread_count: 4 }])
        useUnread.getState().bump('channel', 'chan-1')

        expect(useUnread.getState().channelUnread['chan-1']).toBe(5)
    })

    it('clear zeroes a scope regardless of its prior count', () => {
        useUnread.getState().seedChannels([{ id: 'chan-1', unread_count: 7 }])

        useUnread.getState().clear('channel', 'chan-1')

        expect(useUnread.getState().channelUnread['chan-1']).toBe(0)
    })

    it('clear on a scope with no existing entry sets it to 0 rather than leaving it missing', () => {
        useUnread.getState().clear('conversation', 'conv-unseen')

        expect(useUnread.getState().conversationUnread['conv-unseen']).toBe(0)
    })

    it('channel and conversation maps never affect each other', () => {
        useUnread.getState().bump('channel', 'id-1')
        useUnread.getState().bump('conversation', 'id-1')
        useUnread.getState().clear('channel', 'id-1')

        expect(useUnread.getState().channelUnread['id-1']).toBe(0)
        expect(useUnread.getState().conversationUnread['id-1']).toBe(1)
    })

    describe('room-aware channel tracking', () => {
        it('seedChannels records each seeded channel\'s room id and the seeded room id', () => {
            useUnread.getState().seedChannels([{ id: 'chan-1' }, { id: 'chan-2' }], 'room-1')

            expect(useUnread.getState().channelRoom).toEqual({ 'chan-1': 'room-1', 'chan-2': 'room-1' })
            expect(useUnread.getState().seededRoomId).toBe('room-1')
        })

        it('seedChannels with no room id clears seededRoomId but leaves prior channelRoom entries intact', () => {
            useUnread.getState().seedChannels([{ id: 'chan-1' }], 'room-1')
            useUnread.getState().seedChannels([{ id: 'chan-2' }])

            expect(useUnread.getState().channelRoom).toEqual({ 'chan-1': 'room-1' })
            expect(useUnread.getState().seededRoomId).toBeNull()
        })

        it('seedRoomHasUnread replaces the whole roomHasUnread map with server truth', () => {
            useUnread.getState().bump('channel', 'chan-1', 'room-stale')

            useUnread.getState().seedRoomHasUnread([
                { id: 'room-1', has_unread: true },
                { id: 'room-2', has_unread: false },
            ])

            expect(useUnread.getState().roomHasUnread).toEqual({ 'room-1': true, 'room-2': false })
        })

        it('bump with a roomId records the channel\'s room and marks the room unread', () => {
            useUnread.getState().bump('channel', 'chan-1', 'room-1')

            expect(useUnread.getState().channelRoom['chan-1']).toBe('room-1')
            expect(useUnread.getState().roomHasUnread['room-1']).toBe(true)
        })

        it('bump without a roomId still increments the count but touches neither channelRoom nor roomHasUnread', () => {
            useUnread.getState().bump('channel', 'chan-1')

            expect(useUnread.getState().channelUnread['chan-1']).toBe(1)
            expect(useUnread.getState().channelRoom['chan-1']).toBeUndefined()
            expect(useUnread.getState().roomHasUnread).toEqual({})
        })

        it('clear zeroes the room\'s has-unread flag once every known channel in the fully-seeded room is read', () => {
            useUnread.getState().seedChannels([{ id: 'chan-1', unread_count: 1 }, { id: 'chan-2', unread_count: 0 }], 'room-1')
            useUnread.getState().seedRoomHasUnread([{ id: 'room-1', has_unread: true }])

            useUnread.getState().clear('channel', 'chan-1')

            expect(useUnread.getState().roomHasUnread['room-1']).toBe(false)
        })

        it('clear leaves the room flagged unread while another known channel in that room is still unread', () => {
            useUnread.getState().seedChannels([{ id: 'chan-1', unread_count: 1 }, { id: 'chan-2', unread_count: 1 }], 'room-1')
            useUnread.getState().seedRoomHasUnread([{ id: 'room-1', has_unread: true }])

            useUnread.getState().clear('channel', 'chan-1')

            expect(useUnread.getState().roomHasUnread['room-1']).toBe(true)
        })

        it('clear for a channel in a room whose full channel list is not seeded leaves roomHasUnread untouched', () => {
            useUnread.getState().bump('channel', 'chan-1', 'room-other')
            useUnread.getState().seedRoomHasUnread([{ id: 'room-other', has_unread: true }])

            useUnread.getState().clear('channel', 'chan-1')

            expect(useUnread.getState().channelUnread['chan-1']).toBe(0)
            expect(useUnread.getState().roomHasUnread['room-other']).toBe(true)
        })
    })
})
