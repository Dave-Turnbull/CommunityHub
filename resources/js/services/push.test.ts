import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import * as api from '@/services/api'
import {
    base64UrlToUint8Array,
    disablePushOnThisDevice,
    enablePushOnThisDevice,
    isPushEnabledOnThisDevice,
    isPushSupported,
} from '@/services/push'

vi.mock('@/services/api', () => ({
    createPushSubscription: vi.fn(),
    deletePushSubscription: vi.fn(),
}))

describe('base64UrlToUint8Array', () => {
    it('decodes a base64url string with no padding needed', () => {
        // "test" -> base64 "dGVzdA==" -> base64url "dGVzdA" (no padding)
        const result = base64UrlToUint8Array('dGVzdA')
        expect(String.fromCharCode(...result)).toBe('test')
    })

    it('decodes a base64url string that needs padding restored', () => {
        // "fo" -> base64 "Zm8=" -> base64url "Zm8"
        const result = base64UrlToUint8Array('Zm8')
        expect(String.fromCharCode(...result)).toBe('fo')
    })

    it('replaces URL-safe characters before decoding', () => {
        // Construct a string containing both - and _ and confirm it round-trips
        // against the equivalent standard base64.
        const standard = btoa('>>>???')
        const urlSafe = standard.replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')

        const result = base64UrlToUint8Array(urlSafe)
        expect(String.fromCharCode(...result)).toBe('>>>???')
    })
})

describe('isPushSupported', () => {
    const originalServiceWorker = (navigator as unknown as { serviceWorker?: unknown }).serviceWorker
    const originalPushManager = (window as unknown as { PushManager?: unknown }).PushManager

    afterEach(() => {
        Object.defineProperty(navigator, 'serviceWorker', { value: originalServiceWorker, configurable: true })
        Object.defineProperty(window, 'PushManager', { value: originalPushManager, configurable: true })
    })

    it('is false when serviceWorker is unsupported', () => {
        // `in` checks property existence, not truthiness — a real
        // unsupported browser has no such property at all, so the test has
        // to delete it rather than set it to undefined.
        delete (navigator as unknown as { serviceWorker?: unknown }).serviceWorker
        Object.defineProperty(window, 'PushManager', { value: function () {}, configurable: true })

        expect(isPushSupported()).toBe(false)
    })

    it('is false when PushManager is unsupported', () => {
        Object.defineProperty(navigator, 'serviceWorker', { value: {}, configurable: true })
        delete (window as unknown as { PushManager?: unknown }).PushManager

        expect(isPushSupported()).toBe(false)
    })

    it('is true when both are present', () => {
        Object.defineProperty(navigator, 'serviceWorker', { value: {}, configurable: true })
        Object.defineProperty(window, 'PushManager', { value: function () {}, configurable: true })

        expect(isPushSupported()).toBe(true)
    })
})

describe('enablePushOnThisDevice / disablePushOnThisDevice / isPushEnabledOnThisDevice', () => {
    let register: ReturnType<typeof vi.fn>
    let getRegistration: ReturnType<typeof vi.fn>
    let subscribe: ReturnType<typeof vi.fn>
    let getSubscription: ReturnType<typeof vi.fn>
    let requestPermission: ReturnType<typeof vi.fn>

    beforeEach(() => {
        subscribe = vi.fn()
        getSubscription = vi.fn()
        register = vi.fn().mockResolvedValue({
            pushManager: { subscribe, getSubscription },
        })
        getRegistration = vi.fn().mockResolvedValue({
            pushManager: { subscribe, getSubscription },
        })
        requestPermission = vi.fn().mockResolvedValue('granted')

        Object.defineProperty(navigator, 'serviceWorker', {
            value: { register, getRegistration, ready: Promise.resolve() },
            configurable: true,
        })
        Object.defineProperty(window, 'PushManager', { value: function () {}, configurable: true })
        // @ts-expect-error -- jsdom has no real Notification permission API
        global.Notification = { requestPermission }

        vi.clearAllMocks()
        register.mockResolvedValue({ pushManager: { subscribe, getSubscription } })
        getRegistration.mockResolvedValue({ pushManager: { subscribe, getSubscription } })
        requestPermission.mockResolvedValue('granted')
    })

    it('enable registers the service worker, requests permission, subscribes, and posts the subscription', async () => {
        const toJSON = vi.fn().mockReturnValue({ endpoint: 'https://push.example.com/1', keys: { p256dh: 'a', auth: 'b' } })
        subscribe.mockResolvedValue({ toJSON })

        const subscription = await enablePushOnThisDevice('fake-key')

        expect(register).toHaveBeenCalledWith('/service-worker.js')
        expect(requestPermission).toHaveBeenCalled()
        expect(subscribe).toHaveBeenCalledWith(expect.objectContaining({ userVisibleOnly: true }))
        expect(api.createPushSubscription).toHaveBeenCalledWith({
            endpoint: 'https://push.example.com/1',
            keys: { p256dh: 'a', auth: 'b' },
        })
        expect(subscription).toEqual({ toJSON })
    })

    it('enable throws when permission is denied', async () => {
        requestPermission.mockResolvedValue('denied')

        await expect(enablePushOnThisDevice('fake-key')).rejects.toThrow('Notification permission was not granted.')
        expect(subscribe).not.toHaveBeenCalled()
    })

    it('disable unsubscribes and tells the backend when a subscription exists', async () => {
        const unsubscribe = vi.fn().mockResolvedValue(undefined)
        getSubscription.mockResolvedValue({ endpoint: 'https://push.example.com/1', unsubscribe })

        await disablePushOnThisDevice()

        expect(unsubscribe).toHaveBeenCalled()
        expect(api.deletePushSubscription).toHaveBeenCalledWith('https://push.example.com/1')
    })

    it('disable is a no-op when there is no subscription', async () => {
        getSubscription.mockResolvedValue(undefined)

        await disablePushOnThisDevice()

        expect(api.deletePushSubscription).not.toHaveBeenCalled()
    })

    it('isPushEnabledOnThisDevice reflects whether a subscription exists', async () => {
        getSubscription.mockResolvedValue({ endpoint: 'https://push.example.com/1' })
        await expect(isPushEnabledOnThisDevice()).resolves.toBe(true)

        getSubscription.mockResolvedValue(undefined)
        await expect(isPushEnabledOnThisDevice()).resolves.toBe(false)
    })
})
