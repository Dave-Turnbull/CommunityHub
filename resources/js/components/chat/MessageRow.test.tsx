import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MessageRow } from '@/components/chat/MessageRow'
import * as api from '@/services/api'
import { useMessages } from '@/stores'
import type { Message, User } from '@/types'

vi.mock('@/services/api', () => ({
    addReaction: vi.fn(async () => []),
    removeReaction: vi.fn(async () => []),
    editMessage: vi.fn(async (id: string, content: string) => ({ id, content, is_edited: true })),
    deleteMessage: vi.fn(async () => {}),
    fetchComments: vi.fn(),
    sendComment: vi.fn(),
}))

vi.mock('@/services/echo', () => ({
    subscribe: vi.fn(() => vi.fn()),
}))

vi.mock('@inertiajs/react', () => ({
    usePage: () => ({ props: { maxUploadSizeBytes: 5 * 1024 * 1024 } }),
}))

const author: User = {
    id: 'author-1',
    username: 'author',
    display_name: 'Author Name',
    avatar_url: null,
    status: 'online',
}

const viewer: User = {
    id: 'viewer-1',
    username: 'viewer',
    display_name: 'Viewer Name',
    avatar_url: null,
    status: 'online',
}

const baseMessage: Message = {
    id: 'msg-1',
    channel_id: 'chan-1',
    conversation_id: null,
    author_id: author.id,
    content: 'Hello world',
    type: 'text',
    is_edited: false,
    is_pinned: false,
    reply_to_id: null,
    created_at: '2026-01-01T12:00:00Z',
    author,
}

// Every mutation goes through services/messageActions.ts, which writes to the
// store first and reconciles with the API afterwards — hence the store setup.
const seedStore = (message: Message) =>
    useMessages.getState().setWindow('chan-1', {
        data: [message],
        has_older: false,
        older_cursor: null,
        has_newer: false,
        newer_cursor: null,
    })

