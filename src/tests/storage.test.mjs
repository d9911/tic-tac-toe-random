import test from 'node:test';
import assert from 'node:assert/strict';
import '../storage.js';

const { Store } = globalThis.TTR;
const entry = (id = 'round-1', overrides = {}) => ({
  id, mode: 'random', rule: 'classic', opponent: 'cpu', level: 'smart', human: 'X',
  winner: 'X', status: 'won', assisted: false, day: '2026-12-15', at: 1797292800000,
  ...overrides
});
const session = overrides => ({
  id: 'active-round', mode: 'random', rule: 'orbit', seed: 0xFFFFFFFF,
  opponent: 'cpu', level: 'expert', human: 'O', day: '2026-12-15', moves: [0, 4], assisted: false,
  ...overrides
});
function memory(initial = null) {
  let value = initial;
  return { getItem: () => value, setItem: (_, text) => { value = text; } };
}
const snapshot = profile => JSON.stringify(profile);

test('default profiles have independent nested state and the expected first visit settings', () => {
  const first = Store.defaults(), second = Store.defaults();
  assert.equal(first.version, 1);
  assert.deepEqual(first.settings, {
    lang: 'en', theme: 'system', sound: false, opponent: 'cpu', level: 'smart',
    mode: 'random', human: 'X', rule: 'classic'
  });
  first.settings.lang = 'ru'; first.history.push(entry()); first.stats.wins = 3;
  assert.equal(second.settings.lang, 'en');
  assert.equal(second.stats.wins, 0); assert.deepEqual(second.history, []);
});

test('settings and progress round-trip while invalid saved fields fall back safely', () => {
  const disk = memory(), profile = Store.defaults();
  profile.settings.lang = 'ko'; profile.settings.theme = 'dark'; profile.onboarded = true;
  Store.record(profile, entry());
  assert.equal(Store.save(profile, disk), true);
  const restored = Store.load(disk);
  assert.equal(restored.settings.lang, 'ko'); assert.equal(restored.settings.theme, 'dark');
  assert.equal(restored.stats.wins, 1); assert.equal(restored.onboarded, true);
  restored.settings.lang = 'es';
  assert.equal(Store.save(restored, disk), true);
  assert.equal(Store.load(disk).settings.lang, 'es');
  disk.setItem(Store.KEY, JSON.stringify({
    version: 1, settings: { lang: 'xx', theme: 'unknown', sound: 'yes', level: 'legend', human: 'Z' },
    stats: { wins: -1, losses: Number.MAX_SAFE_INTEGER + 1, draws: '2', localGames: 4 },
    history: [entry('bad-day', { day: ['2026-12-15'] })],
    daily: { '2026-02-29': { won: true, assisted: false, attempts: 1 } }, seenIds: [null, 'good-id', '=formula']
  }));
  const clean = Store.load(disk);
  assert.deepEqual(clean.settings, Store.defaults().settings);
  assert.deepEqual(clean.stats, { wins: 0, losses: 0, draws: 0, localGames: 4 });
  assert.deepEqual(clean.history, []); assert.deepEqual(clean.daily, {});
  assert.deepEqual(clean.seenIds, ['good-id']);
});

test('denied or corrupt local storage never prevents a playable default profile', () => {
  const denied = { getItem() { throw new Error('denied'); }, setItem() { throw new Error('denied'); } };
  assert.deepEqual(Store.load(denied), Store.defaults());
  assert.equal(Store.save(Store.defaults(), denied), false);
  for (const text of ['broken', 'null', '[]', '{}', '{"version":2}']) {
    assert.deepEqual(Store.load(memory(text)), Store.defaults());
  }
});

test('an older app does not overwrite a future saved profile', () => {
  const text = JSON.stringify({ version: 2, valuable: 'newer data' });
  const disk = memory(text);
  assert.equal(Store.save(Store.defaults(), disk), false);
  assert.equal(disk.getItem(Store.KEY), text);
});

test('sessions keep legal shape; move legality is deliberately left to replay', () => {
  const profile = Store.defaults();
  profile.session = session({ moves: [0, 0, 4] });
  const disk = memory(); Store.save(profile, disk);
  assert.deepEqual(Store.load(disk).session, profile.session);
  for (const change of [
    { seed: -1 }, { seed: 0x100000000 }, { moves: [9] }, { moves: ['0'] },
    { moves: Array(10).fill(0) }, { day: ['2026-12-15'] }, { day: '2026-02-29' },
    { assisted: 1 }, { id: '' }, { mode: 'online' }
  ]) {
    const raw = { ...Store.defaults(), session: session(change) };
    assert.equal(Store.load(memory(JSON.stringify(raw))).session, null);
  }
  assert.ok(Store.load(memory(JSON.stringify({ ...Store.defaults(), session: session({ day: '2024-02-29', seed: 0 }) }))).session);
});

