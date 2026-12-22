const CACHE_NAME = 'kpds-app-shell-v4';
const MEDIAPIPE_CACHE = 'kpds-mediapipe-v1';
const SHELL_ASSETS = [
  '/',
  '/index.html',
  '/manifest.json',
  '/icon-192.png',
  '/icon-512.png',
  '/favicon.ico'
];

function isMediaPipeModelAsset(urlObj) {
  return (
    (urlObj.hostname === 'cdn.jsdelivr.net' && urlObj.pathname.startsWith('/npm/@mediapipe/tasks-vision')) ||
    (urlObj.hostname === 'storage.googleapis.com' && urlObj.pathname.startsWith('/mediapipe-models/face_landmarker'))
  );
}

self.addEventListener('install', (event) => {
  self.skipWaiting();
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) =>
      Promise.all(
        SHELL_ASSETS.map((url) =>
          cache.add(url).catch(() => {
            // Ignore individual precache misses during dev or partial builds
          })
        )
      )
    )
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(
          keys
            .filter((key) => key !== CACHE_NAME && key !== MEDIAPIPE_CACHE)
            .map((key) => caches.delete(key))
        )
      )
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;

  let url;
  try {
    url = new URL(req.url);
  } catch {
    return;
  }

  // Cache MediaPipe WASM & FaceLandmarker model assets in a dedicated cache for fast rural repeat loads
  if (isMediaPipeModelAsset(url)) {
    event.respondWith(
      caches.open(MEDIAPIPE_CACHE).then((cache) =>
        cache.match(req).then((cached) => {
          if (cached) return cached;
          return fetch(req).then((res) => {
            if (res && (res.ok || res.type === 'opaque')) {
              cache.put(req, res.clone()).catch(() => {});
            }
            return res;
          });
        })
      )
    );
    return;
  }

  // Only cache same-origin app shell & static assets; leave API calls untouched
  if (url.origin !== self.location.origin || url.pathname.startsWith('/api/')) {
    return;
  }

  // Navigation requests (Citizen & #/owner portals): network-first, offline shell fallback
  if (req.mode === 'navigate') {
    event.respondWith(
      fetch(req)
        .then((res) => {
          if (res && res.ok) {
            const copy = res.clone();
            caches.open(CACHE_NAME).then((cache) => {
              cache.put('/', copy).catch(() => {});
            });
          }
          return res;
        })
        .catch(() =>
          caches.match(req).then((hit) => hit || caches.match('/') || caches.match('/index.html'))
        )
    );
    return;
  }

  // Static app bundles, fonts, icons: cache-first with network cache population
  event.respondWith(
    caches.match(req).then((cached) => {
      if (cached) {
        // Refresh non-hashed assets in the background
        if (!url.pathname.startsWith('/_expo/static/')) {
          fetch(req)
            .then((res) => {
              if (res && res.ok) {
                caches.open(CACHE_NAME).then((cache) => cache.put(req, res).catch(() => {}));
              }
            })
            .catch(() => {});
        }
        return cached;
      }

      return fetch(req).then((res) => {
        if (res && res.ok && res.type === 'basic') {
          const copy = res.clone();
          caches.open(CACHE_NAME).then((cache) => cache.put(req, copy).catch(() => {}));
        }
        return res;
      });
    })
  );
});
