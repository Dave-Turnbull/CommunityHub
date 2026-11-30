import { beforeEach, describe, expect, it, vi } from 'vitest'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { FeedChannelContent } from '@/components/chat/FeedChannelContent'
import { useMessages } from '@/stores'
import type { Channel, Message, User } from '@/types'

vi.mock('@/services/echo', () => ({
    subscribe: vi.fn(() => vi.fn()),
}))

vi.mock('@/services/api', () => ({
    fetchChannelMessages: vi.fn(),
    fetchTopPosts: vi.fn(),
    fetchComments: vi.fn(),
    sendComment: vi.fn(),
}))

vi.mock('@inertiajs/react', () => ({
    usePage: () => ({ props: { maxUploadSizeBytes: 5 * 1024 * 1024 } }),
}))

vi.mock('@/components/emoji/EmojiPicker', () => ({
    EmojiPicker: () => null,
}))

vi.mock('@/components/messages/VoteControl', () => ({
    VoteControl: () => <span aria-label="Upvote" />,
}))

import * as api from '@/services/api'

const viewer = { id: 'user-1', username: 'alice', display_name: 'Alice', avatar_url: null } as unknown as User
const channel = { id: 'chan-1', type: 'feed' } as unknown as Channel

const post: Message = {
    id: 'post-1',
    channel_id: 'chan-1',
    conversation_id: null,
    parent_message_id: null,
    root_message_id: null,
    depth: 0,
    author_id: 'user-2',
    title: null,
    content: 'Just had the best coffee ☕',
    type: 'text',
    is_edited: false,
    is_pinned: false,
    reply_to_id: null,
    created_at: '2026-01-01T00:00:00Z',
    author: { id: 'user-2', username: 'bob', display_name: 'Bob', avatar_url: null },
} as unknown as Message

describe('FeedChannelContent', () => {
    beforeEach(() => {
        useMessages.setState({ messages: {}, windows: {}, typing: {} } as any)
        vi.mocked(api.fetchChannelMessages).mockResolvedValue({
            data: [post], has_older: false, older_cursor: null, has_newer: false, newer_cursor: null,
        } as any)
        vi.mocked(api.fetchComments).mockResolvedValue({
            data: [], has_older: false, older_cursor: null, has_newer: false, newer_cursor: null,
        } as any)
    })

    it('renders a full post card with body, author, and no title field', async () => {
        render(<FeedChannelContent channel={channel} currentUser={viewer} />)

        expect(await screen.findByText('Just had the best coffee ☕')).toBeInTheDocument()
        expect(screen.getByText('Bob')).toBeInTheDocument()
        expect(screen.getAllByLabelText('Upvote')).toHaveLength(1)
    })

    it('composer has no title field, just a body + attachment input', async () => {
        render(<FeedChannelContent channel={channel} currentUser={viewer} />)

        await userEvent.click(screen.getByText('+ New post'))

        expect(screen.getByPlaceholderText("What's happening?")).toBeInTheDocument()
        expect(screen.queryByPlaceholderText(/title/i)).not.toBeInTheDocument()
        expect(screen.getByLabelText('Attach a file')).toBeInTheDocument()
    })

    it('renders attachments inline on the card, not as a thumbnail/count summary', async () => {
        const withImage = {
            ...post,
            attachments: [
                { id: 'a1', url: 'https://example.com/a1.png', filename: 'a1.png', mime_type: 'image/png', size_bytes: 1, width: 10, height: 10 },
            ],
        } as unknown as Message
        vi.mocked(api.fetchChannelMessages).mockResolvedValue({
            data: [withImage], has_older: false, older_cursor: null, has_newer: false, newer_cursor: null,
        } as any)

        render(<FeedChannelContent channel={channel} currentUser={viewer} />)

        const img = await screen.findByAltText('a1.png')
        expect(img).toHaveAttribute('src', 'https://example.com/a1.png')
        expect(img.tagName).toBe('IMG')
        expect(screen.queryByText(/attachment/i)).not.toBeInTheDocument()
    })

    it('expands comments inline under the card as a flat thread, with no detail page', async () => {
        vi.mocked(api.fetchComments).mockResolvedValue({
            data: [{ ...post, id: 'c1', parent_message_id: 'post-1', depth: 1, content: 'nice!' }],
            has_older: false, older_cursor: null, has_newer: false, newer_cursor: null,
        } as any)

        render(<FeedChannelContent channel={channel} currentUser={viewer} />)

        await userEvent.click(await screen.findByText('No comments yet'))

        expect(await screen.findByText('nice!')).toBeInTheDocument()
        expect(screen.getByText('Just had the best coffee ☕')).toBeInTheDocument()
    })

    describe('a tombstoned post', () => {
        const tombstone = {
            ...post, content: null, title: null, is_tombstoned: true, comment_count: 1,
        } as unknown as Message

        beforeEach(() => {
            vi.mocked(api.fetchChannelMessages).mockResolvedValue({
                data: [tombstone], has_older: false, older_cursor: null, has_newer: false, newer_cursor: null,
            } as any)
            vi.mocked(api.fetchComments).mockResolvedValue({
                data: [{ ...post, id: 'c1', parent_message_id: 'post-1', depth: 1, content: 'a surviving comment' }],
                has_older: false, older_cursor: null, has_newer: false, newer_cursor: null,
            } as any)
        })

        it('shows the placeholder, no vote control, and comments still expand', async () => {
            render(<FeedChannelContent channel={channel} currentUser={viewer} />)

            expect(await screen.findByText('[deleted]')).toBeInTheDocument()
            expect(screen.queryByLabelText('Upvote')).not.toBeInTheDocument()

            await userEvent.click(screen.getByText('1 comment'))

            expect(await screen.findByText('a surviving comment')).toBeInTheDocument()
            expect(screen.queryByPlaceholderText('Write a comment…')).not.toBeInTheDocument()
        })
    })
})
