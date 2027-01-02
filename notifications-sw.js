const scope = new URL('./', self.location.href).href
importScripts('./offline-assets.js')
const { version, files } = self.notifseuRelease
const prefix = `notifseu:shell:${scope}:`
const cacheName = prefix + version
const entry = new URL('index.html', scope).href
const assets = new Map(Object.entries(files).map(([path, hash]) => [new URL(path, scope).href, hash]))

self.addEventListener('install', (event) => {
  const requests = Array.from(assets, ([url, hash]) => new Request(url, {
    cache: 'no-cache', credentials: 'omit', redirect: 'error', integrity: `sha256-${hash}`,
  }))
  event.waitUntil(caches.open(cacheName).then((cache) => cache.addAll(requests)))
})

self.addEventListener('activate', (event) => {
  event.waitUntil((async () => {
    const names = await caches.keys()
    await Promise.all(names.filter((name) => name.startsWith(prefix) && name !== cacheName).map((name) => caches.delete(name)))
    await self.clients.claim()
  })())
})

self.addEventListener('message', (event) => {
  if (event.data?.type === 'notifseu:activate') event.waitUntil(self.skipWaiting())
})

self.addEventListener('fetch', (event) => {
  const request = event.request
  if (request.method !== 'GET' || request.headers.has('range')) return
  const url = new URL(request.url)
  url.hash = ''
  const navigation = request.mode === 'navigate' && (url.href === scope || url.href === entry)
  const key = navigation ? entry : url.href
  if (!assets.has(key) || (!navigation && key === entry)) return
  event.respondWith(caches.match(key, { cacheName, ignoreVary: true }).catch(() => undefined).then((hit) => hit || fetch(request)))
})
