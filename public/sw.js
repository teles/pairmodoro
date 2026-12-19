// Service worker mínimo do Pairmodoro. Ele só existe para os avisos de fim de foco e de
// pausa funcionarem também no Android. Não guarda nada em cache nem intercepta pedidos.

self.addEventListener('install', () => self.skipWaiting())
self.addEventListener('activate', (event) => event.waitUntil(self.clients.claim()))

// Clique no aviso: volta para a aba da sala ou, se ela foi fechada, abre de novo.
self.addEventListener('notificationclick', (event) => {
  event.notification.close()
  const wanted = event.notification.data && event.notification.data.url
  const url = typeof wanted === 'string' && wanted.startsWith(self.location.origin + '/') ? wanted : null
  event.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((windows) => {
      const open = windows.find((client) => url && client.url === url) || windows[0]
      if (open) return open.focus()
      if (url) return self.clients.openWindow(url)
      return undefined
    }),
  )
})
