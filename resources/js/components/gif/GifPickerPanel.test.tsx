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
    fetchGifFavorites: ReturnType<typeof vi.fn>
    addGifFavorite: ReturnType<typeof vi.fn>
    removeGifFavorite: ReturnType<typeof vi.fn>
    sendGifFavorite: ReturnType<typeof vi.fn>
    fetchGifCustomUrls: ReturnType<typeof vi.fn>
    addGifCustomUrl: ReturnType<typeof vi.fn>
    removeGifCustomUrl: ReturnType<typeof vi.fn>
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

const favorite = {
    id: 'fav1',
    url: '/gif-favorites/fav1',
    mime_type: 'image/gif',
    width: 480,
    height: 270,
    source_url: 'https://media.giphy.com/saved.gif',
    source_provider: 'giphy',
    title: 'Saved GIF',
}

const customUrl = {
    id: 'c1',
    url: 'https://example.com/custom.gif',
    position: 1,
}

beforeEach(() => {
    vi.resetAllMocks()
    mockedApi.fetchGifProviders.mockResolvedValue([giphyProvider])
    mockedApi.fetchTrendingGifs.mockResolvedValue({ items: [gifItem], next_cursor: null })
    mockedApi.searchGifs.mockResolvedValue({ items: [gifItem], next_cursor: null })
    mockedApi.sendGif.mockResolvedValue({ id: 'att1', url: '/attachments/att1', filename: 'gif.gif', mime_type: 'image/gif', size_bytes: 1, width: 480, height: 270 })
    mockedApi.fetchGifFavorites.mockResolvedValue([])
    mockedApi.addGifFavorite.mockResolvedValue(favorite)
    mockedApi.removeGifFavorite.mockResolvedValue(undefined)
    mockedApi.sendGifFavorite.mockResolvedValue({ id: 'att2', url: '/attachments/att2', filename: 'fav.gif', mime_type: 'image/gif', size_bytes: 1, width: 480, height: 270 })
    mockedApi.fetchGifCustomUrls.mockResolvedValue([])
    mockedApi.addGifCustomUrl.mockResolvedValue(customUrl)
    mockedApi.removeGifCustomUrl.mockResolvedValue(undefined)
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

    it('always shows the Favorites/Custom tabs alongside a single provider tab', async () => {
        render(<GifPickerPanel onPicked={vi.fn()} />)
        await screen.findByAltText('A gif')

        expect(screen.getByText('GIPHY')).toBeInTheDocument()
        expect(screen.getByText('Favorites')).toBeInTheDocument()
        expect(screen.getByText('Custom')).toBeInTheDocument()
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

    it('lands on the Favorites tab when no providers are available', async () => {
        mockedApi.fetchGifProviders.mockResolvedValue([])

        render(<GifPickerPanel onPicked={vi.fn()} />)

        expect(await screen.findByText('No saved favorites yet.')).toBeInTheDocument()
    })

    it('toggles a provider result as a favorite via the star button', async () => {
        render(<GifPickerPanel onPicked={vi.fn()} />)
        await screen.findByAltText('A gif')

        await userEvent.click(screen.getByLabelText('Add favorite'))

        await waitFor(() => expect(mockedApi.addGifFavorite).toHaveBeenCalledWith(gifItem.full_url, 'giphy', gifItem.title))
    })

    it('shows saved favorites and sends one on click', async () => {
        mockedApi.fetchGifFavorites.mockResolvedValue([favorite])
        const onPicked = vi.fn()

        render(<GifPickerPanel onPicked={onPicked} />)
        await userEvent.click(await screen.findByText('Favorites'))

        const tile = await screen.findByAltText('Saved GIF')
        await userEvent.click(tile.closest('button')!)

        await waitFor(() => expect(mockedApi.sendGifFavorite).toHaveBeenCalledWith('fav1'))
        await waitFor(() => expect(onPicked).toHaveBeenCalledWith(expect.objectContaining({ id: 'att2' })))
    })

    it('removes a favorite from the Favorites tab', async () => {
        mockedApi.fetchGifFavorites.mockResolvedValue([favorite])

        render(<GifPickerPanel onPicked={vi.fn()} />)
        await userEvent.click(await screen.findByText('Favorites'))
        await screen.findByAltText('Saved GIF')

        await userEvent.click(screen.getByLabelText('Remove favorite'))

        await waitFor(() => expect(mockedApi.removeGifFavorite).toHaveBeenCalledWith('fav1'))
    })

    it('adds a custom GIF URL and renders it in the Custom tab', async () => {
        render(<GifPickerPanel onPicked={vi.fn()} />)
        await userEvent.click(await screen.findByText('Custom'))

        await userEvent.type(screen.getByPlaceholderText('Add a GIF URL…'), 'https://example.com/custom.gif')
        await userEvent.click(screen.getByText('Add'))

        await waitFor(() => expect(mockedApi.addGifCustomUrl).toHaveBeenCalledWith('https://example.com/custom.gif'))
        expect(await screen.findByAltText('Custom GIF')).toBeInTheDocument()
    })

    it('clicking a custom tile inserts its raw URL rather than attaching it', async () => {
        mockedApi.fetchGifCustomUrls.mockResolvedValue([customUrl])
        const onInsertText = vi.fn()
        const onPicked = vi.fn()

        render(<GifPickerPanel onPicked={onPicked} onInsertText={onInsertText} />)
        await userEvent.click(await screen.findByText('Custom'))

        const tile = await screen.findByAltText('Custom GIF')
        await userEvent.click(tile.closest('button')!)

        expect(onInsertText).toHaveBeenCalledWith(customUrl.url)
        expect(onPicked).not.toHaveBeenCalled()
    })

    it('removes a custom URL entry', async () => {
        mockedApi.fetchGifCustomUrls.mockResolvedValue([customUrl])

        render(<GifPickerPanel onPicked={vi.fn()} />)
        await userEvent.click(await screen.findByText('Custom'))
        await screen.findByAltText('Custom GIF')

        await userEvent.click(screen.getByLabelText('Remove custom URL'))

        await waitFor(() => expect(mockedApi.removeGifCustomUrl).toHaveBeenCalledWith('c1'))
    })

    it('surfaces a save error inline rather than via onError', async () => {
        mockedApi.addGifFavorite.mockRejectedValue({ response: { status: 422, data: { message: 'You have reached the limit of saved GIF favorites.' } } })
        const onError = vi.fn()

        render(<GifPickerPanel onPicked={vi.fn()} onError={onError} />)
        await screen.findByAltText('A gif')

        await userEvent.click(screen.getByLabelText('Add favorite'))

        expect(await screen.findByText('You have reached the limit of saved GIF favorites.')).toBeInTheDocument()
        expect(onError).not.toHaveBeenCalled()
    })

    it('shows the generic fallback and console-errors the detail for a non-422 failure', async () => {
        const consoleError = vi.spyOn(console, 'error').mockImplementation(() => {})
        const serverError = { response: { status: 500, data: { message: 'Passing the "curl" request option to the stream handler is not supported.' } } }
        mockedApi.addGifFavorite.mockRejectedValue(serverError)

        render(<GifPickerPanel onPicked={vi.fn()} />)
        await screen.findByAltText('A gif')

        await userEvent.click(screen.getByLabelText('Add favorite'))

        expect(await screen.findByText("Couldn't save that favorite.")).toBeInTheDocument()
        expect(screen.queryByText(/stream handler/)).not.toBeInTheDocument()
        expect(consoleError).toHaveBeenCalledWith(serverError)
        consoleError.mockRestore()
    })
})
