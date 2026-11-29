import '../css/app.css'

import { createRoot } from 'react-dom/client'
import { createInertiaApp, router } from '@inertiajs/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { VoiceAudioHost } from '@/components/voice/VoiceAudioHost'
import { subscribePresence, subscribeRooms } from '@/services/echo'
import { fetchThemePreference } from '@/services/api'
import { setOpenRoomId, setOpenScope } from '@/services/roomSync'
import { applyThemeValues, DEFAULT_PRESET, resolveThemeValues } from '@/services/theme'
import { useTheme, useUnread } from '@/stores'
import type { Channel, Conversation, Room, SharedProps } from '@/types'

const queryClient = new QueryClient({
    defaultOptions: {
        queries: { staleTime: 30_000, refetchOnWindowFocus: false },
    },
})

const appName =
    document.querySelector('meta[name="app-name"]')?.getAttribute('content') || 'CommunityHub'

// A single, page-lifecycle-independent presence subscription for the whole
// tab — every authenticated page used to call subscribePresence() itself
// (Channels/Show, DM/Show), which meant a user only showed up as "online" to
// others while sitting on one of those two page types, and dropped off (and
// re-joined) the presence roster on every Inertia navigation in between,
// since each page's own mount/unmount tied the WebSocket join/leave to
// whichever page happened to be showing. Driving this off router's global
// 'navigate' event instead of any single page component means it survives
// every in-app navigation and only actually changes when the logged-in user
// does (login/impersonation/logout).
let stopPresence: (() => void) | null = null
let presenceUserId: string | null = null

function syncPresence(userId: string | null) {
    if (userId === presenceUserId) return
    stopPresence?.()
    presenceUserId = userId
    stopPresence = userId ? subscribePresence() : null
}

// Same dedupe-by-userId shape as syncPresence — fetches the signed-in user's
// Appearance-panel theme once per login and applies it to <html>'s inline
// style (see services/theme.ts). AppearanceSettings re-applies live edits
// itself; this is only what makes the theme show up on every other page.
let themeUserId: string | null = null

function syncTheme(userId: string | null) {
    if (userId === themeUserId) return
    themeUserId = userId

    if (!userId) {
        // Logged out — drop any inline overrides so a shared/public machine
        // falls back to the CSS-baked classic defaults, not the previous
        // user's theme.
        document.documentElement.removeAttribute('style')
        useTheme.getState().hydrate(DEFAULT_PRESET, {})
        return
    }

    fetchThemePreference().then((preference) => {
        useTheme.getState().hydrate(preference.preset, preference.overrides)
        applyThemeValues(resolveThemeValues(preference.preset, preference.overrides))
    })
}

// Mirrors syncPresence's page-lifecycle-independent shape — every room the
// user is in gets one subscribeRooms() subscription for the whole tab
// (ChannelsReordered/RoomMemberJoined/RoomUpdated/etc. need to keep the
// sidebar live regardless of which room is currently open), resubscribing
// only when the actual set of room ids changes across a navigation, not on
// every navigation.
let stopRooms: (() => void) | null = null
let roomIdsKey: string | null = null
let roomsUserId: string | null = null

function syncRooms(rooms: Room[], userId: string | null) {
    const ids = rooms.map((r) => r.id).sort()
    const key = ids.join(',')
    if (key === roomIdsKey && userId === roomsUserId) return
    stopRooms?.()
    roomIdsKey = key
    roomsUserId = userId
    stopRooms = ids.length ? subscribeRooms(ids, userId) : null
}

function syncOpenRoom(props: Record<string, unknown>) {
    const room = props.room as Room | undefined
    setOpenRoomId(room?.id ?? null)

    // Channels/Show carries `channel`, DM/Show carries `conversation` — see
    // ChannelPageProps/DMPageProps in types/index.ts. Neither page carries
    // the other's prop, so at most one of these is ever truthy.
    const channel = props.channel as Channel | undefined
    const conversation = props.conversation as Conversation | undefined
    if (channel) setOpenScope('channel', channel.id)
    else if (conversation) setOpenScope('conversation', conversation.id)
    else setOpenScope(null, null)
}

// Seeds useUnread with server truth on every navigation/partial reload that
// carries it — the shared `conversations` prop (always present) and, when
// this page happens to be `Channels/Show` (the only page whose `room` prop
// nests `channels[].unread_count` — see docs/unread-counts.md), that room's
// channel list. A reload of only ['rooms'] or ['conversations'] still hits
// this on the next full prop set since Inertia always sends the complete
// page props, not a diff.
function syncUnread(props: Record<string, unknown>) {
    const conversations = (props.conversations as Conversation[] | undefined) ?? []
    useUnread.getState().seedConversations(conversations.map((c) => ({ id: c.id, unread_count: c.unread_count })))

    const rooms = (props.rooms as Room[] | undefined) ?? []
    useUnread.getState().seedRoomHasUnread(rooms.map((r) => ({ id: r.id, has_unread: r.has_unread })))

    const room = props.room as (Room & { channels?: Channel[] }) | undefined
    if (room?.channels) {
        useUnread.getState().seedChannels(room.channels.map((c) => ({ id: c.id, unread_count: c.unread_count })), room.id)
    }
}

router.on('navigate', (event) => {
    const props = event.detail.page.props as unknown as SharedProps
    const userId = props.auth.user?.id ?? null
    syncPresence(userId)
    syncTheme(userId)
    syncRooms(props.rooms, userId)
    syncOpenRoom(event.detail.page.props as unknown as Record<string, unknown>)
    syncUnread(event.detail.page.props as unknown as Record<string, unknown>)
})

createInertiaApp({
    title: (title) => (title ? `${title} | ${appName}` : appName),

    resolve: (name) => {
        // Excluding *.test.tsx matters, not just tidiness — without it this
        // eager glob bundles test files (and their vi.mock() calls) straight
        // into the browser build, which throws at runtime since Vitest's
        // mocking API doesn't exist outside the test runner.
        const pages = import.meta.glob(['./pages/**/*.tsx', '!./pages/**/*.test.tsx'], { eager: true })
        return pages[`./pages/${name}.tsx`] as any
    },

    setup({ el, App, props }) {
        const initialProps = props.initialPage.props as unknown as SharedProps
        const userId = initialProps.auth.user?.id ?? null
        syncPresence(userId)
        syncTheme(userId)
        syncRooms(initialProps.rooms, userId)
        syncOpenRoom(props.initialPage.props as unknown as Record<string, unknown>)
        syncUnread(props.initialPage.props as unknown as Record<string, unknown>)

        createRoot(el).render(
            <QueryClientProvider client={queryClient}>
                <App {...props} />
                <VoiceAudioHost />
            </QueryClientProvider>
        )
    },

    progress: { color: '#5865F2' },
})
