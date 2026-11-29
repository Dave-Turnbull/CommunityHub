import { Link } from '@inertiajs/react'
import { clsx } from 'clsx'
import { Loader, Mic, PhoneOff, Volume2 } from 'lucide-react'
import { VoiceParticipantList } from '@/components/sidebar/VoiceParticipantList'
import { useVoiceChannel } from '@/hooks/useVoiceChannel'
import { useLayoutBreakpoints } from '@/hooks/useBreakpoint'
import { useUI } from '@/stores'
import type { Channel, User } from '@/types'

interface Props {
    channel: Channel
    active: boolean
    currentUser: User
}

/**
 * A voice channel's sidebar row, plus a live participant list — see
 * useVoiceChannel. Two ways to join: a hover icon button (single click,
 * toggles join/leave), or double-clicking anywhere on the row (join only —
 * see the onDoubleClick handler below for why it never leaves).
 */
export function VoiceChannelSidebarItem({ channel, active, currentUser }: Props) {
    const { participants, selfMuted, selfSpeaking, isActive, connectionState, join, leave } = useVoiceChannel(
        'channel', channel.id, currentUser, channel.voice_mode
    )
    const { leftSidebarInline } = useLayoutBreakpoints()
    const { setLeftSidebarOpen } = useUI()

    // Joining shows VoiceBar/the voice panel in the main pane, underneath a
    // drawer — close it. Leaving/muting only change in-sidebar state, so
    // they don't.
    const joinAndCloseDrawer = () => {
        if (!leftSidebarInline) setLeftSidebarOpen(false)
        void join()
    }

    // useVoiceChannel's `participants` deliberately excludes the current user (so
    // VoiceChannelPanel/VoiceBar can render "you" separately from the roster) — the
    // sidebar wants one flat list including self, so add it back in when connected.
    const listedParticipants = isActive
        ? [
            {
                userId: currentUser.id,
                displayName: `${currentUser.display_name} (you)`,
                avatarUrl: currentUser.avatar_url,
                muted: selfMuted,
                speaking: selfSpeaking,
            },
            ...participants,
        ]
        : participants

    return (
        <div className="group">
            <div
                onDoubleClick={(e) => {
                    e.preventDefault()
                    // Join only, never leave — a double-click is two clicks then a
                    // dblclick, and each of those clicks already navigates via the
                    // Link's normal href. Toggling on dblclick too would mean a
                    // double-click while already connected immediately leaves the
                    // call the moment you land back on its own page, which reads as
                    // the sidebar randomly kicking you out. Leaving still has its own
                    // explicit affordance — the hover button below.
                    if (!isActive) joinAndCloseDrawer()
                }}
                title={isActive ? undefined : 'Double-click to join voice'}
                className={clsx(
                    'flex items-center gap-2 px-2 py-1.5 rounded transition-colors duration-100',
                    active
                        ? 'bg-sixth text-text-primary'
                        : 'text-text-secondary hover:text-text-primary hover:bg-fifth',
                )}
            >
                <Link
                    href={`/channels/${channel.id}`}
                    className="flex items-center gap-2 flex-1 min-w-0 cursor-pointer"
                >
                    <Volume2 className="w-4 h-4 flex-shrink-0 text-text-muted" />
                    <span className="truncate">{channel.name}</span>
                </Link>

                <button
                    onClick={(e) => {
                        e.preventDefault()
                        e.stopPropagation()
                        if (isActive) {
                            leave()
                        } else {
                            joinAndCloseDrawer()
                        }
                    }}
                    title={isActive ? 'Leave voice' : 'Join voice'}
                    className={clsx(
                        'flex-shrink-0 leading-none transition-opacity duration-100',
                        isActive ? 'opacity-100 text-danger' : 'opacity-0 group-hover:opacity-100 text-text-muted hover:text-text-primary',
                    )}
                >
                    {isActive
                        ? <PhoneOff className="w-4 h-4" />
                        : connectionState === 'connecting'
                            ? <Loader className="w-4 h-4 animate-spin" />
                            : <Mic className="w-4 h-4" />}
                </button>
            </div>

            <VoiceParticipantList participants={listedParticipants} />
        </div>
    )
}
