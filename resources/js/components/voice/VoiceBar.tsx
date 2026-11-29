import { clsx } from 'clsx'
import { Mic } from 'lucide-react'
import { Avatar } from '@/components/ui/Avatar'
import { ParticipantVolumeControl } from '@/components/voice/ParticipantVolumeControl'
import { useVoiceChannel } from '@/hooks/useVoiceChannel'
import type { Conversation, User } from '@/types'

interface Props {
    conversation: Conversation
    currentUser: User
}

/**
 * A persistent bar above the message thread — every dm/group Conversation
 * always has voice available (not an optional add-on), so this always
 * renders, layered above MessageList/MessageInput without touching either.
 */
export function VoiceBar({ conversation, currentUser }: Props) {
    const { participants, selfMuted, selfSpeaking, deafened, connectionState, isActive, join, leave, toggleMute, toggleDeafen } =
        useVoiceChannel('conversation', conversation.id, currentUser, conversation.voice_mode)

    return (
        <div className="flex flex-wrap items-center gap-3 px-4 py-2 border-b border-third bg-second flex-shrink-0">
            {isActive ? (
                <>
                    <div className="flex -space-x-2 flex-shrink-0">
                        <Avatar user={currentUser} size="sm" className={clsx('rounded-full', selfSpeaking && 'ring-2 ring-success')} />
                        {participants.map((p) => (
                            <ParticipantVolumeControl key={p.userId} participant={p} size="sm" />
                        ))}
                    </div>

                    <span className="text-xs text-text-muted flex-shrink-0">
                        {connectionState === 'connecting' ? 'Connecting…' : `${participants.length + 1} in call`}
                    </span>

                    <button
                        onClick={toggleMute}
                        className="ml-auto rounded bg-fifth hover:bg-sixth px-3 py-1 text-xs font-medium text-text-primary transition-colors duration-100"
                    >
                        {selfMuted ? 'Unmute' : 'Mute'}
                    </button>
                    <button
                        onClick={toggleDeafen}
                        className="rounded bg-fifth hover:bg-sixth px-3 py-1 text-xs font-medium text-text-primary transition-colors duration-100"
                    >
                        {deafened ? 'Undeafen' : 'Deafen'}
                    </button>
                    <button
                        onClick={leave}
                        className="rounded bg-danger hover:opacity-90 px-3 py-1 text-xs font-medium text-inverse transition-opacity duration-100"
                    >
                        Leave
                    </button>
                </>
            ) : (
                <button
                    onClick={join}
                    className="rounded bg-accent-primary hover:bg-accent-secondary px-3 py-1 text-xs font-medium text-inverse transition-colors duration-100"
                >
                    <Mic className="inline-block mr-1.5 w-4 h-4" />
                    Join Voice
                </button>
            )}
        </div>
    )
}
