---
layout: null
---
const BASE = new URL('./', self.location.href);
const CACHE = 'lightcity-pwa-v2-' + BASE.pathname;
const offline = new URL('offline.html', BASE).href;
const DOWNLOADS_CACHE = 'lightcity-download-shell-v1';
const downloadPaths = ['/v2/src/offline-media.mjs?v=4','/v2/src/connection-status.mjs?v=1','/v2/downloads/','/v2/app.css?v=publication-arrow-1','/v2/src/offline-library.mjs?v=6','/v2/src/content-menu.mjs','/v2/src/archive-player.mjs?v=native-offline-queue-2','/script/native-app.mjs','/v2/src/song-queue.mjs?v=3','/script/audio-controls.mjs?v=song-transport-1','/style/audio-controls.css?v=offline-downloads-2','/images/LightCityLOGO.jpg','/images/share/article.png','/images/share/summary.png'];
self.addEventListener('message', event => {
 if(event.data?.type !== 'lightcity-prepare-downloads') return;
 event.waitUntil(caches.open(DOWNLOADS_CACHE).then(cache=>cache.addAll(downloadPaths)).then(()=>event.ports[0]?.postMessage({ok:true}),()=>event.ports[0]?.postMessage({ok:false})));
});
self.addEventListener('install', event => event.waitUntil(caches.open(CACHE).then(c => c.addAll([offline])).then(() => self.skipWaiting())));
self.addEventListener('activate', event => event.waitUntil(caches.keys().then(keys => Promise.all(keys.filter(k => k.startsWith('lightcity-pwa-') && (k.endsWith(BASE.pathname) || k.endsWith(BASE.pathname+'-assets')) && k !== CACHE && k !== CACHE+'-assets').map(k => caches.delete(k)))).then(() => self.clients.claim())));
self.addEventListener('fetch', event => {
 const request = event.request, url = new URL(request.url);
 if (request.method !== 'GET' || url.origin !== BASE.origin || !url.pathname.startsWith(BASE.pathname)) return;
 if (downloadPaths.includes(url.pathname+url.search) || url.pathname === '/v2/downloads/') {
  event.respondWith(fetch(request).then(async response=>{if(response.ok)await (await caches.open(DOWNLOADS_CACHE)).put(request,response.clone());return response}).catch(async()=> (await caches.match(request)) || (url.pathname === '/v2/downloads/' ? await caches.match('/v2/downloads/') : null) || Response.error()));
  return;
 }
 if (['style','script','image','font'].includes(request.destination) && !url.pathname.endsWith('pwa-config.js')) {
  const network = fetch(request).then(async response => {
   if (response.ok && !response.headers.get('content-type')?.includes('text/html')) {
    const c=await caches.open(CACHE+'-assets'); await c.put(request,response.clone());
    const keys=await c.keys(); if(keys.length>150) await c.delete(keys[0]);
   }
   return response;
  });
  // Versioned code and styles are safe to display from the previous successful
  // fetch while an update is checked. Never use this for pages or unversioned code.
  const fastAsset = ['script','style'].includes(request.destination) && url.searchParams.has('v');
  if (fastAsset) {
   event.waitUntil(network.then(() => undefined, () => undefined));
   event.respondWith((async () => (await caches.match(request)) || await network.catch(() => Response.error()))());
  } else {
   event.respondWith(network.catch(async()=> (await caches.match(request)) || Response.error()));
  }
  return;
 }
 if (request.mode === 'navigate') {
  const fallback = () => {
   let key;
   if (/^\/(?:v2\/watch|Watch)\/$/i.test(url.pathname)) {const id=url.searchParams.get('v');if(id)key=(url.searchParams.get('kind')==='archive'?'song:':'audio:')+id;}
   if(url.pathname==='/v2/read/' && url.searchParams.get('url')){try{const reading=new URL(url.searchParams.get('url'),BASE);if(reading.origin===BASE.origin)key='reading:'+reading.pathname;}catch{}}
   const destination=new URL('/v2/downloads/',BASE);if(key)destination.searchParams.set('open',key);
   return Response.redirect(destination.href);
  };
  // Account and administration pages must always use a fresh response.
  const privateRoute = /^\/(?:Admin|members|api|__)(?:\/|$)/i.test(url.pathname.slice(BASE.pathname.length - 1));
  const network = fetch(request).then(async response => {
   if (response.ok && !privateRoute) { const c = await caches.open(CACHE); await c.put(request, response.clone()); const keys = await c.keys(); const pages = keys.filter(k => k.url !== offline); if (pages.length > 40) await c.delete(pages[0]); }
   return response;
  });
  event.waitUntil(network.then(() => undefined, () => undefined));
  event.respondWith((async () => {
   const cached = privateRoute ? null : await caches.match(request);
   if (!cached) { try { return await network; } catch { return (await caches.match("/v2/downloads/")) ? fallback() : (await caches.match(offline)) || Response.error(); } }
   let timer;
   try { return await Promise.race([network, new Promise(resolve => { timer = setTimeout(() => resolve(cached), 1000); })]); }
   catch { if (await caches.match('/v2/downloads/')) return fallback(); return cached; }
   finally { clearTimeout(timer); }
  })());
 }
});
self.addEventListener('notificationclick', event => {
 // Let Firebase handle notifications it displays automatically.
 if (!event.notification.data?.lightcity) return;
 event.stopImmediatePropagation();
 event.notification.close();
 let target = new URL(event.notification.data?.url || 'Teaching-Articles/', BASE);
 if (target.origin !== BASE.origin || !target.pathname.startsWith(BASE.pathname)) target = new URL('Teaching-Articles/', BASE);
 event.waitUntil(self.clients.openWindow(target.href));
});

