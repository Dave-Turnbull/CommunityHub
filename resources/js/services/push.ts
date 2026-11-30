import { createPushSubscription, deletePushSubscription } from '@/services/api'

/**
 * Browser-side web push registration: service-worker registration,
 * permission prompt, pushManager.subscribe/unsubscribe, and the matching
 * API calls — all kept here rather than inline in NotificationPreferences
 * so the component stays presentation-only. See public/service-worker.js
 * for the event handlers this subscription's pushes land in, and
 * docs/notifications.md's "Push delivery" for the full flow.
 */

export function isPushSupported(): boolean {
    return 'serviceWorker' in navigator && 'PushManager' in window
}

/** VAPID public keys arrive base64url-encoded (per the Web Push spec); pushManager.subscribe needs a raw Uint8Array. */
export function base64UrlToUint8Array(base64Url: string): Uint8Array<ArrayBuffer> {
    const padding = '='.repeat((4 - (base64Url.length % 4)) % 4)
    const base64 = (base64Url + padding).replace(/-/g, '+').replace(/_/g, '/')
    const raw = atob(base64)
    const output = new Uint8Array(new ArrayBuffer(raw.length))

    for (let i = 0; i < raw.length; i++) {
        output[i] = raw.charCodeAt(i)
    }

    return output
}

/**
 * Registers the service worker, requests Notification permission, and
 * subscribes via pushManager — then POSTs the subscription to the backend.
 * Throws if the browser lacks support, permission is denied, or the POST
 * fails (e.g. 503 if push isn't configured server-side).
 */
export async function enablePushOnThisDevice(vapidPublicKey: string): Promise<PushSubscription> {
    if (!isPushSupported()) {
        throw new Error('Push notifications are not supported in this browser.')
    }

    const permission = await Notification.requestPermission()
    if (permission !== 'granted') {
        throw new Error('Notification permission was not granted.')
    }

    const registration = await navigator.serviceWorker.register('/service-worker.js')
    await navigator.serviceWorker.ready

    const subscription = await registration.pushManager.subscribe({
        userVisibleOnly: true,
        applicationServerKey: base64UrlToUint8Array(vapidPublicKey),
    })

    await createPushSubscription(subscription.toJSON() as PushSubscriptionJSON)

    return subscription
}

/** Unsubscribes the current device's push subscription (if any) and tells the backend to drop it. */
export async function disablePushOnThisDevice(): Promise<void> {
    if (!isPushSupported()) {
        return
    }

    const registration = await navigator.serviceWorker.getRegistration('/service-worker.js')
    const subscription = await registration?.pushManager.getSubscription()

    if (!subscription) {
        return
    }

    const endpoint = subscription.endpoint
    await subscription.unsubscribe()
    await deletePushSubscription(endpoint)
}

/** Whether this device currently has an active push subscription — used to render enable vs. disable. */
export async function isPushEnabledOnThisDevice(): Promise<boolean> {
    if (!isPushSupported()) {
        return false
    }

    const registration = await navigator.serviceWorker.getRegistration('/service-worker.js')
    const subscription = await registration?.pushManager.getSubscription()

    return !!subscription
}
