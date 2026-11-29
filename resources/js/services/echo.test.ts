import { beforeEach, describe, expect, it, vi } from 'vitest'
import { useChannels, useInvalidations, useMessages, useNotifications, usePresence, useTyping, useUnread } from '@/stores'

const roomSync = vi.hoisted(() => ({
    scheduleRoomSync: vi.fn(),
    handleRoomDeleted: vi.fn(),
    scheduleUserStateSync: vi.fn(),
    scheduleProfileSync: vi.fn(),
    isOpenScope: vi.fn(() => false),
}))

vi.mock('@/services/roomSync', () => roomSync)

const listeners: Record<string, (event: unknown) => void> = {}
const hereCallbacks: ((users: unknown[]) => void)[] = []
const joiningCallbacks: ((user: unknown) => void)[] = []
const leavingCallbacks: ((user: unknown) => void)[] = []

const presenceChannel = {
    here: vi.fn((cb) => {
        hereCallbacks.push(cb)
        return presenceChannel
    }),
    joining: vi.fn((cb) => {
        joiningCallbacks.push(cb)
        return presenceChannel
    }),
    leaving: vi.fn((cb) => {
        leavingCallbacks.push(cb)
        return presenceChannel
    }),
    listen: vi.fn((event: string, cb: (event: unknown) => void) => {
        listeners[event] = cb
        return presenceChannel
    }),
}

const whisperListeners: Record<string, (event: unknown) => void> = {}

const channel = {
    listen: vi.fn((event: string, cb: (event: unknown) => void) => {
        listeners[event] = cb
        return channel
    }),
    whisper: vi.fn(() => channel),
    listenForWhisper: vi.fn((event: string, cb: (event: unknown) => void) => {
        whisperListeners[event] = cb
        return channel
    }),
    stopListeningForWhisper: vi.fn(),
}

const echoInstance = {
    join: vi.fn((name: string) => (name === 'presence.global' ? presenceChannel : channel)),
    private: vi.fn(() => channel),
    leave: vi.fn(),
}

vi.mock('laravel-echo', () => ({
    default: vi.fn().mockImplementation(function () {
        return echoInstance
    }),
}))

vi.mock('pusher-js', () => ({ default: vi.fn() }))

