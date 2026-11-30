// Plain, dependency-free JS — no build step. Served straight from /public
// (Vite dev serves /public files unchanged, nginx does the same in
// production), registered by resources/js/services/push.ts. See
// docs/notifications.md's "Push delivery" for the payload shape this
// expects (set in App\Models\Notification::pushPayload()).

self.addEventListener('push', (event) => {
    let payload = { title: 'New notification', body: '', url: '/messages' }

    if (event.data) {
        try {
            payload = { ...payload, ...event.data.json() }
        } catch {
            payload.body = event.data.text()
        }
    }

    event.waitUntil(
        self.registration.showNotification(payload.title, {
            body: payload.body,
            data: { url: payload.url },
        })
    )
})

self.addEventListener('notificationclick', (event) => {
    event.notification.close()

    const url = event.notification.data?.url || '/'

    event.waitUntil(
        (async () => {
            const clientsList = await self.clients.matchAll({ type: 'window', includeUncontrolled: true })

            for (const client of clientsList) {
                if (new URL(client.url).pathname === url && 'focus' in client) {
                    return client.focus()
                }
            }

            return self.clients.openWindow(url)
        })()
    )
})
