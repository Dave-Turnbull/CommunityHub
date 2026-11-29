// Client-side compression applied before an image ever reaches uploadFile
// (see services/api.ts) — keeps upload size down without a server round trip.
// Fails open: any missing browser API, decode error, or a compressed result
// that isn't actually smaller falls back to returning the original file
// untouched, so a browser/format quirk never blocks the upload itself.

const MAX_DIMENSION = 1920
const JPEG_QUALITY = 0.82

// Recompressing already loses the point (nothing to gain) or actively
// breaks the file: GIF animation and SVG vector data don't survive a
// canvas round trip, and a small file is already cheap to upload as-is.
const SKIP_MIME_TYPES = new Set(['image/gif', 'image/svg+xml'])
const MIN_SIZE_TO_COMPRESS = 300 * 1024

// Re-encoded losslessly to preserve transparency (PNG) or passed through as
// their own format (JPEG/WebP, which already support a quality param);
// anything else (bmp, tiff, ...) is re-encoded as JPEG.
const LOSSLESS_TYPE = 'image/png'
const NATIVE_LOSSY_TYPES = new Set(['image/jpeg', 'image/webp'])

// Avatar crop/export — reuses the same canvas-based decode/draw/encode
// pipeline as compressImageFile above, but always runs (no size-skip, no
// mime-skip for gif) since the point here isn't "shrink if worth it", it's
// "produce exactly one square image of a known size" from a user-chosen
// crop rectangle. A GIF's animation doesn't survive this any more than it
// would compressImageFile's — the canvas draw only ever captures one frame,
// which is the intended "flatten to a static frame" behavior for avatars.
export const AVATAR_MAX_DIMENSION = 512
const AVATAR_QUALITY = 0.85
const AVATAR_MIME = 'image/webp'

export type CropArea = { x: number; y: number; width: number; height: number }

/**
 * Crops `file` to the pixel rectangle `crop` (in the image's natural
 * coordinates, as produced by react-easy-crop's onCropComplete), scales it
 * down to at most AVATAR_MAX_DIMENSION square, and re-encodes as webp.
 * Throws if the browser can't decode the file or canvas is unavailable —
 * callers surface that as an upload error rather than silently falling
 * back, unlike compressImageFile's fail-open behavior, since there's no
 * "upload the original" fallback that still satisfies "square, bounded
 * size" for an avatar.
 */
export async function cropAndExportAvatar(file: File, crop: CropArea): Promise<File> {
    const bitmap = await createImageBitmap(file)

    const size = Math.min(AVATAR_MAX_DIMENSION, Math.round(crop.width))

    const canvas = document.createElement('canvas')
    canvas.width = size
    canvas.height = size
    const ctx = canvas.getContext('2d')
    if (!ctx) throw new Error('Canvas is unavailable.')

    ctx.drawImage(
        bitmap,
        crop.x, crop.y, crop.width, crop.height,
        0, 0, size, size
    )
    bitmap.close()

    const blob = await new Promise<Blob | null>((resolve) =>
        canvas.toBlob(resolve, AVATAR_MIME, AVATAR_QUALITY)
    )
    if (!blob) throw new Error('Could not encode the cropped image.')

    const name = file.name.replace(/\.[^.]+$/, '') + '.webp'
    return new File([blob], name, { type: AVATAR_MIME, lastModified: Date.now() })
}

export async function compressImageFile(file: File): Promise<File> {
    if (!file.type.startsWith('image/') || SKIP_MIME_TYPES.has(file.type)) return file
    if (file.size <= MIN_SIZE_TO_COMPRESS) return file

    try {
        const bitmap = await createImageBitmap(file)
        const scale = Math.min(1, MAX_DIMENSION / Math.max(bitmap.width, bitmap.height))
        const width = Math.round(bitmap.width * scale)
        const height = Math.round(bitmap.height * scale)

        const canvas = document.createElement('canvas')
        canvas.width = width
        canvas.height = height
        const ctx = canvas.getContext('2d')
        if (!ctx) return file

        ctx.drawImage(bitmap, 0, 0, width, height)
        bitmap.close()

        const outputType = file.type === LOSSLESS_TYPE || NATIVE_LOSSY_TYPES.has(file.type)
            ? file.type
            : 'image/jpeg'

        const blob = await new Promise<Blob | null>((resolve) =>
            canvas.toBlob(resolve, outputType, JPEG_QUALITY)
        )
        if (!blob || blob.size >= file.size) return file

        return new File([blob], file.name, { type: outputType, lastModified: file.lastModified })
    } catch {
        return file
    }
}
