import { useRef, useState } from 'react'
import Cropper from 'react-easy-crop'
import type { Area } from 'react-easy-crop'
import 'react-easy-crop/react-easy-crop.css'
import { ImagePlus } from 'lucide-react'
import { uploadAvatar } from '@/services/api'
import type { AvatarPurpose } from '@/services/api'
import { cropAndExportAvatar } from '@/services/imageCompression'
import { describeApiError } from '@/services/errorMessages'

const ACCEPTED_MIME_TYPES = ['image/jpeg', 'image/png', 'image/webp', 'image/gif']

interface Props {
    purpose: AvatarPurpose
    /**
     * Omit together with `onUploaded` and pass `onCropped` instead for
     * "deferred" mode — see Rooms/Create.tsx, where no target exists yet to
     * upload to.
     */
    targetId?: string
    onUploaded?: (url: string) => void
    /**
     * Deferred mode: the control crops/exports the image but hands the
     * resulting file back to the caller instead of uploading it itself —
     * for a create form with no target id yet. Mutually exclusive with
     * `targetId`/`onUploaded`.
     */
    onCropped?: (file: File) => void
    /** Disabled when there's no target id yet (non-deferred usage). */
    disabled?: boolean
    className?: string
}

const MIN_ZOOM = 1
const MAX_ZOOM = 3
const ZOOM_STEP = 0.01

/**
 * Pick-an-image -> crop-to-square -> upload control, reusable across the
 * user profile avatar, a room's icon and a conversation's icon — see
 * docs/avatars.md. The only way any of those avatars/icons get set — there
 * is no plain-URL fallback. `onUploaded` is called with the resulting served
 * URL; see `onCropped` above for the one case (room creation) that can't
 * upload immediately.
 */
export function AvatarUploadControl({ purpose, targetId, onUploaded, onCropped, disabled, className }: Props) {
    const fileInputRef = useRef<HTMLInputElement>(null)
    const [pendingFile, setPendingFile] = useState<File | null>(null)
    const [imageSrc, setImageSrc] = useState<string | null>(null)
    const [crop, setCrop] = useState({ x: 0, y: 0 })
    const [zoom, setZoom] = useState(1)
    const [croppedArea, setCroppedArea] = useState<Area | null>(null)
    const [busy, setBusy] = useState(false)
    const [error, setError] = useState<string | null>(null)

    const reset = () => {
        if (imageSrc) URL.revokeObjectURL(imageSrc)
        setPendingFile(null)
        setImageSrc(null)
        setCrop({ x: 0, y: 0 })
        setZoom(1)
        setCroppedArea(null)
        setError(null)
    }

    const pickFile = () => fileInputRef.current?.click()

    const onFileSelected = (e: React.ChangeEvent<HTMLInputElement>) => {
        const file = e.target.files?.[0]
        e.target.value = ''
        if (!file) return

        if (!ACCEPTED_MIME_TYPES.includes(file.type)) {
            setError('Choose a JPEG, PNG, WebP or GIF image.')
            return
        }

        setPendingFile(file)
        setImageSrc(URL.createObjectURL(file))
        setError(null)
    }

    const confirmCrop = async () => {
        if (!pendingFile || !croppedArea) return

        setBusy(true)
        setError(null)
        try {
            const exported = await cropAndExportAvatar(pendingFile, croppedArea)

            if (onCropped) {
                onCropped(exported)
            } else if (targetId && onUploaded) {
                const url = await uploadAvatar(purpose, targetId, exported)
                onUploaded(url)
            }

            reset()
        } catch (e) {
            setError(describeApiError(e, 'The avatar'))
        } finally {
            setBusy(false)
        }
    }

    return (
        <div className={className}>
            <input
                ref={fileInputRef}
                type="file"
                aria-label="Choose avatar image"
                accept={ACCEPTED_MIME_TYPES.join(',')}
                className="hidden"
                onChange={onFileSelected}
            />

            <button
                type="button"
                onClick={pickFile}
                disabled={disabled}
                className="flex items-center gap-1.5 px-3 py-2 rounded bg-fifth hover:bg-sixth text-text-secondary text-sm font-medium transition-colors duration-100 disabled:opacity-50 disabled:cursor-not-allowed"
            >
                <ImagePlus className="w-4 h-4" />
                Upload image
            </button>

            {error && !imageSrc && <p className="text-xs text-danger mt-1.5">{error}</p>}

            {imageSrc && (
                <div
                    className="fixed inset-0 bg-black/60 flex items-center justify-center z-50"
                    onClick={() => !busy && reset()}
                >
                    <div
                        className="w-full max-w-sm bg-second rounded-lg p-6 shadow-2xl"
                        onClick={(e) => e.stopPropagation()}
                    >
                        <h2 className="text-lg font-semibold text-text-primary mb-3">Crop image</h2>

                        <div className="relative w-full h-64 bg-third rounded overflow-hidden">
                            <Cropper
                                image={imageSrc}
                                crop={crop}
                                zoom={zoom}
                                minZoom={MIN_ZOOM}
                                maxZoom={MAX_ZOOM}
                                aspect={1}
                                cropShape="round"
                                onCropChange={setCrop}
                                onZoomChange={setZoom}
                                onCropComplete={(_area, areaPixels) => setCroppedArea(areaPixels)}
                            />
                        </div>

                        <input
                            type="range"
                            aria-label="Zoom"
                            min={MIN_ZOOM}
                            max={MAX_ZOOM}
                            step={ZOOM_STEP}
                            value={zoom}
                            onChange={(e) => setZoom(Number(e.target.value))}
                            className="w-full mt-3 accent-accent-primary"
                        />

                        {error && <p className="text-xs text-danger mt-3">{error}</p>}

                        <div className="flex gap-2 mt-5">
                            <button
                                type="button"
                                onClick={reset}
                                disabled={busy}
                                className="flex-1 px-4 py-2 rounded bg-fifth hover:bg-sixth text-text-secondary text-sm font-medium transition-colors duration-100 disabled:opacity-50"
                            >
                                Cancel
                            </button>
                            <button
                                type="button"
                                onClick={confirmCrop}
                                disabled={busy || !croppedArea}
                                className="flex-1 px-4 py-2 rounded bg-accent-primary hover:bg-accent-secondary text-inverse text-sm font-medium transition-colors duration-100 disabled:opacity-50"
                            >
                                {busy ? 'Uploading…' : 'Save'}
                            </button>
                        </div>
                    </div>
                </div>
            )}
        </div>
    )
}
