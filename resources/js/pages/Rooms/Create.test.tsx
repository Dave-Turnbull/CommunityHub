import { forwardRef, useState } from 'react'
import type { ReactNode } from 'react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import RoomCreate from '@/pages/Rooms/Create'
import { router } from '@inertiajs/react'
import { createRoom, uploadAvatar } from '@/services/api'
import { cropAndExportAvatar } from '@/services/imageCompression'
import type { SharedProps } from '@/types'

vi.mock('@inertiajs/react', () => ({
    Head: () => null,
    Link: forwardRef<HTMLAnchorElement, { href: string; className?: string; children: ReactNode }>(
        ({ href, className, children }, ref) => <a href={href} className={className} ref={ref}>{children}</a>
    ),
    router: { visit: vi.fn() },
    useForm: (initial: Record<string, unknown>) => {
        const [data, setDataState] = useState(initial)
        const [errors, setErrorsState] = useState<Record<string, string>>({})
        return {
            data,
            setData: (key: string, value: unknown) => setDataState((d: Record<string, unknown>) => ({ ...d, [key]: value })),
            errors,
            setError: (key: string, value: string) => setErrorsState((e: Record<string, string>) => ({ ...e, [key]: value })),
            clearErrors: () => setErrorsState({}),
        }
    },
}))

vi.mock('@/components/layout/RoomRail', () => ({ RoomRail: () => null }))

vi.mock('@/services/api', () => ({
    createRoom: vi.fn(),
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

const props = {
    appName: 'CommunityHub',
    auth: { user: { id: 'user-1', username: 'alice', display_name: 'Alice', avatar_url: null, status: 'online' } },
    rooms: [],
} as unknown as SharedProps

describe('Rooms/Create', () => {
    afterEach(() => {
        vi.clearAllMocks()
        if (!URL.createObjectURL) URL.createObjectURL = vi.fn(() => 'blob:mock')
        if (!URL.revokeObjectURL) URL.revokeObjectURL = vi.fn()
    })

    it('creates the room, then navigates to the redirect target when no icon was chosen', async () => {
        const user = userEvent.setup()
        vi.mocked(createRoom).mockResolvedValue({ room_id: 'room-1', redirect: '/channels/chan-1' })
        render(<RoomCreate {...props} />)

        await user.type(screen.getByLabelText('Room Name'), 'My Room')
        await user.click(screen.getByRole('button', { name: 'Create Room' }))

        await waitFor(() => expect(createRoom).toHaveBeenCalledWith('My Room'))
        expect(uploadAvatar).not.toHaveBeenCalled()
        await waitFor(() => expect(router.visit).toHaveBeenCalledWith('/channels/chan-1'))
    })

    it('uploads a chosen icon with the new room id, then navigates', async () => {
        const user = userEvent.setup()
        const exported = new File(['cropped'], 'icon.webp', { type: 'image/webp' })
        vi.mocked(cropAndExportAvatar).mockResolvedValue(exported)
        vi.mocked(createRoom).mockResolvedValue({ room_id: 'room-1', redirect: '/channels/chan-1' })
        vi.mocked(uploadAvatar).mockResolvedValue('https://app.test/avatars/new-id')
        render(<RoomCreate {...props} />)

        await user.type(screen.getByLabelText('Room Name'), 'My Room')

        const fileInput = screen.getByLabelText('Choose avatar image') as HTMLInputElement
        await userEvent.upload(fileInput, new File(['data'], 'icon.png', { type: 'image/png' }), { applyAccept: false })
        await screen.findByTestId('cropper')
        await user.click(screen.getByRole('button', { name: 'Save' }))

        await user.click(screen.getByRole('button', { name: 'Create Room' }))

        await waitFor(() => expect(uploadAvatar).toHaveBeenCalledWith('room', 'room-1', exported))
        await waitFor(() => expect(router.visit).toHaveBeenCalledWith('/channels/chan-1'))
    })

    it('still navigates to the new room when the icon upload fails, and surfaces the error', async () => {
        const user = userEvent.setup()
        const exported = new File(['cropped'], 'icon.webp', { type: 'image/webp' })
        vi.mocked(cropAndExportAvatar).mockResolvedValue(exported)
        vi.mocked(createRoom).mockResolvedValue({ room_id: 'room-1', redirect: '/channels/chan-1' })
        vi.mocked(uploadAvatar).mockRejectedValue(
            Object.assign(new Error('fail'), { isAxiosError: true, response: { status: 422, data: { message: 'Rejected.' } } })
        )
        render(<RoomCreate {...props} />)

        await user.type(screen.getByLabelText('Room Name'), 'My Room')

        const fileInput = screen.getByLabelText('Choose avatar image') as HTMLInputElement
        await userEvent.upload(fileInput, new File(['data'], 'icon.png', { type: 'image/png' }), { applyAccept: false })
        await screen.findByTestId('cropper')
        await user.click(screen.getByRole('button', { name: 'Save' }))

        await user.click(screen.getByRole('button', { name: 'Create Room' }))

        expect(await screen.findByText('Rejected.')).toBeInTheDocument()
        await waitFor(() => expect(router.visit).toHaveBeenCalledWith('/channels/chan-1'))
    })

    it('disables the submit button while the name is blank', () => {
        render(<RoomCreate {...props} />)

        expect(screen.getByRole('button', { name: 'Create Room' })).toBeDisabled()
    })
})