describe('MessageRow', () => {
    beforeEach(() => {
        useMessages.setState({ messages: {}, windows: {}, typing: {} })
    })

    afterEach(() => {
        vi.clearAllMocks()
    })

    it('renders the author and content for an ungrouped message', () => {
        render(<MessageRow message={baseMessage} scopeId="chan-1" grouped={false} currentUser={viewer} onReply={vi.fn()} onJumpToMessage={vi.fn()} />)

        expect(screen.getByText('Author Name')).toBeInTheDocument()
        expect(screen.getByText('Hello world')).toBeInTheDocument()
    })

    it('renders links and formatting in the message body', () => {
        const message = { ...baseMessage, content: '**hi** https://example.com/x and javascript:alert(1)' }
        render(<MessageRow message={message} scopeId="chan-1" grouped={false} currentUser={viewer} onReply={vi.fn()} onJumpToMessage={vi.fn()} />)

        const links = screen.getAllByRole('link')
        expect(links).toHaveLength(1)
        expect(links[0]).toHaveAttribute('href', 'https://example.com/x')
        expect(links[0]).toHaveAttribute('target', '_blank')
        expect(links[0]).toHaveAttribute('rel', 'noopener noreferrer')
        expect(screen.getByText('hi').tagName).toBe('STRONG')
    })

    it('edits the raw source text, not the rendered formatting', async () => {
        const message = { ...baseMessage, author_id: viewer.id, content: '**hi** https://example.com' }
        seedStore(message)
        render(<MessageRow message={message} scopeId="chan-1" grouped={false} currentUser={viewer} onReply={vi.fn()} onJumpToMessage={vi.fn()} />)

        await userEvent.click(screen.getByRole('button', { name: '⋯' }))
        await userEvent.click(within(await screen.findByRole('menu')).getByText('Edit'))

        expect(await screen.findByRole('textbox')).toHaveValue('**hi** https://example.com')
    })

    it('hides the author header when grouped with the previous message', () => {
        render(<MessageRow message={baseMessage} scopeId="chan-1" grouped currentUser={viewer} onReply={vi.fn()} onJumpToMessage={vi.fn()} />)

        expect(screen.queryByText('Author Name')).not.toBeInTheDocument()
        expect(screen.getByText('Hello world')).toBeInTheDocument()
    })

    it('shows an (edited) marker when the message was edited', () => {
        render(
            <MessageRow
                message={{ ...baseMessage, is_edited: true }}
                scopeId="chan-1"
                grouped={false}
                currentUser={viewer}
                onReply={vi.fn()} onJumpToMessage={vi.fn()}
            />
        )

        expect(screen.getByText('(edited)')).toBeInTheDocument()
    })

    it('renders reply context when replying to another message', () => {
        render(
            <MessageRow
                message={{
                    ...baseMessage,
                    reply_to: { ...baseMessage, id: 'msg-0', content: 'Original', author },
                }}
                scopeId="chan-1"
                grouped={false}
                currentUser={viewer}
                onReply={vi.fn()} onJumpToMessage={vi.fn()}
            />
        )

        expect(screen.getByText('Original')).toBeInTheDocument()
    })

    it('jumps to the replied-to message when the reply context is clicked', async () => {
        const onJumpToMessage = vi.fn()
        render(
            <MessageRow
                message={{
                    ...baseMessage,
                    reply_to_id: 'msg-0',
                    reply_to: { ...baseMessage, id: 'msg-0', content: 'Original', author },
                }}
                scopeId="chan-1"
                grouped={false}
                currentUser={viewer}
                onReply={vi.fn()}
                onJumpToMessage={onJumpToMessage}
            />
        )

        await userEvent.click(screen.getByText('Original'))

        expect(onJumpToMessage).toHaveBeenCalledWith('msg-0')
    })

    it('renders a highlighted row with a flash background', () => {
        const { container } = render(
            <MessageRow message={baseMessage} scopeId="chan-1" grouped={false} currentUser={viewer} onReply={vi.fn()} onJumpToMessage={vi.fn()} highlighted />
        )

        expect(container.querySelector('.bg-accent-primary\\/10')).toBeInTheDocument()
    })

    it('calls onReply with the message when the reply button is clicked', async () => {
        const onReply = vi.fn()
        render(<MessageRow message={baseMessage} scopeId="chan-1" grouped={false} currentUser={viewer} onReply={onReply} onJumpToMessage={vi.fn()} />)

        await userEvent.click(screen.getByTitle('Reply'))

        expect(onReply).toHaveBeenCalledWith(baseMessage)
    })

    it('adds a reaction when clicking a pill the viewer has not reacted to', async () => {
        const message: Message = {
            ...baseMessage,
            reactions: [{ emoji: '👍', count: 1, reacted: false }],
        }
        render(<MessageRow message={message} scopeId="chan-1" grouped={false} currentUser={viewer} onReply={vi.fn()} onJumpToMessage={vi.fn()} />)

        await userEvent.click(screen.getByText('👍'))

        expect(api.addReaction).toHaveBeenCalledWith('msg-1', '👍')
        expect(api.removeReaction).not.toHaveBeenCalled()
    })

    it('removes a reaction when clicking a pill the viewer already reacted to', async () => {
        const message: Message = {
            ...baseMessage,
            reactions: [{ emoji: '👍', count: 2, reacted: true }],
        }
        render(<MessageRow message={message} scopeId="chan-1" grouped={false} currentUser={viewer} onReply={vi.fn()} onJumpToMessage={vi.fn()} />)

        await userEvent.click(screen.getByText('👍'))

        expect(api.removeReaction).toHaveBeenCalledWith('msg-1', '👍')
        expect(api.addReaction).not.toHaveBeenCalled()
    })

    it('renders a :name: reaction pill as an img when the map resolves it', async () => {
        const message: Message = {
            ...baseMessage,
            reactions: [{ emoji: ':party_parrot:', count: 1, reacted: false }],
        }
        const { container } = render(
            <MessageRow
                message={message}
                scopeId="chan-1"
                grouped={false}
                currentUser={viewer}
                onReply={vi.fn()}
                onJumpToMessage={vi.fn()}
                customEmojiMap={new Map([['party_parrot', 'https://example.com/pp.gif']])}
            />,
        )

        const img = container.querySelector('img[src="https://example.com/pp.gif"]')!
        expect(img).not.toBeNull()

        await userEvent.click(img)
        expect(api.addReaction).toHaveBeenCalledWith('msg-1', ':party_parrot:')
    })

    it('renders a :name: reaction pill as plain text when there is no map', () => {
        const message: Message = {
            ...baseMessage,
            reactions: [{ emoji: ':party_parrot:', count: 1, reacted: false }],
        }
        render(<MessageRow message={message} scopeId="chan-1" grouped={false} currentUser={viewer} onReply={vi.fn()} onJumpToMessage={vi.fn()} />)

        expect(screen.getByText(':party_parrot:')).toBeInTheDocument()
    })

    it('counts a reaction up before the server confirms it', async () => {
        const message: Message = { ...baseMessage, reactions: [{ emoji: '👍', count: 1, reacted: false }] }
        seedStore(message)
        // Never resolves — so what the store holds is purely the optimistic guess.
        vi.mocked(api.addReaction).mockImplementation(() => new Promise(() => {}))

        render(<MessageRow message={message} scopeId="chan-1" grouped={false} currentUser={viewer} onReply={vi.fn()} onJumpToMessage={vi.fn()} />)
        await userEvent.click(screen.getByText('👍'))

        expect(useMessages.getState().messages['chan-1'][0].reactions)
            .toEqual([{ emoji: '👍', count: 2, reacted: true }])
    })

    it('puts a reaction back when the server rejects it', async () => {
        const message: Message = { ...baseMessage, reactions: [{ emoji: '👍', count: 1, reacted: false }] }
        seedStore(message)
        vi.mocked(api.addReaction).mockRejectedValue(new Error('nope'))

        render(<MessageRow message={message} scopeId="chan-1" grouped={false} currentUser={viewer} onReply={vi.fn()} onJumpToMessage={vi.fn()} />)
        await userEvent.click(screen.getByText('👍'))

        expect(useMessages.getState().messages['chan-1'][0].reactions)
            .toEqual([{ emoji: '👍', count: 1, reacted: false }])
    })

    it('does not show the edit/delete menu for someone else\'s message', () => {
        render(<MessageRow message={baseMessage} scopeId="chan-1" grouped={false} currentUser={viewer} onReply={vi.fn()} onJumpToMessage={vi.fn()} />)

        expect(screen.queryByRole('button', { name: '⋯' })).not.toBeInTheDocument()
    })

    it('shows only Delete, not Edit, on another member\'s message when the viewer can manage messages', async () => {
        render(
            <MessageRow
                message={baseMessage}
                scopeId="chan-1"
                grouped={false}
                currentUser={viewer}
                onReply={vi.fn()} onJumpToMessage={vi.fn()}
                canManageMessages
            />
        )

        await userEvent.click(screen.getByRole('button', { name: '⋯' }))
        const menu = await screen.findByRole('menu')

        expect(within(menu).getByText('Delete')).toBeInTheDocument()
        expect(within(menu).queryByText('Edit')).not.toBeInTheDocument()
    })

    it('does not show the menu on another member\'s message when the viewer cannot manage messages', () => {
        render(
            <MessageRow
                message={baseMessage}
                scopeId="chan-1"
                grouped={false}
                currentUser={viewer}
                onReply={vi.fn()} onJumpToMessage={vi.fn()}
                canManageMessages={false}
            />
        )

        expect(screen.queryByRole('button', { name: '⋯' })).not.toBeInTheDocument()
    })

    it('shows the edit/delete menu for the viewer\'s own message', () => {
        render(
            <MessageRow
                message={{ ...baseMessage, author_id: viewer.id }}
                scopeId="chan-1"
                grouped={false}
                currentUser={viewer}
                onReply={vi.fn()} onJumpToMessage={vi.fn()}
            />
        )

        expect(screen.getByRole('button', { name: '⋯' })).toBeInTheDocument()
    })

    it('deletes the message via the dropdown menu for the author', async () => {
        const message = { ...baseMessage, author_id: viewer.id }
        render(<MessageRow message={message} scopeId="chan-1" grouped={false} currentUser={viewer} onReply={vi.fn()} onJumpToMessage={vi.fn()} />)

        await userEvent.click(screen.getByRole('button', { name: '⋯' }))
        const menu = await screen.findByRole('menu')
        await userEvent.click(within(menu).getByText('Delete'))

        expect(api.deleteMessage).toHaveBeenCalledWith('msg-1')
    })

    it('removes the message from the store before the delete request resolves', async () => {
        const message = { ...baseMessage, author_id: viewer.id }
        seedStore(message)
        vi.mocked(api.deleteMessage).mockImplementation(() => new Promise(() => {}))

        render(<MessageRow message={message} scopeId="chan-1" grouped={false} currentUser={viewer} onReply={vi.fn()} onJumpToMessage={vi.fn()} />)
        await userEvent.click(screen.getByRole('button', { name: '⋯' }))
        await userEvent.click(within(await screen.findByRole('menu')).getByText('Delete'))

        expect(useMessages.getState().messages['chan-1']).toEqual([])
    })

    it('edits the message via the dropdown menu for the author', async () => {
        const message = { ...baseMessage, author_id: viewer.id }
        seedStore(message)
        render(<MessageRow message={message} scopeId="chan-1" grouped={false} currentUser={viewer} onReply={vi.fn()} onJumpToMessage={vi.fn()} />)

        await userEvent.click(screen.getByRole('button', { name: '⋯' }))
        const menu = await screen.findByRole('menu')
        await userEvent.click(within(menu).getByText('Edit'))

        const textarea = await screen.findByRole('textbox')
        expect(textarea).toHaveValue('Hello world')

        await userEvent.clear(textarea)
        await userEvent.type(textarea, 'Updated content{enter}')

        expect(api.editMessage).toHaveBeenCalledWith('msg-1', 'Updated content')
        // Applied locally and the editor closed, without waiting for the PATCH.
        expect(useMessages.getState().messages['chan-1'][0].content).toBe('Updated content')
    })

    it('renders an image attachment as an inline thumbnail', () => {
        const message: Message = {
            ...baseMessage,
            attachments: [{
                id: 'att-1', url: '/storage/photo.png', filename: 'photo.png',
                mime_type: 'image/png', size_bytes: 1024, width: 400, height: 300,
            }],
        }
        render(<MessageRow message={message} scopeId="chan-1" grouped={false} currentUser={viewer} onReply={vi.fn()} onJumpToMessage={vi.fn()} />)

        const img = screen.getByAltText('photo.png') as HTMLImageElement
        expect(img.src).toContain('/storage/photo.png')
    })

    it('renders a video attachment as an inline embed, not a bare download link', () => {
        const message: Message = {
            ...baseMessage,
            attachments: [{
                id: 'att-1', url: '/storage/clip.mp4', filename: 'clip.mp4',
                mime_type: 'video/mp4', size_bytes: 2048, width: null, height: null,
            }],
        }
        const { container } = render(<MessageRow message={message} scopeId="chan-1" grouped={false} currentUser={viewer} onReply={vi.fn()} onJumpToMessage={vi.fn()} />)

        const video = container.querySelector('video') as HTMLVideoElement
        expect(video).toBeInTheDocument()
        expect(video.src).toContain('/storage/clip.mp4')
        expect(screen.queryByText('clip.mp4')).not.toBeInTheDocument()
    })

    it('renders a non-media attachment as a download link', () => {
        const message: Message = {
            ...baseMessage,
            attachments: [{
                id: 'att-1', url: '/storage/report.pdf', filename: 'report.pdf',
                mime_type: 'application/pdf', size_bytes: 4096, width: null, height: null,
            }],
        }
        render(<MessageRow message={message} scopeId="chan-1" grouped={false} currentUser={viewer} onReply={vi.fn()} onJumpToMessage={vi.fn()} />)

        const link = screen.getByText('report.pdf').closest('a')
        expect(link).toHaveAttribute('href', '/storage/report.pdf')
        expect(link).toHaveAttribute('download')
    })

    it('opens a preview modal when an image attachment thumbnail is clicked', async () => {
        const message: Message = {
            ...baseMessage,
            attachments: [{
                id: 'att-1', url: '/storage/photo.png', filename: 'photo.png',
                mime_type: 'image/png', size_bytes: 1024, width: 400, height: 300,
            }],
        }
        render(<MessageRow message={message} scopeId="chan-1" grouped={false} currentUser={viewer} onReply={vi.fn()} onJumpToMessage={vi.fn()} />)

        expect(screen.queryByText('Download')).not.toBeInTheDocument()
        await userEvent.click(screen.getByAltText('photo.png'))

        expect(screen.getByText('Download')).toBeInTheDocument()
        expect(screen.getAllByAltText('photo.png')).toHaveLength(2)
    })

    it('falls back to the attachment filename in the reply preview when the replied-to message has no content', () => {
        render(
            <MessageRow
                message={{
                    ...baseMessage,
                    reply_to_id: 'msg-0',
                    reply_to: {
                        ...baseMessage,
                        id: 'msg-0',
                        content: null,
                        author,
                        attachments: [{
                            id: 'att-1', url: '/storage/report.pdf', filename: 'report.pdf',
                            mime_type: 'application/pdf', size_bytes: 1024, width: null, height: null,
                        }],
                    },
                }}
                scopeId="chan-1"
                grouped={false}
                currentUser={viewer}
                onReply={vi.fn()} onJumpToMessage={vi.fn()}
            />
        )

        expect(screen.getByText('report.pdf')).toBeInTheDocument()
    })

    it('prefers the replied-to message content over its attachment filename in the reply preview', () => {
        render(
            <MessageRow
                message={{
                    ...baseMessage,
                    reply_to_id: 'msg-0',
                    reply_to: {
                        ...baseMessage,
                        id: 'msg-0',
                        content: 'check this out',
                        author,
                        attachments: [{
                            id: 'att-1', url: '/storage/report.pdf', filename: 'report.pdf',
                            mime_type: 'application/pdf', size_bytes: 1024, width: null, height: null,
                        }],
                    },
                }}
                scopeId="chan-1"
                grouped={false}
                currentUser={viewer}
                onReply={vi.fn()} onJumpToMessage={vi.fn()}
            />
        )

        expect(screen.getByText('check this out')).toBeInTheDocument()
        expect(screen.queryByText('report.pdf')).not.toBeInTheDocument()
    })

    it('shows an actual image thumbnail in the reply preview, not just the filename', () => {
        render(
            <MessageRow
                message={{
                    ...baseMessage,
                    reply_to_id: 'msg-0',
                    reply_to: {
                        ...baseMessage,
                        id: 'msg-0',
                        content: null,
                        author,
                        attachments: [{
                            id: 'att-1', url: '/storage/vacation.png', filename: 'vacation.png',
                            mime_type: 'image/png', size_bytes: 1024, width: 400, height: 300,
                        }],
                    },
                }}
                scopeId="chan-1"
                grouped={false}
                currentUser={viewer}
                onReply={vi.fn()} onJumpToMessage={vi.fn()}
            />
        )

        const thumbnail = screen.getByAltText('vacation.png') as HTMLImageElement
        expect(thumbnail.src).toContain('/storage/vacation.png')
        expect(screen.queryByText('vacation.png')).not.toBeInTheDocument()
    })

    describe('a tombstoned message', () => {
        const tombstone: Message = {
            ...baseMessage,
            author_id: viewer.id,
            content: null,
            is_tombstoned: true,
            comment_count: 2,
            reactions: [{ emoji: '🔥', count: 1, reacted: false }],
            attachments: [{
                id: 'att-1', url: '/a/1', filename: 'secret.png', mime_type: 'image/png',
                size_bytes: 1, width: 1, height: 1,
            }],
        }

        const renderTombstone = () =>
            render(
                <MessageRow
                    message={tombstone}
                    scopeId="chan-1"
                    grouped={false}
                    currentUser={viewer}
                    onReply={vi.fn()}
                    commentsEnabled
                    broadcastScope={{ id: 'chan-1', type: 'channel' }}
                />
            )

        it('shows the placeholder in place of the body, attachments and reactions', () => {
            renderTombstone()

            expect(screen.getByText('[deleted]')).toBeInTheDocument()
            expect(screen.queryByAltText('secret.png')).not.toBeInTheDocument()
            expect(screen.queryByText('🔥')).not.toBeInTheDocument()
        })

        it('hides the react, reply and edit/delete controls even for the author', () => {
            renderTombstone()

            expect(screen.queryByRole('button', { name: '😀' })).not.toBeInTheDocument()
            expect(screen.queryByRole('button', { name: '↩' })).not.toBeInTheDocument()
            expect(screen.queryByRole('button', { name: '⋯' })).not.toBeInTheDocument()
        })

        it('keeps the comments toggle working, with no composer under the placeholder', async () => {
            vi.mocked(api.fetchComments).mockResolvedValue({
                data: [{
                    ...baseMessage, id: 'c1', channel_id: null, parent_message_id: 'msg-1', depth: 1,
                    content: 'a surviving comment',
                }],
                has_older: false, older_cursor: null, has_newer: false, newer_cursor: null,
            })
            renderTombstone()

            await userEvent.click(screen.getByRole('button', { name: /2 comments/ }))

            expect(api.fetchComments).toHaveBeenCalledWith('msg-1')
            expect(await screen.findByText('a surviving comment')).toBeInTheDocument()
            expect(screen.queryByPlaceholderText('Write a comment…')).not.toBeInTheDocument()
        })
    })
})
