(() => {
  'use strict';

  const release = self.TTR_RELEASE;
  const scope = new URL(self.registration.scope);
  const prefix = 'ttr:' + encodeURIComponent(scope.pathname) + ':';
  const cacheName = version => prefix + 'release:' + version;
  const metaName = prefix + 'metadata';
  const urlFor = path => new URL(path, scope).href;
  const completeKey = urlFor('.ttr-cache/complete');
  const orderKey = urlFor('.ttr-cache/order');
  const activeKey = urlFor('.ttr-cache/active');
  const pinPrefix = urlFor('.ttr-cache/client/');
  const pinKey = id => pinPrefix + encodeURIComponent(id);
  const resources = new Map(release.assets.map(asset => [urlFor(asset.url), asset]));
  const validVersion = value => typeof value === 'string' && /^[a-f0-9]{64}$/.test(value);
  const inScope = value => {
    const url = new URL(value);
    return url.origin === scope.origin && url.pathname.startsWith(scope.pathname);
  };

  async function json(cache, key) {
    const response = await cache.match(key);
    return response ? response.json() : null;
  }

  async function pin(id, version) {
    if (!id) return;
    const meta = await caches.open(metaName);
    await meta.put(pinKey(id), new Response(version));
  }

  async function pinnedVersion(id) {
    if (!id) return null;
    const meta = await caches.open(metaName);
    const response = await meta.match(pinKey(id));
    const version = response ? await response.text() : null;
    return validVersion(version) ? version : null;
  }

  async function verifiedResponse(asset) {
    const url = new URL(asset.url, scope);
    url.searchParams.set('v', asset.sha256);
    const response = await fetch(url.href, {
      cache: 'no-store', credentials: 'same-origin', redirect: 'error'
    });
    if (!response.ok || response.type === 'opaque' || response.redirected) {
      throw new Error('Cannot cache ' + asset.url + ': HTTP ' + response.status);
    }
    const bytes = await response.clone().arrayBuffer();
    const hash = [...new Uint8Array(await crypto.subtle.digest('SHA-256', bytes))]
      .map(value => value.toString(16).padStart(2, '0')).join('');
    if (hash !== asset.sha256) throw new Error('Content changed during deployment: ' + asset.url);
    return response;
  }

  async function installRelease() {
    const name = cacheName(release.version);
    const cache = await caches.open(name);
    const previous = await json(cache, completeKey);
    const reusable = previous?.version === release.version &&
      (await Promise.all(release.assets.map(asset => cache.match(urlFor(asset.url))))).every(Boolean);
    try {
      if (!reusable) {
        // Wait for every download to settle before discarding a failed release.
        let next = 0;
        const download = async () => {
          while (next < release.assets.length) {
            const asset = release.assets[next++];
            await cache.put(urlFor(asset.url), await verifiedResponse(asset));
          }
        };
        const results = await Promise.allSettled(Array.from({ length: 4 }, download));
        const failure = results.find(result => result.status === 'rejected');
        if (failure) throw failure.reason;
      }
      const meta = await caches.open(metaName);
      const previousOrder = await json(meta, orderKey);
      const order = Number.isSafeInteger(previousOrder) && previousOrder >= 0 ? previousOrder + 1 : 1;
      await meta.put(orderKey, new Response(JSON.stringify(order)));
      await cache.put(completeKey, new Response(JSON.stringify({ ...release, order })));
    } catch (error) {
      if (!reusable) await caches.delete(name);
      throw error;
    }
  }

  async function pruneCaches() {
    const meta = await caches.open(metaName);
    const active = await json(meta, activeKey);
    if (!active || !validVersion(active.version)) return;
    const windows = (await self.clients.matchAll({ type: 'window', includeUncontrolled: true }))
      .filter(client => inScope(client.url));
    const liveKeys = new Set(windows.map(client => pinKey(client.id)));
    const keep = new Set([active.version]);
    let unknownClient = false;
    for (const client of windows) {
      const version = await pinnedVersion(client.id);
      if (version) keep.add(version);
      else unknownClient = true;
    }
    for (const request of await meta.keys()) {
      if (request.url.startsWith(pinPrefix) && !liveKeys.has(request.url)) await meta.delete(request);
    }
    // An uncontrolled page might still be reading its initial files.
    if (unknownClient) return;
    for (const name of await caches.keys()) {
      if (!name.startsWith(prefix + 'release:')) continue;
      const version = name.slice((prefix + 'release:').length);
      if (keep.has(version)) continue;
      const marker = await json(await caches.open(name), completeKey);
      // Never delete a newer worker's installing or waiting cache.
      if (marker && marker.order < active.order) await caches.delete(name);
    }
  }

  async function activateRelease() {
    const cache = await caches.open(cacheName(release.version));
    const marker = await json(cache, completeKey);
    if (!marker) throw new Error('Incomplete offline release');
    const meta = await caches.open(metaName);
    await meta.put(activeKey, new Response(JSON.stringify({ version: release.version, order: marker.order })));
    await pruneCaches();
    // No claim(): the first online page keeps the files it already loaded.
  }

  async function cachedResponse(path, version) {
    const cache = await caches.open(cacheName(version));
    const response = await cache.match(path);
    if (response) return response;
    const marker = await json(cache, completeKey);
    const asset = marker?.assets.find(entry => urlFor(entry.url) === path) ||
      (version === release.version ? resources.get(path) : null);
    if (!asset) return Response.error();
    // A missing entry may be repaired online, but never with a different build's bytes.
    const restored = await verifiedResponse(asset);
    await cache.put(path, restored.clone());
    return restored;
  }

  async function navigate(event) {
    const response = await cachedResponse(urlFor('index.html'), release.version);
    await pin(event.resultingClientId || event.clientId, release.version);
    return response;
  }

  async function resource(event, path) {
    const version = await pinnedVersion(event.clientId) || release.version;
    const cache = await caches.open(cacheName(version));
    const marker = await json(cache, completeKey);
    const known = version === release.version ? resources.has(path) :
      marker?.assets.some(asset => urlFor(asset.url) === path);
    if (!known) return fetch(event.request);
    return cachedResponse(path, version);
  }

  async function message(event) {
    if (!event.source?.id || !inScope(event.source.url)) return;
    const respond = value => (event.ports?.[0] || event.source).postMessage(value);
    if (event.data?.type === 'TTR_STATUS') {
      const version = await pinnedVersion(event.source.id) || release.version;
      const cache = await caches.open(cacheName(version));
      respond({ version, availableVersion: release.version, ready: Boolean(await cache.match(completeKey)) });
      await pruneCaches();
    } else if (event.data?.type === 'TTR_APPLY_UPDATE') {
      const cache = await caches.open(cacheName(release.version));
      if (!await cache.match(completeKey)) {
        respond({ accepted: false });
        return;
      }
      respond({ accepted: true });
      await self.skipWaiting();
    }
  }

  self.addEventListener('install', event => event.waitUntil(installRelease()));
  self.addEventListener('activate', event => event.waitUntil(activateRelease()));
  self.addEventListener('message', event => event.waitUntil(message(event)));
  self.addEventListener('fetch', event => {
    const request = event.request;
    if (request.method !== 'GET' || !inScope(request.url)) return;
    const url = new URL(request.url);
    url.search = '';
    url.hash = '';
    if (request.mode === 'navigate' && (url.href === scope.href || url.href === urlFor('index.html'))) {
      event.respondWith(navigate(event));
    } else {
      event.respondWith(resource(event, url.href));
    }
  });
})();