test('ordinary CPU, local and daily results have separate counters', () => {
  const profile = Store.defaults();
  Store.record(profile, entry('win'));
  Store.record(profile, entry('loss', { winner: 'O' }));
  Store.record(profile, entry('draw', { status: 'draw', winner: null }));
  Store.record(profile, entry('play-as-o', { human: 'O', winner: 'O' }));
  Store.record(profile, entry('local', { opponent: 'local', winner: 'O' }));
  Store.record(profile, entry('daily', { mode: 'daily' }));
  assert.deepEqual(profile.stats, { wins: 2, losses: 1, draws: 1, localGames: 1 });
  assert.deepEqual(profile.daily['2026-12-15'], { won: true, assisted: false, attempts: 1 });
  assert.equal(profile.history.length, 6);
});

test('a later attempt never replaces an unassisted daily win with a weaker result', () => {
  const profile = Store.defaults();
  Store.record(profile, entry('d1', { mode: 'daily', assisted: true }));
  assert.deepEqual(profile.daily['2026-12-15'], { won: true, assisted: true, attempts: 1 });
  Store.record(profile, entry('d2', { mode: 'daily', winner: 'O' }));
  assert.equal(profile.daily['2026-12-15'].assisted, true);
  Store.record(profile, entry('d3', { mode: 'daily' }));
  Store.record(profile, entry('d4', { mode: 'daily', assisted: true }));
  Store.record(profile, entry('d5', { mode: 'daily', status: 'draw', winner: null }));
  assert.deepEqual(profile.daily['2026-12-15'], { won: true, assisted: false, attempts: 5 });
  assert.deepEqual(profile.stats, Store.defaults().stats);
});

test('deduplication survives reload long after a result leaves the forty-round journal', () => {
  const profile = Store.defaults(), disk = memory();
  for (let index = 0; index < 180; index++) Store.record(profile, entry('game-' + index, { at: index }));
  assert.equal(profile.history.length, 40);
  assert.ok(!profile.history.some(item => item.id === 'game-0'));
  Store.save(profile, disk);
  const restored = Store.load(disk);
  assert.equal(Store.record(restored, entry('game-0')), false);
  assert.equal(restored.stats.wins, 180);
  assert.equal(restored.seenIds.length, 180);
});

test('long histories stay bounded while retaining more than 120 outcome IDs', () => {
  const profile = Store.defaults();
  for (let index = 0; index < 400; index++) Store.record(profile, entry('game-' + index, { at: index }));
  assert.equal(profile.history.length, 40); assert.equal(profile.seenIds.length, 256);
  assert.equal(profile.stats.wins, 400);
  for (let index = 280; index < 400; index++) assert.equal(Store.record(profile, entry('game-' + index)), false);
});

test('invalid outcomes cannot mutate a profile or introduce misleading statistics', () => {
  const profile = Store.defaults(), before = snapshot(profile);
  for (const change of [
    { id: '=command' }, { id: 'x'.repeat(129) }, { day: ['2026-12-15'] }, { day: '2026-13-01' },
    { mode: 'internet' }, { rule: 'unknown' }, { opponent: 'server' }, { level: 'impossible' },
    { human: '?' }, { winner: null }, { status: 'draw', winner: 'X' }, { assisted: 'no' },
    { at: -1 }, { at: Infinity }, { at: Number.MAX_SAFE_INTEGER }
  ]) {
    assert.equal(Store.record(profile, entry('invalid', change)), false);
    assert.equal(snapshot(profile), before);
  }
});

test('changing a preference in an old tab keeps newer progress from another tab', () => {
  const disk = memory(), first = Store.load(disk), stale = Store.load(disk);
  Store.record(first, entry('other-tab-win'));
  Store.record(first, entry('other-tab-daily', { mode: 'daily' }));
  first.onboarded = true; Store.save(first, disk);
  stale.settings.lang = 'ru';
  assert.equal(Store.save(stale, disk), true);
  const restored = Store.load(disk);
  assert.equal(restored.stats.wins, 1); assert.equal(restored.daily['2026-12-15'].won, true);
  assert.equal(restored.history.length, 2); assert.equal(restored.onboarded, true);
  assert.equal(restored.settings.lang, 'ru');
  assert.equal(stale.stats.wins, 1);
});

test('independent outcomes from stale tabs are both counted and repeated saves are harmless', () => {
  const disk = memory(), first = Store.load(disk), second = Store.load(disk);
  Store.record(first, entry('first-win'));
  Store.record(second, entry('second-win'));
  Store.save(first, disk); Store.save(second, disk); Store.save(first, disk); Store.save(second, disk);
  assert.equal(Store.load(disk).stats.wins, 2);
  assert.equal(Store.load(disk).history.length, 2);
});

test('the same finished session in two tabs counts once, including daily attempts', () => {
  const disk = memory(), first = Store.load(disk), second = Store.load(disk);
  for (const profile of [first, second]) {
    Store.record(profile, entry('same-round'));
    Store.record(profile, entry('same-daily', { mode: 'daily' }));
  }
  Store.save(first, disk); Store.save(second, disk);
  const restored = Store.load(disk);
  assert.equal(restored.stats.wins, 1); assert.equal(restored.daily['2026-12-15'].attempts, 1);
  assert.equal(restored.history.length, 2);
});

