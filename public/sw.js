// ETMovies Service Worker — App Shell Only
// No media content is cached. This SW only caches the app shell for fast repeat visits.

const CACHE_NAME = 'etmovies-shell-v1';
const SHELL_URLS = [
  '/',
  '/index.html',
  '/manifest.json',
  '/favicon.png',
  '/icons/icon-192x192.png',
  '/icons/icon-512x512.png',
];

// Install: cache the app shell
self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) => {
      return cache.addAll(SHELL_URLS);
    }),
  );
  self.skipWaiting();
});

// Activate: clean old caches
self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((cacheNames) => {
      return Promise.all(
        cacheNames
          .filter((name) => name !== CACHE_NAME)
          .map((name) => caches.delete(name)),
      );
    }),
  );
  self.clients.claim();
});

// ─── Known Ad Network Domains ─────────────────────────────

const AD_DOMAINS = [
  'doubleclick.net',
  'googlesyndication.com',
  'googleadservices.com',
  'googletagmanager.com',
  'adservice.google.com',
  'pagead2.googlesyndication.com',
  'adserver.com',
  'adnxs.com',
  'rubiconproject.com',
  'openx.net',
  'pubmatic.com',
  'criteo.com',
  'criteo.net',
  'casalemedia.com',
  'moatads.com',
  'adsrvr.org',
  'adsafeprotected.com',
  'adform.com',
  'adzerk.net',
  'bidswitch.net',
  'popads.net',
  'popadscdn.net',
  'propellerads.com',
  'propellerclick.com',
  'adsterra.com',
  'adsterracdn.com',
  'trafficfactory.biz',
  'clickadu.com',
  'cpalead.com',
  'outbrain.com',
  'taboola.com',
  'taboolanews.com',
  'scorecardresearch.com',
  'quantserve.com',
  'media.net',
  'yieldmanager.com',
  'yieldmo.com',
];

function isAdDomain(url) {
  try {
    const hostname = new URL(url).hostname;
    return AD_DOMAINS.some((adDomain) => hostname.includes(adDomain) || hostname.endsWith('.' + adDomain));
  } catch {
    return false;
  }
}

// Fetch: block ads, serve shell from cache, network for everything else
self.addEventListener('fetch', (event) => {
  if (event.request.method !== 'GET') return;

  // Block known ad domains
  if (isAdDomain(event.request.url)) {
    event.respondWith(new Response('', { status: 204 }));
    return;
  }

  if (!event.request.url.startsWith(self.location.origin)) return;

  const url = new URL(event.request.url);
  const isShellRequest =
    url.pathname === '/' ||
    url.pathname === '/index.html' ||
    url.pathname === '/manifest.json' ||
    url.pathname === '/svg.png' ||
    url.pathname.startsWith('/icons/') ||
    url.pathname.startsWith('/assets/');

  if (isShellRequest) {
    event.respondWith(
      caches.match(event.request).then((cachedResponse) => {
        return cachedResponse ?? fetch(event.request).then((response) => {
          const responseClone = response.clone();
          caches.open(CACHE_NAME).then((cache) => {
            cache.put(event.request, responseClone);
          });
          return response;
        });
      }),
    );
  }
});

