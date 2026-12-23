'use strict';
// Stable cache: every online navigation revalidates the current index.html.
// A new deployment does not require changing this worker.
const CACHE = 'lumo-pwa-shell-v1';
const BASE = new URL('./', self.location.href);
const INDEX = new URL('index.html', BASE).href;
const STATIC = ['manifest.webmanifest', 'lumo-192.png', 'lumo-512.png']
  .map(path => new URL(path, BASE).href);

self.addEventListener('install', event => {
  event.waitUntil((async () => {
    const cache = await caches.open(CACHE);
    await cache.addAll([INDEX, ...STATIC].map(url => new Request(url, {cache: 'reload'})));
    await self.skipWaiting();
  })());
});

self.addEventListener('activate', event => {
  event.waitUntil((async () => {
    for (const name of await caches.keys()) {
      if (name.startsWith('lumo-pwa-shell-') && name !== CACHE) await caches.delete(name);
    }
    await self.clients.claim();
  })());
});

async function navigate(request) {
  try {
    // Always check the server, even if the cached app is already installed.
    const response = await fetch(request, {cache: 'no-cache'});
    if (response.ok && response.headers.get('content-type')?.includes('text/html')) {
      try {
        const cache = await caches.open(CACHE);
        await cache.put(INDEX, response.clone());
      } catch (error) {
        console.warn('Lumo offline cache:', error);
      }
    }
    if (response.status < 500) return response;
  } catch (error) {
    // No network: use the last successfully cached Lumo.
  }
  return (await caches.match(INDEX, {cacheName: CACHE})) ||
    new Response('Lumo konnte nicht geladen werden. Bitte stelle eine Internetverbindung her.', {
      status: 503, headers: {'Content-Type': 'text/plain; charset=utf-8'}
    });
}

async function staticAsset(request) {
  try {
    const response = await fetch(request, {cache: 'no-cache'});
    if (response.ok) {
      try {
        const cache = await caches.open(CACHE);
        await cache.put(request, response.clone());
      } catch (error) { console.warn('Lumo offline cache:', error); }
    }
    if (response.status < 500) return response;
  } catch (error) {}
  return (await caches.match(request, {cacheName: CACHE})) || Response.error();
}

self.addEventListener('fetch', event => {
  const request = event.request;
  if (request.method !== 'GET') return;
  const url = new URL(request.url);
  if (url.origin !== BASE.origin) return;
  if (request.mode === 'navigate' &&
      (url.pathname === BASE.pathname || url.pathname === new URL(INDEX).pathname)) {
    event.respondWith(navigate(request));
  } else if (STATIC.includes(url.href)) {
    event.respondWith(staticAsset(request));
  }
  // Do not touch audio, microphones, other repositories or old Lumo versions.
});
