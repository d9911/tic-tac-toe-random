import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash, webcrypto } from 'node:crypto';
import { mkdtemp, mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { MessageChannel } from 'node:worker_threads';
import { runInNewContext } from 'node:vm';
import { buildRelease, writeRelease } from '../pwa/build.mjs';

const root = new URL('../../', import.meta.url);
const workerSource = await readFile(new URL('src/pwa/worker.js', root), 'utf8');
const appSource = await readFile(new URL('src/pwa/app.js', root), 'utf8');
const hash = body => createHash('sha256').update(body).digest('hex');

function releaseFor(files) {
  const assets = Object.keys(files).sort().map(url => ({ url, sha256: hash(files[url]) }));
  return { schema: 1, version: hash(JSON.stringify(assets)), assets };
}

function memoryCaches() {
  const storage = new Map();
  const key = request => typeof request === 'string' ? request : request.url;
  return {
    async open(name) {
      if (!storage.has(name)) storage.set(name, new Map());
      const entries = storage.get(name);
      return {
        async put(request, response) { entries.set(key(request), response.clone()); },
        async match(request) { return entries.get(key(request))?.clone(); },
        async delete(request) { return entries.delete(key(request)); },
        async keys() { return [...entries.keys()].map(url => new Request(url)); }
      };
    },
    async delete(name) { return storage.delete(name); },
    async keys() { return [...storage.keys()]; }
  };
}

function workerHarness({ files, scope = 'https://example.test/tic-tac-toe-random/', caches = memoryCaches(), clients = [], network } = {}) {
  const handlers = new Map();
  const release = releaseFor(files);
  const harness = { caches, clients, release, skips: 0, requests: 0, offline: false };
  const self = {
    TTR_RELEASE: release,
    registration: { scope },
    clients: { matchAll: async () => harness.clients },
    addEventListener(type, handler) { handlers.set(type, handler); },
    async skipWaiting() { harness.skips++; }
  };
  const fetch = async input => {
    harness.requests++;
    if (harness.offline) throw new TypeError('Network unavailable');
    const url = new URL(typeof input === 'string' ? input : input.url);
    const path = url.pathname.slice(new URL(scope).pathname.length);
    if (network) return network(path, input);
    return new Response(files[path] ?? 'Not found', { status: Object.hasOwn(files, path) ? 200 : 404 });
  };
  runInNewContext(workerSource, { self, caches, fetch, URL, Request, Response, crypto: webcrypto, Uint8Array });
  harness.dispatch = async (type, options = {}) => {
    const pending = [];
    let response;
    handlers.get(type)({ ...options, waitUntil(promise) { pending.push(promise); }, respondWith(promise) { response = promise; } });
    await Promise.all(pending);
    return response === undefined ? undefined : await response;
  };
  harness.navigate = (id, path = '') => harness.dispatch('fetch', {
    request: { url: new URL(path, scope).href, method: 'GET', mode: 'navigate' },
    resultingClientId: id, clientId: ''
  });
  harness.asset = (id, path) => harness.dispatch('fetch', {
    request: new Request(new URL(path, scope)), clientId: id
  });
  harness.message = async (id, type, url = scope) => {
    let reply;
    await harness.dispatch('message', {
      source: { id, url }, data: { type }, ports: [{ postMessage(value) { reply = value; } }]
    });
    return reply;
  };
  return harness;
}

test('release hashes are deterministic and include worker code, assets and license', async t => {
  const directory = await mkdtemp(join(tmpdir(), 'ttr-pwa-'));
  t.after(() => rm(directory, { recursive: true, force: true }));
  await mkdir(join(directory, 'src/pwa'), { recursive: true });
  await mkdir(join(directory, 'src/tests'), { recursive: true });
  await writeFile(join(directory, 'index.html'), '<html>TTR</html>');
  await writeFile(join(directory, 'src/pwa/worker.js'), 'first worker');
  await writeFile(join(directory, 'src/game.js'), 'first game');
  await writeFile(join(directory, 'LICENSE'), 'MIT');
  await writeFile(join(directory, 'src/tests/test.js'), 'not shipped');
  const first = await writeRelease(directory);
  assert.deepEqual(await writeRelease(directory, true), first);
  assert.ok(first.assets.some(asset => asset.url === 'LICENSE'));
  assert.ok(first.assets.every(asset => !asset.url.includes('tests/')));
  await writeFile(join(directory, 'src/pwa/worker.js'), 'changed worker');
  const second = await buildRelease(directory);
  assert.notEqual(second.version, first.version);
  await assert.rejects(writeRelease(directory, true), /stale/);
  await writeRelease(directory);
  assert.deepEqual(await writeRelease(directory, true), second);
});

test('build stamps changed asset URLs, cascades icon hashes through the manifest and remains stable', async t => {
  const directory = await mkdtemp(join(tmpdir(), 'ttr-pwa-urls-'));
  t.after(() => rm(directory, { recursive: true, force: true }));
  await mkdir(join(directory, 'src/pwa'), { recursive: true });
  await mkdir(join(directory, 'src/assets'), { recursive: true });
  const html = '<a href="./index.html">Board</a><script src="./src/game.js?v=stale"></script>' +
    '<link rel="manifest" href="./src/pwa/manifest.webmanifest">';
  const manifest = JSON.stringify({ start_url: '../../', icons: [{ src: '../assets/icon.png' }] });
  await writeFile(join(directory, 'index.html'), html);
  await writeFile(join(directory, 'src/pwa/manifest.webmanifest'), manifest);
  await writeFile(join(directory, 'src/pwa/worker.js'), 'worker code');
  await writeFile(join(directory, 'src/game.js'), 'old game code');
  await writeFile(join(directory, 'src/assets/icon.png'), 'old icon bytes');

  const prepared = await buildRelease(directory);
  assert.equal(await readFile(join(directory, 'index.html'), 'utf8'), html, 'Preparing hashes must not write files');
  assert.equal(await readFile(join(directory, 'src/pwa/manifest.webmanifest'), 'utf8'), manifest);
  const first = await writeRelease(directory);
  assert.deepEqual(first, prepared);
  const firstHTML = await readFile(join(directory, 'index.html'), 'utf8');
  const firstManifest = await readFile(join(directory, 'src/pwa/manifest.webmanifest'), 'utf8');
  assert.ok(firstHTML.includes('./src/game.js?v=' + hash('old game code')));
  assert.ok(firstHTML.includes('./src/pwa/manifest.webmanifest?v=' + hash(firstManifest)));
  assert.ok(firstHTML.includes('href="./index.html"'), 'The entry point must not hash itself');
  assert.equal(JSON.parse(firstManifest).icons[0].src, '../assets/icon.png?v=' + hash('old icon bytes'));
  assert.deepEqual(await writeRelease(directory), first, 'A second build must not change its own hashes');
  assert.deepEqual(await writeRelease(directory, true), first);

  await writeFile(join(directory, 'src/game.js'), 'new game code');
  await assert.rejects(writeRelease(directory, true), /index\.html is stale/);
  const second = await writeRelease(directory);
  assert.notEqual(second.version, first.version);
  const secondHTML = await readFile(join(directory, 'index.html'), 'utf8');
  assert.ok(secondHTML.includes('./src/game.js?v=' + hash('new game code')));
  assert.ok(!secondHTML.includes(hash('old game code')));

  await writeFile(join(directory, 'src/assets/icon.png'), 'new icon bytes');
  await assert.rejects(writeRelease(directory, true), /stale/);
  const third = await writeRelease(directory);
  const thirdHTML = await readFile(join(directory, 'index.html'), 'utf8');
  const thirdManifest = await readFile(join(directory, 'src/pwa/manifest.webmanifest'), 'utf8');
  assert.equal(JSON.parse(thirdManifest).icons[0].src, '../assets/icon.png?v=' + hash('new icon bytes'));
  assert.ok(thirdHTML.includes('./src/pwa/manifest.webmanifest?v=' + hash(thirdManifest)));
  assert.equal(third.assets.find(asset => asset.url === 'index.html').sha256, hash(thirdHTML));
  assert.deepEqual(await writeRelease(directory), third);
  assert.deepEqual(await writeRelease(directory, true), third);
});

test('a missing HTML dependency stops the build instead of emitting a broken versioned URL', async t => {
  const directory = await mkdtemp(join(tmpdir(), 'ttr-pwa-missing-'));
  t.after(() => rm(directory, { recursive: true, force: true }));
  await mkdir(join(directory, 'src'), { recursive: true });
  await writeFile(join(directory, 'index.html'), '<script src="./src/missing.js"></script>');
  await assert.rejects(buildRelease(directory), /Missing local dependency in index\.html/);
});

test('manifest start, scope and PNG icons resolve at both root and repository paths', async () => {
  const manifest = JSON.parse(await readFile(new URL('src/pwa/manifest.webmanifest', root)));
  assert.equal(manifest.display, 'standalone');
  assert.equal(manifest.id, undefined, 'Identity follows the portable start URL');
  for (const prefix of ['/', '/tic-tac-toe-random/', '/games/new-name/']) {
    const base = new URL(prefix + 'src/pwa/manifest.webmanifest', 'https://example.test');
    assert.equal(new URL(manifest.start_url, base).pathname, prefix);
    assert.equal(new URL(manifest.scope, base).pathname, prefix);
    for (const icon of manifest.icons) {
      assert.ok(new URL(icon.src, base).pathname.startsWith(prefix + 'src/assets/icons/'));
      const local = new URL(icon.src, new URL('src/pwa/manifest.webmanifest', root));
      local.search = '';
      local.hash = '';
      const bytes = await readFile(local);
      assert.equal(bytes.subarray(1, 4).toString(), 'PNG');
      assert.equal(bytes.readUInt32BE(16) + 'x' + bytes.readUInt32BE(20), icon.sizes);
    }
  }
  assert.ok(manifest.icons.some(icon => icon.purpose === 'maskable'));
});

test('every local entry-point dependency is part of the offline release', async () => {
  const release = await buildRelease();
  const assets = new Set(release.assets.map(asset => asset.url));
  const html = await readFile(new URL('index.html', root), 'utf8');
  for (const match of html.matchAll(/(?:src|href)="\.\/([^"#]+)"/g)) {
    const path = match[1].split('?', 1)[0];
    assert.ok(assets.has(path), 'Missing offline dependency: ' + path);
  }
});

test('bad HTTP responses and mixed-deployment hashes leave the previous offline release intact', async t => {
  for (const failure of ['http', 'hash']) await t.test(failure, async () => {
    const caches = memoryCaches();
    const old = workerHarness({ files: { 'index.html': 'old', 'src/game.js': 'old code' }, caches });
    await old.dispatch('install');
    await old.dispatch('activate');
    const candidate = workerHarness({
      files: { 'index.html': 'new', 'src/game.js': 'new code' }, caches,
      network: path => new Response(path === 'index.html' ? 'new' : 'incorrect bytes', {
        status: path === 'src/game.js' && failure === 'http' ? 503 : 200
      })
    });
    await assert.rejects(candidate.dispatch('install'), failure === 'http' ? /HTTP 503/ : /Content changed/);
    assert.equal(candidate.skips, 0);
    assert.ok(!(await caches.keys()).some(name => name.endsWith(candidate.release.version)));
    old.offline = true;
    assert.equal(await (await old.navigate('saved-game')).text(), 'old');
    assert.equal(await (await old.asset('saved-game', 'src/game.js')).text(), 'old code');
  });
});

test('cached cold launches and query-string URLs work offline at root and nested paths', async () => {
  for (const scope of ['https://example.test/', 'https://example.test/games/tic-tac-toe-random/']) {
    const worker = workerHarness({ scope, files: { 'index.html': '<h1>Tic Tac Random</h1>', 'src/game.js': 'run();' } });
    await worker.dispatch('install');
    await worker.dispatch('activate');
    const before = worker.requests;
    worker.offline = true;
    assert.equal(await (await worker.navigate('offline-window', '?launch=pwa')).text(), '<h1>Tic Tac Random</h1>');
    assert.equal(await (await worker.asset('offline-window', 'src/game.js?v=anything')).text(), 'run();');
    assert.equal(await (await worker.navigate('second-window', 'index.html')).text(), '<h1>Tic Tac Random</h1>');
    assert.equal(worker.requests, before);
  }
});

test('a missing cached asset is hash-verified and restored for subsequent offline launches', async () => {
  const worker = workerHarness({ files: { 'index.html': 'game', 'src/game.js': 'play();' } });
  await worker.dispatch('install');
  await worker.dispatch('activate');
  await worker.navigate('player');
  const cache = await worker.caches.open('ttr:%2Ftic-tac-toe-random%2F:release:' + worker.release.version);
  await cache.delete('https://example.test/tic-tac-toe-random/src/game.js');
  const before = worker.requests;
  assert.equal(await (await worker.asset('player', 'src/game.js')).text(), 'play();');
  assert.equal(worker.requests, before + 1);
  worker.offline = true;
  assert.equal(await (await worker.asset('player', 'src/game.js')).text(), 'play();');
  assert.equal(worker.requests, before + 1);
});

test('updates keep each open window on its release and prune only unused older caches in their own scope', async () => {
  const caches = memoryCaches();
  const clients = [{ id: 'old-window', url: 'https://example.test/tic-tac-toe-random/' }];
  const old = workerHarness({ files: { 'index.html': 'old page', 'src/removed.js': 'old module' }, caches, clients });
  await old.dispatch('install');
  await old.dispatch('activate');
  await old.navigate('old-window');
  const current = workerHarness({ files: { 'index.html': 'new page', 'src/game.js': 'new module' }, caches, clients });
  await current.dispatch('install');
  assert.equal(current.skips, 0, 'Downloading an update does not activate it');
  assert.equal((await current.message('old-window', 'TTR_APPLY_UPDATE')).accepted, true);
  await current.dispatch('activate');
  current.offline = true;
  assert.equal(await (await current.asset('old-window', 'src/removed.js')).text(), 'old module');
  clients.push({ id: 'new-window', url: 'https://example.test/tic-tac-toe-random/' });
  assert.equal(await (await current.navigate('new-window')).text(), 'new page');
  assert.equal(await (await current.asset('new-window', 'src/game.js')).text(), 'new module');
  const oldInfo = await current.message('old-window', 'TTR_STATUS');
  assert.equal(oldInfo.version, old.release.version);
  assert.equal(oldInfo.availableVersion, current.release.version);
  assert.ok((await caches.keys()).some(name => name.endsWith(old.release.version)));

  const waiting = workerHarness({ files: { 'index.html': 'waiting page' }, caches, clients });
  await waiting.dispatch('install');
  const unrelated = 'ttr:%2Fanother-game%2F:release:' + old.release.version;
  await caches.open(unrelated);
  clients.shift();
  await current.message('new-window', 'TTR_STATUS');
  const names = await caches.keys();
  assert.ok(!names.includes('ttr:%2Ftic-tac-toe-random%2F:release:' + old.release.version));
  assert.ok(names.includes(unrelated));
  assert.ok(names.some(name => name.endsWith(waiting.release.version)), 'A waiting update must not be pruned');
});

test('worker installation never forces activation, and outside-scope messages and requests are ignored', async () => {
  const worker = workerHarness({ files: { 'index.html': 'game' } });
  await worker.dispatch('install');
  assert.equal(worker.skips, 0);
  assert.equal(await worker.message('unrelated', 'TTR_APPLY_UPDATE', 'https://example.test/other/'), undefined);
  assert.equal(worker.skips, 0);
  for (const request of [
    new Request('https://other.test/tic-tac-toe-random/index.html'),
    new Request('https://example.test/other/index.html'),
    new Request('https://example.test/tic-tac-toe-random/index.html', { method: 'POST' })
  ]) assert.equal(await worker.dispatch('fetch', { request, clientId: 'player' }), undefined);
  assert.equal((await worker.message('player', 'TTR_APPLY_UPDATE')).accepted, true);
  assert.equal(worker.skips, 1);
});

function appHarness({ file = false, failFirst = false, forbiddenWorkerGetter = false } = {}) {
  const harness = { reloads: 0, registrations: 0, canReload: true, snapshots: [] };
  const window = new EventTarget();
  const document = new EventTarget();
  const location = {
    href: file ? 'file:///game/index.html' : 'https://example.test/tic-tac-toe-random/index.html',
    protocol: file ? 'file:' : 'https:',
    reload() { harness.reloads++; }
  };
  document.currentScript = { src: new URL('./src/pwa/app.js', location.href).href };
  document.hidden = false;
  const displayMode = new EventTarget();
  displayMode.matches = false;
  const worker = version => {
    const value = new EventTarget();
    value.state = 'activated';
    value.postMessage = (data, ports) => ports[0].postMessage(data.type === 'TTR_STATUS' ?
      { ready: true, version, availableVersion: version } : { accepted: true });
    return value;
  };
  const old = worker('a'.repeat(64));
  const registration = new EventTarget();
  Object.assign(registration, { active: old, installing: null, waiting: null, update: async () => {} });
  const container = new EventTarget();
  container.controller = old;
  container.register = async (_url, options) => {
    harness.registrations++;
    assert.equal(options.scope, 'https://example.test/tic-tac-toe-random/');
    assert.equal(options.updateViaCache, 'none');
    if (failFirst && harness.registrations === 1) throw new Error('Temporary network failure');
    return registration;
  };
  if (failFirst) container.controller = null;
  const navigator = { onLine: true, serviceWorker: container };
  if (forbiddenWorkerGetter) Object.defineProperty(navigator, 'serviceWorker', { get() { throw new Error('SecurityError'); } });
  const context = {
    window, document, navigator, location, matchMedia: () => displayMode,
    isSecureContext: true, URL, AbortController, MessageChannel, setTimeout, clearTimeout
  };
  runInNewContext(appSource, context);
  harness.app = new context.TTR.OfflineApp({
    canReload: () => harness.canReload,
    onChange: state => harness.snapshots.push(state)
  });
  Object.assign(harness, { window, navigator, container, registration, worker });
  return harness;
}

async function settle(predicate) {
  for (let attempt = 0; attempt < 30; attempt++) {
    if (predicate()) return;
    await new Promise(resolve => setTimeout(resolve, 1));
  }
  assert.ok(predicate(), 'Asynchronous worker response did not arrive');
}

test('file URLs keep running without touching a forbidden service-worker getter', async t => {
  const harness = appHarness({ file: true, forbiddenWorkerGetter: true });
  t.after(() => harness.app.dispose());
  await harness.app.start();
  assert.equal(harness.app.state.status, 'unsupported');
  assert.equal(harness.app.state.reason, 'file');
  assert.equal(harness.registrations, 0);
  assert.equal(await harness.app.install(), 'unavailable');
});

test('retry installs after a failed first registration, without reloading the current game', async t => {
  const harness = appHarness({ failFirst: true });
  t.after(() => harness.app.dispose());
  await harness.app.start();
  assert.equal(harness.app.state.status, 'error');
  assert.equal(await harness.app.checkForUpdate(), true);
  await settle(() => harness.app.state.status === 'ready');
  assert.equal(harness.registrations, 2);
  assert.equal(harness.reloads, 0);
});

test('a change activated in another window waits for this player to finish and explicitly apply it', async t => {
  const harness = appHarness();
  t.after(() => harness.app.dispose());
  await harness.app.start();
  await settle(() => harness.app.state.status === 'ready');
  harness.canReload = false;
  harness.container.controller = harness.worker('b'.repeat(64));
  harness.container.dispatchEvent(new Event('controllerchange'));
  await settle(() => harness.app.state.reloadPending);
  assert.equal(harness.reloads, 0);
  assert.equal(await harness.app.applyUpdate(), false);
  harness.canReload = true;
  assert.equal(await harness.app.applyUpdate(), true);
  assert.equal(harness.reloads, 1);
});

test('install controls use the browser prompt only from the player action and otherwise return manual instructions', async t => {
  const harness = appHarness();
  t.after(() => harness.app.dispose());
  await harness.app.start();
  await settle(() => harness.app.state.status === 'ready');
  assert.equal(await harness.app.install(), 'manual');
  let prompts = 0;
  const event = new Event('beforeinstallprompt', { cancelable: true });
  event.prompt = async () => { prompts++; return { outcome: 'dismissed' }; };
  harness.window.dispatchEvent(event);
  assert.equal(event.defaultPrevented, true);
  assert.equal(harness.app.state.canInstall, true);
  assert.equal(prompts, 0);
  assert.equal(await harness.app.install(), 'dismissed');
  assert.equal(prompts, 1);
  assert.equal(harness.app.state.canInstall, false);
});