describe('echo service', () => {
    beforeEach(() => {
        vi.clearAllMocks()
        roomSync.scheduleRoomSync.mockClear()
        roomSync.handleRoomDeleted.mockClear()
        roomSync.scheduleUserStateSync.mockClear()
        roomSync.isOpenScope.mockClear()
        roomSync.isOpenScope.mockReturnValue(false)
        useMessages.setState({ messages: {}, windows: {}, typing: {} })
        usePresence.setState({ statuses: {}, rosterLoaded: false })
        useNotifications.setState({ notifications: [] })
        useChannels.setState({ channels: {} })
        useTyping.setState({ expiries: {} })
        useUnread.setState({
            channelUnread: {},
            conversationUnread: {},
            channelRoom: {},
            roomHasUnread: {},
            seededRoomId: null,
        })
        useInvalidations.setState({ roomInvites: {} })
        for (const key of Object.keys(listeners)) delete listeners[key]
        for (const key of Object.keys(whisperListeners)) delete whisperListeners[key]
        hereCallbacks.length = 0
        joiningCallbacks.length = 0
        leavingCallbacks.length = 0
    })

    it('joins a presence channel for scopeType "channel"', async () => {
        const { subscribe } = await import('@/services/echo')

        subscribe('chan-1', 'channel')

        expect(echoInstance.join).toHaveBeenCalledWith('channel.chan-1')
    })

    it('joins a private channel for scopeType "conversation"', async () => {
        const { subscribe } = await import('@/services/echo')

        subscribe('conv-1', 'conversation')

        expect(echoInstance.private).toHaveBeenCalledWith('conversation.conv-1')
    })

    it('dispatches MessageSent into the message store', async () => {
        const { subscribe } = await import('@/services/echo')
        subscribe('chan-1', 'channel')

        const message = { id: 'msg-1', content: 'hi' }
        listeners['.MessageSent']({ message })

        expect(useMessages.getState().messages['chan-1']).toEqual([message])
    })

    it('dispatches MessageDeleted by removing the message from the store', async () => {
        const { subscribe } = await import('@/services/echo')
        useMessages.getState().setWindow('chan-1', {
            data: [{ id: 'msg-1' } as never],
            has_older: false,
            older_cursor: null,
            has_newer: false,
            newer_cursor: null,
        })
        subscribe('chan-1', 'channel')

        listeners['.MessageDeleted']({ message_id: 'msg-1' })

        expect(useMessages.getState().messages['chan-1']).toEqual([])
    })

    it('routes a comment MessageDeleted into its parent message scope, not the channel', async () => {
        const { subscribe } = await import('@/services/echo')
        const pageOf = (id: string) => ({
            data: [{ id } as never], has_older: false, older_cursor: null, has_newer: false, newer_cursor: null,
        })
        useMessages.getState().setWindow('chan-1', pageOf('c-1'))
        useMessages.getState().setWindow('post-1', pageOf('c-1'))
        subscribe('chan-1', 'channel')

        listeners['.MessageDeleted']({ message_id: 'c-1', scope_type: 'message', scope_id: 'post-1' })

        expect(useMessages.getState().messages['post-1']).toEqual([])
        expect(useMessages.getState().messages['chan-1']).toHaveLength(1)
    })

    it('swaps a comment for its tombstone on MessageUpdated', async () => {
        const { subscribe } = await import('@/services/echo')
        useMessages.getState().setWindow('post-1', {
            data: [{ id: 'c-1', content: 'bye' } as never],
            has_older: false, older_cursor: null, has_newer: false, newer_cursor: null,
        })
        subscribe('chan-1', 'channel')

        const tombstone = { id: 'c-1', content: null, is_tombstoned: true }
        listeners['.MessageUpdated']({ message: tombstone, scope_type: 'message', scope_id: 'post-1' })

        expect(useMessages.getState().messages['post-1']).toEqual([tombstone])
    })

    it('returns a cleanup function that leaves the channel', async () => {
        const { subscribe } = await import('@/services/echo')

        const cleanup = subscribe('chan-1', 'channel')
        cleanup()

        expect(echoInstance.leave).toHaveBeenCalledWith('channel.chan-1')
    })

    it('subscribePresence wires here/joining/leaving into the presence store', async () => {
        const { subscribePresence } = await import('@/services/echo')

        subscribePresence()
        hereCallbacks[0]([{ user_id: 'user-1', status: 'online', custom_status: 'Busy', custom_status_color: '#ff00aa' }])
        joiningCallbacks[0]({ user_id: 'user-2', status: 'dnd' })
        leavingCallbacks[0]({ user_id: 'user-2' })

        expect(usePresence.getState().statuses['user-1']).toEqual({
            status: 'online', customStatus: 'Busy', customStatusColor: '#ff00aa',
        })
        expect(usePresence.getState().statuses['user-2']).toEqual({
            status: 'offline', customStatus: null, customStatusColor: null,
        })
    })

    it('honors a joining member\'s actual configured status rather than assuming online', async () => {
        const { subscribePresence } = await import('@/services/echo')

        subscribePresence()
        joiningCallbacks[0]({ user_id: 'user-3', status: 'idle' })

        expect(usePresence.getState().statuses['user-3']).toEqual({
            status: 'idle', customStatus: null, customStatusColor: null,
        })
    })

    it('updates an already-connected member\'s status live on UserStatusChanged, without waiting for a reconnect', async () => {
        const { subscribePresence } = await import('@/services/echo')

        subscribePresence()
        hereCallbacks[0]([{ user_id: 'user-1', status: 'online' }])
        listeners['.UserStatusChanged']({
            user_id: 'user-1', status: 'custom', custom_status: 'Deep in code', custom_status_color: '#112233',
        })

        expect(usePresence.getState().statuses['user-1']).toEqual({
            status: 'custom', customStatus: 'Deep in code', customStatusColor: '#112233',
        })
    })

    it('schedules a debounced profile sync on UserProfileUpdated', async () => {
        const { subscribePresence } = await import('@/services/echo')

        subscribePresence()
        listeners['.UserProfileUpdated']({ user_id: 'user-1', display_name: 'New Name', avatar_url: null })

        expect(roomSync.scheduleProfileSync).toHaveBeenCalledTimes(1)
    })

    it('marks the roster loaded once .here() delivers the initial snapshot, not before', async () => {
        const { subscribePresence } = await import('@/services/echo')

        subscribePresence()
        expect(usePresence.getState().rosterLoaded).toBe(false)

        hereCallbacks[0]([{ user_id: 'user-1', status: 'online' }])

        expect(usePresence.getState().rosterLoaded).toBe(true)
    })

    it('resets statuses and rosterLoaded on resubscribe, and on cleanup', async () => {
        const { subscribePresence } = await import('@/services/echo')

        const cleanup = subscribePresence()
        hereCallbacks[0]([{ user_id: 'user-1', status: 'online' }])
        expect(usePresence.getState().rosterLoaded).toBe(true)
        expect(usePresence.getState().statuses['user-1']).toBeDefined()

        cleanup()
        expect(usePresence.getState().rosterLoaded).toBe(false)
        expect(usePresence.getState().statuses).toEqual({})

        subscribePresence()
        expect(usePresence.getState().rosterLoaded).toBe(false)
        expect(usePresence.getState().statuses).toEqual({})
    })

    it('ignores a UserStatusChanged broadcast for a user with no live roster entry, rather than planting one', async () => {
        const { subscribePresence } = await import('@/services/echo')

        subscribePresence()
        hereCallbacks[0]([{ user_id: 'user-1', status: 'online' }])

        listeners['.UserStatusChanged']({ user_id: 'user-404', status: 'online' })

        expect(usePresence.getState().statuses['user-404']).toBeUndefined()
    })

    it('subscribeNotifications joins the private per-user channel', async () => {
        const { subscribeNotifications } = await import('@/services/echo')

        subscribeNotifications('user-1')

        expect(echoInstance.private).toHaveBeenCalledWith('App.Models.User.user-1')
    })

    it('dispatches NotificationCreated into the notification store', async () => {
        const { subscribeNotifications } = await import('@/services/echo')
        subscribeNotifications('user-1')

        const notification = { id: 'notif-1', user_id: 'user-1' }
        listeners['.NotificationCreated']({ notification })

        expect(useNotifications.getState().notifications).toEqual([notification])
    })

    it('bumps conversationUnread on ConversationActivity unless it is the open scope', async () => {
        const { subscribeNotifications } = await import('@/services/echo')
        subscribeNotifications('user-1')

        listeners['.ConversationActivity']({ conversation_id: 'conv-1' })

        expect(useUnread.getState().conversationUnread['conv-1']).toBe(1)

        roomSync.isOpenScope.mockReturnValue(true)
        listeners['.ConversationActivity']({ conversation_id: 'conv-2' })

        expect(useUnread.getState().conversationUnread['conv-2']).toBeUndefined()
    })

    it('subscribeNotifications returns a cleanup function that leaves the channel', async () => {
        const { subscribeNotifications } = await import('@/services/echo')

        const cleanup = subscribeNotifications('user-1')
        cleanup()

        expect(echoInstance.leave).toHaveBeenCalledWith('App.Models.User.user-1')
    })

    it('delegates UserStateChanged on the same private channel to roomSync', async () => {
        const { subscribeNotifications } = await import('@/services/echo')
        subscribeNotifications('user-1')

        const ev = { reason: 'role_changed' as const }
        listeners['.UserStateChanged'](ev)

        expect(roomSync.scheduleUserStateSync).toHaveBeenCalledWith(ev)
        // Never a second subscription to the same channel name.
        expect(echoInstance.private).toHaveBeenCalledTimes(1)
    })

    it('subscribeRooms joins a private channel per room id', async () => {
        const { subscribeRooms } = await import('@/services/echo')

        subscribeRooms(['room-1', 'room-2'], 'user-1')

        expect(echoInstance.private).toHaveBeenCalledWith('room.room-1')
        expect(echoInstance.private).toHaveBeenCalledWith('room.room-2')
    })

    it('dispatches ChannelCreated into the channel store', async () => {
        const { subscribeRooms } = await import('@/services/echo')
        subscribeRooms(['room-1'], 'user-1')

        const newChannel = { id: 'chan-1', name: 'general', position: 0 }
        listeners['.ChannelCreated']({ channel: newChannel })

        expect(useChannels.getState().channels['room-1']).toEqual([newChannel])
    })

    it('dispatches ChannelUpdated by replacing the channel in the store', async () => {
        const { subscribeRooms } = await import('@/services/echo')
        useChannels.getState().setChannels('room-1', [{ id: 'chan-1', name: 'old', position: 0 } as never])
        subscribeRooms(['room-1'], 'user-1')

        listeners['.ChannelUpdated']({ channel: { id: 'chan-1', name: 'new', position: 0 } })

        expect(useChannels.getState().channels['room-1']).toEqual([{ id: 'chan-1', name: 'new', position: 0 }])
    })

    it('dispatches ChannelDeleted by removing the channel from the store', async () => {
        const { subscribeRooms } = await import('@/services/echo')
        useChannels.getState().setChannels('room-1', [{ id: 'chan-1', name: 'general', position: 0 } as never])
        subscribeRooms(['room-1'], 'user-1')

        listeners['.ChannelDeleted']({ channel_id: 'chan-1' })

        expect(useChannels.getState().channels['room-1']).toEqual([])
    })

    it('dispatches ChannelsReordered by applying the new positions', async () => {
        const { subscribeRooms } = await import('@/services/echo')
        useChannels.getState().setChannels('room-1', [
            { id: 'chan-1', name: 'a', position: 0 } as never,
            { id: 'chan-2', name: 'b', position: 1 } as never,
        ])
        subscribeRooms(['room-1'], 'user-1')

        listeners['.ChannelsReordered']({
            room_id: 'room-1',
            order: [{ id: 'chan-1', position: 1 }, { id: 'chan-2', position: 0 }],
        })

        expect(useChannels.getState().channels['room-1'].map((c) => c.id)).toEqual(['chan-2', 'chan-1'])
    })

    it('schedules a room sync for RoomMemberJoined/RoomMemberLeft (another user)/RoomUpdated', async () => {
        const { subscribeRooms } = await import('@/services/echo')
        subscribeRooms(['room-1'], 'user-1')

        listeners['.RoomMemberJoined']({ room_id: 'room-1', user: {} })
        listeners['.RoomMemberLeft']({ room_id: 'room-1', user_id: 'user-2' })
        listeners['.RoomUpdated']({ room: { id: 'room-1' } })

        expect(roomSync.scheduleRoomSync).toHaveBeenCalledTimes(3)
        expect(roomSync.scheduleRoomSync).toHaveBeenCalledWith('room-1')
        expect(roomSync.handleRoomDeleted).not.toHaveBeenCalled()
    })

    it('routes RoomMemberLeft for the current user (kicked/banned) to handleRoomDeleted, not scheduleRoomSync', async () => {
        const { subscribeRooms } = await import('@/services/echo')
        subscribeRooms(['room-1'], 'user-1')

        listeners['.RoomMemberLeft']({ room_id: 'room-1', user_id: 'user-1' })

        expect(roomSync.handleRoomDeleted).toHaveBeenCalledWith('room-1')
        expect(roomSync.scheduleRoomSync).not.toHaveBeenCalled()
    })

    it('delegates RoomDeleted to handleRoomDeleted', async () => {
        const { subscribeRooms } = await import('@/services/echo')
        subscribeRooms(['room-1'], 'user-1')

        listeners['.RoomDeleted']({ room_id: 'room-1' })

        expect(roomSync.handleRoomDeleted).toHaveBeenCalledWith('room-1')
    })

    it('bumps channelUnread on ChannelActivity for a channel that is not the open scope', async () => {
        const { subscribeRooms } = await import('@/services/echo')
        subscribeRooms(['room-1'], 'user-1')

        listeners['.ChannelActivity']({ room_id: 'room-1', channel_id: 'chan-1' })
        listeners['.ChannelActivity']({ room_id: 'room-1', channel_id: 'chan-1' })

        expect(useUnread.getState().channelUnread['chan-1']).toBe(2)
    })

    it('threads ChannelActivity\'s room_id into channelRoom and flags the room unread', async () => {
        const { subscribeRooms } = await import('@/services/echo')
        subscribeRooms(['room-1'], 'user-1')

        listeners['.ChannelActivity']({ room_id: 'room-1', channel_id: 'chan-1' })

        expect(useUnread.getState().channelRoom['chan-1']).toBe('room-1')
        expect(useUnread.getState().roomHasUnread['room-1']).toBe(true)
    })

    it('does not bump channelUnread on ChannelActivity for the currently open channel', async () => {
        roomSync.isOpenScope.mockReturnValue(true)
        const { subscribeRooms } = await import('@/services/echo')
        subscribeRooms(['room-1'], 'user-1')

        listeners['.ChannelActivity']({ room_id: 'room-1', channel_id: 'chan-1' })

        expect(useUnread.getState().channelUnread['chan-1']).toBeUndefined()
    })

    it('suppresses the bump when the open channel\'s window is attached to the live tail', async () => {
        roomSync.isOpenScope.mockReturnValue(true)
        useMessages.getState().setWindow('chan-1', {
            data: [], has_older: false, older_cursor: null, has_newer: false, newer_cursor: null,
        })
        const { subscribeRooms } = await import('@/services/echo')
        subscribeRooms(['room-1'], 'user-1')

        listeners['.ChannelActivity']({ room_id: 'room-1', channel_id: 'chan-1' })

        expect(useUnread.getState().channelUnread['chan-1']).toBeUndefined()
    })

    it('bumps channelUnread for the open channel when its window is detached from the live tail', async () => {
        roomSync.isOpenScope.mockReturnValue(true)
        useMessages.getState().setWindow('chan-1', {
            data: [], has_older: false, older_cursor: null, has_newer: true, newer_cursor: 'msg-9',
        })
        const { subscribeRooms } = await import('@/services/echo')
        subscribeRooms(['room-1'], 'user-1')

        listeners['.ChannelActivity']({ room_id: 'room-1', channel_id: 'chan-1' })

        expect(useUnread.getState().channelUnread['chan-1']).toBe(1)
    })

    it('bumps channelUnread via subscribeNotifications\' own ChannelActivity listener (restricted-channel path)', async () => {
        const { subscribeNotifications } = await import('@/services/echo')
        subscribeNotifications('user-1')

        listeners['.ChannelActivity']({ room_id: 'room-1', channel_id: 'chan-1' })

        expect(useUnread.getState().channelUnread['chan-1']).toBe(1)
    })

    it('subscribeRooms returns a cleanup function that leaves every room channel', async () => {
        const { subscribeRooms } = await import('@/services/echo')

        const cleanup = subscribeRooms(['room-1', 'room-2'], 'user-1')
        cleanup()

        expect(echoInstance.leave).toHaveBeenCalledWith('room.room-1')
        expect(echoInstance.leave).toHaveBeenCalledWith('room.room-2')
    })

    it('bumps the roomInvites counter on RoomInvitesChanged', async () => {
        const { subscribeRooms } = await import('@/services/echo')
        subscribeRooms(['room-1'], 'user-1')

        listeners['.RoomInvitesChanged']({ room_id: 'room-1' })
        listeners['.RoomInvitesChanged']({ room_id: 'room-1' })

        expect(useInvalidations.getState().roomInvites['room-1']).toBe(2)
    })

    it('subscribeAdminState joins the admin.instance private channel and forwards the area', async () => {
        const { subscribeAdminState } = await import('@/services/echo')
        const onChange = vi.fn()

        subscribeAdminState(onChange)

        expect(echoInstance.private).toHaveBeenCalledWith('admin.instance')
        listeners['.AdminStateChanged']({ area: 'global_roles' })
        expect(onChange).toHaveBeenCalledWith('global_roles')
    })

    it('subscribeAdminState returns a cleanup function that leaves admin.instance', async () => {
        const { subscribeAdminState } = await import('@/services/echo')

        const cleanup = subscribeAdminState(vi.fn())
        cleanup()

        expect(echoInstance.leave).toHaveBeenCalledWith('admin.instance')
    })

    it('announceVoiceJoin whispers voice-join on the per-user private channel', async () => {
        const { announceVoiceJoin } = await import('@/services/echo')

        announceVoiceJoin('user-1', 'channel', 'chan-1')

        expect(echoInstance.private).toHaveBeenCalledWith('App.Models.User.user-1')
        expect(channel.whisper).toHaveBeenCalledWith('voice-join', { scopeType: 'channel', scopeId: 'chan-1' })
    })

    it('subscribeVoiceCallGuard dispatches an incoming voice-join whisper to the callback', async () => {
        const { subscribeVoiceCallGuard } = await import('@/services/echo')
        const onOtherTabJoined = vi.fn()

        subscribeVoiceCallGuard('user-1', onOtherTabJoined)
        whisperListeners['voice-join']({ scopeType: 'channel', scopeId: 'chan-2' })

        expect(onOtherTabJoined).toHaveBeenCalledWith('channel', 'chan-2')
    })

    it('subscribeVoiceCallGuard cleanup removes only its own whisper listener, not the whole channel', async () => {
        const { subscribeVoiceCallGuard } = await import('@/services/echo')

        const cleanup = subscribeVoiceCallGuard('user-1', vi.fn())
        cleanup()

        expect(channel.stopListeningForWhisper).toHaveBeenCalledWith('voice-join', expect.any(Function))
        expect(echoInstance.leave).not.toHaveBeenCalledWith('App.Models.User.user-1')
    })

    it('listens for the typing whisper on the existing subscription instead of opening another', async () => {
        const { subscribe } = await import('@/services/echo')
        subscribe('chan-1', 'channel')

        expect(echoInstance.join).toHaveBeenCalledTimes(1)
        expect(channel.listenForWhisper).toHaveBeenCalledWith('typing', expect.any(Function))
    })

    it('records a typing whisper against the subscribed scope', async () => {
        const { subscribe } = await import('@/services/echo')
        subscribe('conv-1', 'conversation')

        whisperListeners['typing']({ user_id: 'user-2' })

        expect(Object.keys(useTyping.getState().expiries['conv-1'])).toEqual(['user-2'])
    })

    it('ignores a typing whisper without a string user_id', async () => {
        const { subscribe } = await import('@/services/echo')
        subscribe('chan-1', 'channel')

        whisperListeners['typing']({})
        whisperListeners['typing']({ user_id: 42 })
        whisperListeners['typing'](null)

        expect(useTyping.getState().expiries['chan-1']).toBeUndefined()
    })

    it('clears a sender\'s typing entry when their message arrives in that scope', async () => {
        const { subscribe } = await import('@/services/echo')
        subscribe('chan-1', 'channel')
        whisperListeners['typing']({ user_id: 'user-2' })

        listeners['.MessageSent']({ message: { id: 'msg-1', author_id: 'user-2' } })

        expect(useTyping.getState().expiries['chan-1']).toEqual({})
    })

    it('does not clear a typing entry for a comment arriving in a different (message) scope', async () => {
        const { subscribe } = await import('@/services/echo')
        subscribe('chan-1', 'channel')
        whisperListeners['typing']({ user_id: 'user-2' })

        listeners['.MessageSent']({
            message: { id: 'c-1', author_id: 'user-2' }, scope_type: 'message', scope_id: 'msg-9',
        })

        expect(Object.keys(useTyping.getState().expiries['chan-1'])).toEqual(['user-2'])
    })

    it('sendTyping whispers only the sender id on the scope\'s own channel', async () => {
        const { sendTyping } = await import('@/services/echo')

        sendTyping('channel', 'chan-1', 'user-1')
        sendTyping('conversation', 'conv-1', 'user-1')

        expect(echoInstance.join).toHaveBeenCalledWith('channel.chan-1')
        expect(echoInstance.private).toHaveBeenCalledWith('conversation.conv-1')
        expect(channel.whisper).toHaveBeenCalledTimes(2)
        expect(channel.whisper).toHaveBeenCalledWith('typing', { user_id: 'user-1' })
    })
})
