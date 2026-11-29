import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest'
import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { AvatarUploadControl } from '@/components/ui/AvatarUploadControl'
import { uploadAvatar } from '@/services/api'
import { cropAndExportAvatar } from '@/services/imageCompression'

vi.mock('@/services/api', () => ({
    uploadAvatar: vi.fn(),
}))

vi.mock('@/services/imageCompression', () => ({
    cropAndExportAvatar: vi.fn(),
}))

vi.mock('react-easy-crop', async () => {
    const React = await import('react')
    return {
        default: ({ onCropComplete }: { onCropComplete: (area: unknown, pixels: unknown) => void }) => {
            const fired = React.useRef(false)
            React.useEffect(() => {
                if (fired.current) return
                fired.current = true
                onCropComplete({ x: 0, y: 0, width: 100, height: 100 }, { x: 5, y: 5, width: 100, height: 100 })
            }, [])
            return <div data-testid="cropper" />
        },
    }
})

const selectFile = async (input: HTMLElement, file: File) => {
    await userEvent.upload(input, file, { applyAccept: false })
}

describe('AvatarUploadControl', () => {
    afterEach(() => {
        vi.clearAllMocks()
        if (!('createObjectURL' in URL)) return
    })

    beforeAll(() => {
        if (!URL.createObjectURL) URL.createObjectURL = vi.fn(() => 'blob:mock')
        if (!URL.revokeObjectURL) URL.revokeObjectURL = vi.fn()
        vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:mock')
        vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => {})
    })

    it('rejects a disallowed file type before opening the crop modal', async () => {
        render(<AvatarUploadControl purpose="user" targetId="user-1" onUploaded={vi.fn()} />)

        const input = screen.getByLabelText('Choose avatar image') as HTMLInputElement
        const file = new File(['data'], 'logo.svg', { type: 'image/svg+xml' })
        await selectFile(input, file)

        expect(await screen.findByText(/Choose a JPEG, PNG, WebP or GIF image\./)).toBeInTheDocument()
        expect(screen.queryByTestId('cropper')).not.toBeInTheDocument()
    })

    it('opens the crop modal for an accepted image and uploads the cropped export', async () => {
        const user = userEvent.setup()
        const exported = new File(['cropped'], 'photo.webp', { type: 'image/webp' })
        vi.mocked(cropAndExportAvatar).mockResolvedValue(exported)
        vi.mocked(uploadAvatar).mockResolvedValue('https://app.test/avatars/new-id')
        const onUploaded = vi.fn()

        render(<AvatarUploadControl purpose="room" targetId="room-1" onUploaded={onUploaded} />)

        const input = screen.getByLabelText('Choose avatar image') as HTMLInputElement
        const file = new File(['data'], 'icon.png', { type: 'image/png' })
        await selectFile(input, file)

        expect(await screen.findByTestId('cropper')).toBeInTheDocument()

        await user.click(screen.getByRole('button', { name: 'Save' }))

        await waitFor(() => expect(onUploaded).toHaveBeenCalledWith('https://app.test/avatars/new-id'))
        expect(cropAndExportAvatar).toHaveBeenCalledWith(file, { x: 5, y: 5, width: 100, height: 100 })
        expect(uploadAvatar).toHaveBeenCalledWith('room', 'room-1', exported)
        expect(screen.queryByTestId('cropper')).not.toBeInTheDocument()
    })

    it('surfaces an upload failure inside the crop modal and keeps it open', async () => {
        const user = userEvent.setup()
        vi.mocked(cropAndExportAvatar).mockResolvedValue(new File(['x'], 'a.webp', { type: 'image/webp' }))
        vi.mocked(uploadAvatar).mockRejectedValue(
            Object.assign(new Error('fail'), { isAxiosError: true, response: { status: 422, data: { message: 'Rejected.' } } })
        )

        render(<AvatarUploadControl purpose="user" targetId="user-1" onUploaded={vi.fn()} />)

        const input = screen.getByLabelText('Choose avatar image') as HTMLInputElement
        await selectFile(input, new File(['data'], 'icon.png', { type: 'image/png' }))
        await screen.findByTestId('cropper')

        await user.click(screen.getByRole('button', { name: 'Save' }))

        expect(await screen.findByText('Rejected.')).toBeInTheDocument()
        expect(screen.getByTestId('cropper')).toBeInTheDocument()
    })

    it('disables the trigger button when disabled is passed', () => {
        render(<AvatarUploadControl purpose="room" targetId="" onUploaded={vi.fn()} disabled />)

        expect(screen.getByRole('button', { name: /Upload image/ })).toBeDisabled()
    })

    it('renders a zoom slider in the crop modal, bounded 1-3', async () => {
        render(<AvatarUploadControl purpose="user" targetId="user-1" onUploaded={vi.fn()} />)

        const input = screen.getByLabelText('Choose avatar image') as HTMLInputElement
        await selectFile(input, new File(['data'], 'icon.png', { type: 'image/png' }))
        await screen.findByTestId('cropper')

        const slider = screen.getByLabelText('Zoom') as HTMLInputElement
        expect(slider).toHaveAttribute('type', 'range')
        expect(slider).toHaveAttribute('min', '1')
        expect(slider).toHaveAttribute('max', '3')
        expect(slider.value).toBe('1')
    })

    it('hands the cropped file back to the caller instead of uploading in deferred mode', async () => {
        const user = userEvent.setup()
        const exported = new File(['cropped'], 'icon.webp', { type: 'image/webp' })
        vi.mocked(cropAndExportAvatar).mockResolvedValue(exported)
        const onCropped = vi.fn()

        render(<AvatarUploadControl purpose="room" onCropped={onCropped} />)

        const input = screen.getByLabelText('Choose avatar image') as HTMLInputElement
        await selectFile(input, new File(['data'], 'icon.png', { type: 'image/png' }))
        await screen.findByTestId('cropper')

        await user.click(screen.getByRole('button', { name: 'Save' }))

        await waitFor(() => expect(onCropped).toHaveBeenCalledWith(exported))
        expect(uploadAvatar).not.toHaveBeenCalled()
        expect(screen.queryByTestId('cropper')).not.toBeInTheDocument()
    })
})
