import { afterEach, describe, expect, it, vi } from 'vitest'
import { render, screen } from '@testing-library/react'
import DMShow from '@/pages/DM/Show'
import { useRequireCapability } from '@/hooks/useRequireCapability'
import type { DMPageProps } from '@/types'

vi.mock('@inertiajs/react', () => ({ Head: () => null }))
vi.mock('@/hooks/useBreakpoint', () => ({ useLayoutBreakpoints: () => ({ leftSidebarInline: true }) }))
vi.mock('@/hooks/useMarkRead', () => ({ useMarkRead: vi.fn() }))
vi.mock('@/components/layout/AppShell', () => ({ AppShell: ({ children }: { children: React.ReactNode }) => <>{children}</> }))
vi.mock('@/components/layout/RoomRail', () => ({ RoomRail: () => null }))
vi.mock('@/components/layout/DMSidebar', () => ({ DMSidebar: () => null }))
vi.mock('@/components/messages/AddParticipantsModal', () => ({ AddParticipantsModal: () => null }))
vi.mock('@/services/channelTypes', () => ({
    channelTypeDescriptor: () => ({
        Content: () => {
            useRequireCapability('voice.join', 'useTestContent')
            return <div data-testid="conversation-content" />
        },
    }),
}))

function props(capabilities: string[]) {
    return {
        auth: { user: { id: 'user-1', username: 'alice', display_name: 'Alice' } },
        rooms: [],
        conversations: [],
        recentCustomStatuses: [],
        conversation: { id: 'conv-1', type: 'group', name: 'Friends', participants: [] },
        capabilities,
        messages: { data: [] },
        highlight_message_id: null,
    } as unknown as DMPageProps
}

describe('DM/Show — capability provider', () => {
    afterEach(() => {
        vi.restoreAllMocks()
    })

    it('renders Content when the conversation grants what it needs', () => {
        render(<DMShow {...props(['voice.join'])} />)

        expect(screen.getByTestId('conversation-content')).toBeInTheDocument()
    })

    it('grants Content only the capabilities from the page props', () => {
        vi.spyOn(console, 'error').mockImplementation(() => {})

        expect(() => render(<DMShow {...props(['text.read'])} />)).toThrow(
            'useTestContent() requires the "voice.join" capability',
        )
    })
})
