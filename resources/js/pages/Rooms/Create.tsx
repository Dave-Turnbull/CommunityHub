import { useState } from 'react'
import { Head, Link, router, useForm } from '@inertiajs/react'
import { RoomRail } from '@/components/layout/RoomRail'
import { AvatarUploadControl } from '@/components/ui/AvatarUploadControl'
import { createRoom, uploadAvatar } from '@/services/api'
import { describeApiError } from '@/services/errorMessages'
import type { SharedProps } from '@/types'

export default function RoomCreate({ auth, rooms }: SharedProps) {
    const { data, setData, errors, setError, clearErrors } = useForm({
        name: '',
    })

    const [iconFile, setIconFile] = useState<File | null>(null)
    const [iconPreviewUrl, setIconPreviewUrl] = useState<string | null>(null)
    const [submitting, setSubmitting] = useState(false)
    const [iconError, setIconError] = useState<string | null>(null)

    const onIconCropped = (file: File) => {
        if (iconPreviewUrl) URL.revokeObjectURL(iconPreviewUrl)
        setIconFile(file)
        setIconPreviewUrl(URL.createObjectURL(file))
    }

    const submit = async () => {
        if (!data.name.trim() || submitting) return

        setSubmitting(true)
        clearErrors()
        setIconError(null)
        try {
            const { room_id, redirect } = await createRoom(data.name.trim())

            if (iconFile) {
                try {
                    await uploadAvatar('room', room_id, iconFile)
                } catch (e) {
                    // The room exists either way — surface the icon failure
                    // but still navigate there; it can be retried from the
                    // room's own settings panel.
                    setIconError(describeApiError(e, 'The room icon'))
                }
            }

            router.visit(redirect)
        } catch (e) {
            if (e && typeof e === 'object' && 'response' in e) {
                const response = (e as { response?: { status?: number; data?: { errors?: Record<string, string[]> } } }).response
                const nameError = response?.data?.errors?.name?.[0]
                if (response?.status === 422 && nameError) {
                    setError('name', nameError)
                }
            }
        } finally {
            setSubmitting(false)
        }
    }

    return (
        <>
            <Head title="Create a Room" />

            <div className="flex flex-col h-screen">
                <RoomRail rooms={rooms} currentUserId={auth.user.id} />

                <main className="flex-1 min-h-0 grid place-items-center bg-primary px-4">
                    <div className="w-full max-w-md bg-second rounded-lg p-8 shadow-2xl">
                        <h1 className="text-2xl font-bold text-text-primary text-center mb-1">
                            Create a room
                        </h1>
                        <p className="text-sm text-text-muted text-center mb-6">
                            Give it a name and an optional icon. You can change these later.
                        </p>

                        <div className="space-y-4">
                            <div>
                                <label className="block text-xs font-semibold uppercase tracking-wide text-text-secondary mb-1.5">
                                    Room Name
                                </label>
                                <input
                                    aria-label="Room Name"
                                    value={data.name}
                                    onChange={(e) => setData('name', e.target.value)}
                                    onKeyDown={(e) => e.key === 'Enter' && submit()}
                                    className="w-full bg-third border border-sixth rounded px-3 py-2 text-sm text-text-primary placeholder:text-text-muted focus:outline-none focus:border-accent-primary transition-colors duration-100"
                                    autoFocus
                                />
                                {errors.name && (
                                    <p className="text-xs text-danger mt-1">{errors.name}</p>
                                )}
                            </div>

                            <div>
                                <label className="block text-xs font-semibold uppercase tracking-wide text-text-secondary mb-1.5">
                                    Icon <span className="text-text-muted normal-case">(optional)</span>
                                </label>
                                {/* No room id exists yet, so the control runs in deferred mode —
                                    it hands back the cropped file instead of uploading it; we
                                    upload it after the room is created, with the new room's id. */}
                                <div className="flex items-center gap-3">
                                    {iconPreviewUrl && (
                                        <img
                                            src={iconPreviewUrl}
                                            alt="Chosen room icon"
                                            className="w-10 h-10 rounded-full object-cover"
                                        />
                                    )}
                                    <AvatarUploadControl purpose="room" onCropped={onIconCropped} />
                                </div>
                                {iconError && <p className="text-xs text-danger mt-1">{iconError}</p>}
                            </div>

                            <button
                                onClick={submit}
                                disabled={submitting || !data.name.trim()}
                                className="w-full px-4 py-2 rounded bg-accent-primary hover:bg-accent-secondary text-inverse text-sm font-medium transition-colors duration-100 disabled:opacity-50 disabled:cursor-not-allowed"
                            >
                                {submitting ? 'Creating…' : 'Create Room'}
                            </button>

                            <Link
                                href="/"
                                className="block text-center text-sm text-text-muted hover:text-text-primary"
                            >
                                Cancel
                            </Link>
                        </div>
                    </div>
                </main>
            </div>
        </>
    )
}