test('retrying a failed write preserves pending outcomes without double counting', () => {
  const disk = memory(); let blocked = true;
  const flaky = { getItem: disk.getItem, setItem(key, text) { if (blocked) throw new Error('quota'); disk.setItem(key, text); } };
  const profile = Store.defaults(), other = Store.defaults();
  Store.record(profile, entry('pending'));
  assert.equal(Store.save(profile, flaky), false);
  Store.record(other, entry('other')); Store.save(other, disk);
  blocked = false;
  assert.equal(Store.save(profile, flaky), true);
  assert.equal(Store.save(profile, flaky), true);
  assert.equal(Store.load(disk).stats.wins, 2);
});

test('progress exports contain portable results, not preferences or an active session', () => {
  const profile = Store.defaults(); profile.settings.lang = 'ko'; profile.session = session();
  Store.record(profile, entry());
  const file = JSON.parse(Store.exportProgress(profile));
  assert.equal(file.format, 'ttr-progress'); assert.equal(file.version, 1);
  assert.equal(file.progress.stats.wins, 1);
  assert.equal(file.progress.settings, undefined); assert.equal(file.progress.session, undefined);
});

test('imports are pure, preserve current settings/session and merge maxima without repeated inflation', () => {
  const source = Store.defaults(), current = Store.defaults();
  Store.record(source, entry('source-win'));
  Store.record(source, entry('source-daily', { mode: 'daily' }));
  source.stats.wins = 20; source.onboarded = true;
  Store.record(current, entry('current-win'));
  Store.record(current, entry('current-daily', { mode: 'daily', assisted: true }));
  current.stats.wins = 7; current.stats.draws = 12;
  current.settings.lang = 'ru'; current.session = session();
  const before = snapshot(current);
  const imported = Store.importProgress(current, Store.exportProgress(source));
  assert.equal(snapshot(current), before);
  assert.notEqual(imported, current);
  assert.deepEqual(imported.settings, current.settings); assert.deepEqual(imported.session, current.session);
  assert.equal(imported.stats.wins, 20); assert.equal(imported.stats.draws, 12);
  assert.equal(imported.daily['2026-12-15'].assisted, false);
  assert.equal(imported.daily['2026-12-15'].attempts, 1);
  assert.equal(imported.history.length, 4); assert.equal(imported.onboarded, true);
  const repeated = Store.importProgress(imported, Store.exportProgress(source));
  assert.deepEqual(repeated, imported);
});

test('invalid imports are rejected before any mutation, including array dates and hostile keys', () => {
  const profile = Store.defaults(); Store.record(profile, entry('current'));
  const before = snapshot(profile);
  const clean = JSON.parse(Store.exportProgress(profile));
  const changed = change => {
    const file = structuredClone(clean); change(file); return JSON.stringify(file);
  };
  const invalid = [
    'null', '[]', '{}', 'not json',
    changed(file => { file.version = 2; }),
    changed(file => { file.progress.stats.wins = -1; }),
    changed(file => { file.progress.stats.wins = '100'; }),
    changed(file => { file.progress.history[0].day = ['2026-12-15']; }),
    changed(file => { file.progress.history[0].day = '2026-02-29'; }),
    changed(file => { file.progress.history[0].at = Number.MAX_SAFE_INTEGER; }),
    changed(file => { file.progress.seenIds = []; }),
    changed(file => { file.progress.seenIds.push(file.progress.seenIds[0]); }),
    changed(file => { file.progress.history.push(file.progress.history[0]); }),
    changed(file => { file.progress.daily['2026-13-01'] = { won: false, assisted: false, attempts: 1 }; }),
    changed(file => { file.progress.daily['2026-12-15'] = { won: true, assisted: false, attempts: 0 }; }),
    changed(file => { file.progress.daily = JSON.parse('{"__proto__":{"won":true,"assisted":false,"attempts":1}}'); }),
    'x'.repeat(Store.MAX_BACKUP_SIZE + 1),
    JSON.stringify({ padding: '한'.repeat(100000) })
  ];
  for (const text of invalid) {
    assert.throws(() => Store.importProgress(profile, text), /invalidProgress/);
    assert.equal(snapshot(profile), before);
  }
  assert.equal({}.won, undefined);
});

test('importing forged settings or session fields does not overwrite the current game', () => {
  const profile = Store.defaults(); profile.settings.lang = 'ko'; profile.session = session();
  const file = JSON.parse(Store.exportProgress(profile));
  file.settings = { lang: 'ru' }; file.progress.settings = { theme: 'dark' };
  file.progress.session = session({ id: 'different-round' });
  const restored = Store.importProgress(profile, JSON.stringify(file));
  assert.deepEqual(restored.settings, profile.settings); assert.deepEqual(restored.session, profile.session);
});
