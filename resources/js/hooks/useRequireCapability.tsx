import { createContext, useContext } from 'react'
import type { ReactNode } from 'react'

const ChannelCapabilityContext = createContext<string[] | null>(null)

export function ChannelCapabilityProvider({ capabilities, children }: { capabilities: string[]; children: ReactNode }) {
    return <ChannelCapabilityContext.Provider value={capabilities}>{children}</ChannelCapabilityContext.Provider>
}

/**
 * A programmer-error catcher, not a security control — the backend's
 * hasCapability() checks are the only boundary. Without a provider above it is
 * a no-op, because some hook consumers (the voice sidebar rows) live outside
 * any one entity's content. Pass null when the caller isn't using the
 * capability.
 */
export function useRequireCapability(capability: string | null, hookName: string): void {
    const granted = useContext(ChannelCapabilityContext)

    if (granted === null || capability === null || granted.includes(capability)) return

    throw new Error(
        `${hookName}() requires the "${capability}" capability, which this channel type is not granted. ` +
        `Granted: ${granted.length > 0 ? granted.join(', ') : '(none)'}.`,
    )
}
