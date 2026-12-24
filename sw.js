const CACHE_VERSION = 'apex-turbo-v4.2.1-perf';
const MODEL_CACHE = 'apex-turbo-models-v2-draco';

// Core app shell + QR offline library + Supabase SDK + Three.js engine precached immediately
const PRECACHE_ASSETS = [
  './',
  './index.html',
  './manifest.json',
  './js/supabase-config.js',
  './js/data.js',
  './js/audio.js',
  './js/net.js',
  './js/textures.js',
  './js/env_loader.js',
  './js/car_loader.js',
  './js/game_three.js',
  './vendor/qr/qrcode.js',
  './vendor/qr/jsQR.js',
  './vendor/supabase/supabase.js',
  './vendor/three/three.module.js',
  './vendor/three/objects/Sky.js',
  './vendor/three/loaders/GLTFLoader.js',
  './vendor/three/loaders/DRACOLoader.js',
  './vendor/three/environments/RoomEnvironment.js',
  './vendor/three/utils/BufferGeometryUtils.js',
  './vendor/three/draco/draco_decoder.js',
  './vendor/three/draco/draco_decoder.wasm',
  './vendor/three/draco/draco_wasm_wrapper.js',
  './icons/icon-192.png',
  './icons/icon-512.png',
  './icons/apple-touch-icon.png',
  './icons/icon.svg'
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_VERSION)
      .then((cache) => cache.addAll(PRECACHE_ASSETS))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(
        keys
          .filter((k) => k !== CACHE_VERSION && k !== MODEL_CACHE)
          .map((k) => caches.delete(k))
      ))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET') return;
  const url = new URL(request.url);
  // Ignore cross-origin (Supabase WebSockets / APIs) cleanly so offline mode never errors
  if (url.origin !== self.location.origin) return;

  // Lazy Cache-First in a persistent dedicated cache for large .glb/.gltf models (assets/models & assets/env)
  if (url.pathname.endsWith('.glb') || url.pathname.endsWith('.gltf')) {
    event.respondWith(
      caches.open(MODEL_CACHE).then((cache) =>
        cache.match(request).then((cached) => {
          if (cached) return cached;
          return fetch(request).then((resp) => {
            if (resp && resp.status === 200) {
              cache.put(request, resp.clone());
            }
            return resp;
          });
        })
      )
    );
    return;
  }

  // Network-first for HTML & JS so updates appear immediately while staying offline-capable
  if (request.mode === 'navigate' || url.pathname.endsWith('.js') || url.pathname.endsWith('.html') || url.pathname.endsWith('.json')) {
    event.respondWith(
      fetch(request)
        .then((resp) => {
          if (resp && resp.ok) {
            const copy = resp.clone();
            caches.open(CACHE_VERSION).then((c) => c.put(request, copy));
          }
          return resp;
        })
        .catch(() => caches.match(request).then((c) => c || caches.match('./index.html') || caches.match('./')))
    );
    return;
  }

  // Cache-first for vendor libs & icons
  event.respondWith(
    caches.match(request).then((cached) => {
      if (cached) return cached;
      return fetch(request).then((resp) => {
        if (resp && resp.status === 200 && resp.type === 'basic') {
          const copy = resp.clone();
          caches.open(CACHE_VERSION).then((c) => c.put(request, copy));
        }
        return resp;
      }).catch(() => cached || Response.error());
    })
  );
});
