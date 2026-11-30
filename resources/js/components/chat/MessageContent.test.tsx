import { describe, expect, it } from 'vitest'
import { render, screen } from '@testing-library/react'
import { MessageContent } from '@/components/chat/MessageContent'

const renderContent = (content: string) => render(<div data-testid="root"><MessageContent content={content} /></div>)

describe('MessageContent', () => {
    it('renders plain text unchanged, newlines included', () => {
        renderContent('hello\nworld')
        expect(screen.getByTestId('root').textContent).toBe('hello\nworld')
        expect(screen.getByTestId('root').children).toHaveLength(0)
    })

    it('renders an http(s) url as a safe new-tab anchor', () => {
        renderContent('go to https://example.com/a?b=1.')
        const a = screen.getByRole('link')
        expect(a).toHaveAttribute('href', 'https://example.com/a?b=1')
        expect(a).toHaveAttribute('target', '_blank')
        expect(a).toHaveAttribute('rel', 'noopener noreferrer')
        expect(a).toHaveTextContent('https://example.com/a?b=1')
        expect(screen.getByTestId('root').textContent).toBe('go to https://example.com/a?b=1.')
    })

    it.each(['javascript:alert(1)', 'data:text/html,hi', 'mailto:a@b.c', 'ftp://x.example/f', '//example.com'])(
        'renders %s without an anchor',
        (src) => {
            renderContent(src)
            expect(screen.queryByRole('link')).toBeNull()
            expect(screen.getByTestId('root').textContent).toBe(src)
        },
    )

    it('renders script tags as inert text', () => {
        const { container } = renderContent('<script>alert(1)</script><img src=x onerror=alert(1)>')
        expect(container.querySelector('script')).toBeNull()
        expect(container.querySelector('img')).toBeNull()
        expect(screen.getByTestId('root').textContent).toBe('<script>alert(1)</script><img src=x onerror=alert(1)>')
    })

    it('renders bold, italic and strikethrough', () => {
        const { container } = renderContent('**b** *i* _j_ ~~s~~')
        expect(container.querySelector('strong')).toHaveTextContent('b')
        expect(Array.from(container.querySelectorAll('em')).map((e) => e.textContent)).toEqual(['i', 'j'])
        expect(container.querySelector('del')).toHaveTextContent('s')
    })

    it('renders a link inside bold', () => {
        const { container } = renderContent('**see https://a.com/x**')
        const a = container.querySelector('strong a')
        expect(a).toHaveAttribute('href', 'https://a.com/x')
    })

    it('renders inline code literally', () => {
        const { container } = renderContent('run `**x** https://a.com` now')
        expect(container.querySelector('code')).toHaveTextContent('**x** https://a.com')
        expect(container.querySelector('strong')).toBeNull()
        expect(screen.queryByRole('link')).toBeNull()
    })

    it('renders a fenced block as pre > code with literal contents', () => {
        const { container } = renderContent('before\n```js\nconst a = **1**\n  https://a.com\n```\nafter')
        const pre = container.querySelector('pre')!
        expect(pre.querySelector('code')!.textContent).toBe('const a = **1**\n  https://a.com')
        expect(pre.textContent).not.toContain('js')
        expect(screen.queryByRole('link')).toBeNull()
        expect(screen.getByTestId('root').textContent).toBe('beforeconst a = **1**\n  https://a.comafter')
    })

    it('renders an unclosed fence as plain text', () => {
        const { container } = renderContent('```\nnot code')
        expect(container.querySelector('pre')).toBeNull()
        expect(screen.getByTestId('root').textContent).toBe('```\nnot code')
    })

    it('renders a quote with inline formatting inside', () => {
        const { container } = renderContent('> **quoted** https://a.com\nreply')
        const quote = container.querySelector('blockquote')!
        expect(quote.querySelector('strong')).toHaveTextContent('quoted')
        expect(quote.querySelector('a')).toHaveAttribute('href', 'https://a.com')
        expect(quote.textContent).not.toContain('>')
        expect(screen.getByTestId('root').textContent).toBe('quoted https://a.comreply')
    })

    it('renders nothing for empty content', () => {
        renderContent('')
        expect(screen.getByTestId('root').textContent).toBe('')
    })
})