// Multiple visible tabs can receive the same foreground message.
const displayedMessages = new Map();
async function showLightCityNotification(payload) {
 const data = payload?.data || {}, notification = payload?.notification || {};
 const key = payload?.messageId;
 const now = Date.now();
 for (const [id, time] of displayedMessages) if (now - time > 300000) displayedMessages.delete(id);
 if (key && displayedMessages.has(key)) return;
 if (key) {
  displayedMessages.set(key, now);
  if (displayedMessages.size > 128) displayedMessages.delete(displayedMessages.keys().next().value);
 }
 const image = data.image || notification.image;
 try {
  await self.registration.showNotification(data.title || notification.title || 'LightCity', {
   body: data.body || notification.body || 'A new resource is available',
   icon: data.icon || new URL('images/pwa-192.png', BASE).href,
   badge: new URL('images/notification-badge.png', BASE).href,
   ...(image ? { image } : {}), tag: data.id || key || 'lightcity-update',
   // Alert again when a publication replaces its existing notification.
   silent: false, renotify: true,
   // Admin stream feedback asks to remain visible until clicked or dismissed.
   requireInteraction: data.requireInteraction === 'true',
   data: { url: data.url || payload?.fcmOptions?.link, lightcity: true }
  });
 } catch (error) { if (key) displayedMessages.delete(key); throw error; }
}
self.addEventListener('message', event => {
 if (event.data?.type !== 'LIGHTCITY_FOREGROUND_PUSH' || !event.source?.url) return;
 const source = new URL(event.source.url);
 if (source.origin !== BASE.origin || !source.pathname.startsWith(BASE.pathname)) return;
 event.waitUntil(showLightCityNotification(event.data.payload));
});

// Firebase initializes background delivery only after the public config is completed.
try { importScripts(new URL('pwa-config.js', BASE).href);
if (self.LIGHTCITY_PUSH?.enabled) {
 importScripts('https://www.gstatic.com/firebasejs/10.14.1/firebase-app-compat.js');
 importScripts('https://www.gstatic.com/firebasejs/10.14.1/firebase-messaging-compat.js');
 firebase.initializeApp(self.LIGHTCITY_PUSH.firebase);
 firebase.messaging().onBackgroundMessage(payload => {
  // Firebase automatically displays messages containing a notification payload.
  if (payload.notification) return;
  return showLightCityNotification(payload);
 });
}

} catch (error) { console.warn("Push initialization unavailable", error); }
