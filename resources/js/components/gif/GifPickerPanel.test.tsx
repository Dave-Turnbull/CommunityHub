import { describe, expect, it, vi, beforeEach } from 'vitest'
import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import GifPickerPanel from '@/components/gif/GifPickerPanel'
import * as api from '@/services/api'

vi.mock('@/services/api')

const mockedApi = api as unknown as {
    fetchGifProviders: ReturnType<typeof vi.fn>
    fetchTrendingGifs: ReturnType<typeof vi.fn>
    searchGifs: ReturnType<typeof vi.fn>
    sendGif: ReturnType<typeof vi.fn>
}

const giphyProvider = { key: 'giphy', display_name: 'GIPHY', available: true }
const klipyProvider = { key: 'klipy', display_name: 'Klipy', available: true }

const gifItem = {
    id: 'g1',
    title: 'A gif',
    preview_url: 'https://media.giphy.com/preview.webp',
    full_url: 'https://media.giphy.com/full.gif',
    width: 480,
    height: 270,
}

beforeEach(() => {
    vi.resetAllMocks()
    mockedApi.fetchGifProviders.mockResolvedValue([giphyProvider])
    mockedApi.fetchTrendingGifs.mockResolvedValue({ items: [gifItem], next_cursor: null })
    mockedApi.searchGifs.mockResolvedValue({ items: [gifItem], next_cursor: null })
    mockedApi.sendGif.mockResolvedValue({ id: 'att1', url: '/attachments/att1', filename: 'gif.gif', mime_type: 'image/gif', size_bytes: 1, width: 480, height: 270 })
})

describe('GifPickerPanel', () => {
    it('loads trending GIFs for the first available provider on mount', async () => {
        render(<GifPickerPanel onPicked={vi.fn()} />)

        await waitFor(() => expect(mockedApi.fetchTrendingGifs).toHaveBeenCalledWith('giphy', null))
        expect(await screen.findByAltText('A gif')).toBeInTheDocument()
    })

    it('shows the GIPHY attribution line only for the giphy provider', async () => {
        render(<GifPickerPanel onPicked={vi.fn()} />)

        expect(await screen.findByText('Powered by GIPHY')).toBeInTheDocument()
    })

    it('hides the provider switcher when only one provider is available', async () => {
        render(<GifPickerPanel onPicked={vi.fn()} />)
        await screen.findByAltText('A gif')

        expect(screen.queryByText('GIPHY')).not.toBeInTheDocument()
    })

    it('shows provider tabs when more than one provider is available', async () => {
        mockedApi.fetchGifProviders.mockResolvedValue([giphyProvider, klipyProvider])

        render(<GifPickerPanel onPicked={vi.fn()} />)

        expect(await screen.findByText('GIPHY')).toBeInTheDocument()
        expect(screen.getByText('Klipy')).toBeInTheDocument()
    })

    it('debounced-searches as the user types a query', async () => {
        render(<GifPickerPanel onPicked={vi.fn()} />)
        await screen.findByAltText('A gif')
        mockedApi.searchGifs.mockClear()

        await userEvent.type(screen.getByPlaceholderText('Search GIFs…'), 'cat')

        await waitFor(() => expect(mockedApi.searchGifs).toHaveBeenCalledWith('giphy', 'cat', null))
    })

    it('sends the chosen GIF and reports it via onPicked', async () => {
        const onPicked = vi.fn()
        render(<GifPickerPanel onPicked={onPicked} />)

        const gif = await screen.findByAltText('A gif')
        await userEvent.click(gif.closest('button')!)

        await waitFor(() => expect(onPicked).toHaveBeenCalledWith(expect.objectContaining({ id: 'att1' })))
        expect(mockedApi.sendGif).toHaveBeenCalledWith('giphy', gifItem.full_url, gifItem.title)
    })

    it('calls onError when providers fail to load', async () => {
        mockedApi.fetchGifProviders.mockRejectedValue(new Error('network'))
        const onError = vi.fn()

        render(<GifPickerPanel onPicked={vi.fn()} onError={onError} />)

        await waitFor(() => expect(onError).toHaveBeenCalledWith("Couldn't load GIF providers."))
    })

    it('shows an empty state when no providers are available', async () => {
        mockedApi.fetchGifProviders.mockResolvedValue([])

        render(<GifPickerPanel onPicked={vi.fn()} />)

        expect(await screen.findByText('No GIF providers are available.')).toBeInTheDocument()
    })
})