describe('MessageContent mentions', () => {
    it('renders a resolved mention as a chip with the display name', () => {
        const { container } = render(
            <div data-testid="root">
                <MessageContent content="hey @dave" memberNames={{ dave: 'Dave T' }} />
            </div>,
        )
        const chip = container.querySelector('span')!
        expect(chip).toHaveTextContent('@Dave T')
        expect(chip.className).toContain('bg-accent-tertiary')
    })

    it('renders a stronger variant for a self-mention', () => {
        const { container } = render(
            <div data-testid="root">
                <MessageContent content="hey @dave" memberNames={{ dave: 'Dave T' }} selfUsername="dave" />
            </div>,
        )
        const chip = container.querySelector('span')!
        expect(chip.className).toContain('bg-accent-secondary')
    })

    it('renders an unresolved mention as plain text', () => {
        const { container } = render(
            <div data-testid="root">
                <MessageContent content="hey @ghost" memberNames={{ dave: 'Dave T' }} />
            </div>,
        )
        expect(screen.getByTestId('root').textContent).toBe('hey @ghost')
        expect(container.querySelector('span')).toBeNull()
    })

    it('renders a mention as plain text when no memberNames is given', () => {
        renderContent('hey @dave')
        expect(screen.getByTestId('root').textContent).toBe('hey @dave')
    })
})

describe('MessageContent custom emojis', () => {
    it('renders a resolved custom emoji as an img', () => {
        const { container } = render(
            <div data-testid="root">
                <MessageContent
                    content="nice :party_parrot:"
                    customEmojis={new Map([['party_parrot', 'https://example.com/pp.gif']])}
                />
            </div>,
        )
        const img = container.querySelector('img')!
        expect(img).toHaveAttribute('src', 'https://example.com/pp.gif')
        expect(img).toHaveAttribute('alt', ':party_parrot:')
        expect(img).toHaveAttribute('title', ':party_parrot:')
    })

    it('renders an unknown name as plain text even with a map present', () => {
        const { container } = render(
            <div data-testid="root">
                <MessageContent content="nice :ghost:" customEmojis={new Map([['party_parrot', 'https://example.com/pp.gif']])} />
            </div>,
        )
        expect(screen.getByTestId('root').textContent).toBe('nice :ghost:')
        expect(container.querySelector('img')).toBeNull()
    })

    it('renders as plain text when no customEmojis map is given', () => {
        renderContent('nice :party_parrot:')
        expect(screen.getByTestId('root').textContent).toBe('nice :party_parrot:')
    })
})

describe('MessageContent link auto-preview', () => {
    it('renders an inline image preview below a .gif link', () => {
        const { container } = renderContent('https://media.giphy.com/x.gif')
        expect(screen.getByRole('link')).toBeInTheDocument()
        const img = container.querySelector('img')!
        expect(img).toHaveAttribute('src', 'https://media.giphy.com/x.gif')
    })

    it('renders a muted looping video preview for an .mp4 link', () => {
        const { container } = renderContent('https://cdn.example.com/clip.mp4')
        const video = container.querySelector('video')! as HTMLVideoElement
        expect(video).toHaveAttribute('src', 'https://cdn.example.com/clip.mp4')
        expect(video.muted).toBe(true)
        expect(video).toHaveAttribute('loop')
    })

    it('ignores query/hash suffixes when checking the extension', () => {
        const { container } = renderContent('https://cdn.example.com/x.webp?a=1#frag')
        expect(container.querySelector('img')).not.toBeNull()
    })

    it('does not preview a non-media link', () => {
        const { container } = renderContent('https://example.com/page.html')
        expect(container.querySelector('img')).toBeNull()
        expect(container.querySelector('video')).toBeNull()
    })

    it('suppresses the preview (keeping the plain link) when showLinkPreviews is false', () => {
        const { container } = render(
            <div data-testid="root">
                <MessageContent content="https://media.giphy.com/x.gif" showLinkPreviews={false} />
            </div>,
        )
        expect(screen.getByRole('link')).toBeInTheDocument()
        expect(container.querySelector('img')).toBeNull()
    })

    it('previews a .gif link found inside bold text', () => {
        const { container } = renderContent('**https://media.giphy.com/x.gif**')
        expect(container.querySelector('img')).not.toBeNull()
    })
})
