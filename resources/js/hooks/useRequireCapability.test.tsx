import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { renderHook } from '@testing-library/react'
import type { ReactNode } from 'react'
import { ChannelCapabilityProvider, useRequireCapability } from '@/hooks/useRequireCapability'

function grant(capabilities: string[]) {
    return ({ children }: { children: ReactNode }) => (
        <ChannelCapabilityProvider capabilities={capabilities}>{children}</ChannelCapabilityProvider>
    )
}

describe('useRequireCapability', () => {
    // React logs a render error to the console before rethrowing it.
    beforeEach(() => {
        vi.spyOn(console, 'error').mockImplementation(() => {})
    })

    afterEach(() => {
        vi.restoreAllMocks()
    })

    it('passes when the capability is granted', () => {
        expect(() =>
            renderHook(() => useRequireCapability('text.read', 'useChat'), { wrapper: grant(['text.read']) }),
        ).not.toThrow()
    })

    it('throws, naming the hook, the missing capability and the granted list', () => {
        expect(() =>
            renderHook(() => useRequireCapability('text.read', 'useChat'), {
                wrapper: grant(['voice.join', 'vote.cast']),
            }),
        ).toThrow(
            'useChat() requires the "text.read" capability, which this channel type is not granted. Granted: voice.join, vote.cast.',
        )
    })

    it('says so when nothing at all is granted', () => {
        expect(() =>
            renderHook(() => useRequireCapability('text.read', 'useChat'), { wrapper: grant([]) }),
        ).toThrow('Granted: (none).')
    })

    it('is a no-op without a provider', () => {
        expect(() => renderHook(() => useRequireCapability('text.read', 'useChat'))).not.toThrow()
    })

    it('is a no-op for a null capability', () => {
        expect(() =>
            renderHook(() => useRequireCapability(null, 'useChat'), { wrapper: grant([]) }),
        ).not.toThrow()
    })
})
