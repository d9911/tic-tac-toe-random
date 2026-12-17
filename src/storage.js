(() => {
  'use strict';
  const TTR = globalThis.TTR ??= {};
  const KEY = 'ttr.profile.v1';
  const VERSION = 1;
  const MAX_HISTORY = 40;
  const MAX_IDS = 256;
  const MAX_BACKUP_SIZE = 256 * 1024;
  const MODES = ['classic', 'random', 'daily'];
  const RULES = ['classic', 'blocked', 'misere', 'orbit'];
  const LEVELS = ['easy', 'smart', 'expert'];
  const MARKS = ['X', 'O'];
  const STATS = ['wins', 'losses', 'draws', 'localGames'];
  const pending = new WeakMap();
  const object = value => Boolean(value) && typeof value === 'object' && !Array.isArray(value);
  const whole = (value, max = Number.MAX_SAFE_INTEGER) => Number.isSafeInteger(value) && value >= 0 && value <= max;
  const id = value => typeof value === 'string' && /^[A-Za-z0-9._:-]{1,128}$/.test(value);
  const oneOf = (value, allowed, fallback) => allowed.includes(value) ? value : fallback;
  const add = (value, count = 1) => Math.min(Number.MAX_SAFE_INTEGER, value + count);

  function day(value) {
    if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
    const time = Date.parse(value + 'T00:00:00.000Z');
    return Number.isFinite(time) && new Date(time).toISOString().slice(0, 10) === value;
  }

  function defaults() {
    return {
      version: VERSION,
      settings: { lang: 'en', theme: 'system', sound: false, opponent: 'cpu', level: 'smart', mode: 'random', human: 'X', rule: 'classic' },
      onboarded: false,
      stats: { wins: 0, losses: 0, draws: 0, localGames: 0 },
      daily: {}, history: [], seenIds: [], session: null
    };
  }

  function cleanSettings(value) {
    const settings = object(value) ? value : {};
    return {
      lang: oneOf(settings.lang, ['en', 'ru', 'ko', 'es'], 'en'),
      theme: oneOf(settings.theme, ['dark', 'light', 'system'], 'system'),
      sound: typeof settings.sound === 'boolean' ? settings.sound : false,
      opponent: oneOf(settings.opponent, ['cpu', 'local'], 'cpu'),
      level: oneOf(settings.level, LEVELS, 'smart'),
      mode: oneOf(settings.mode, MODES, 'random'),
      human: oneOf(settings.human, MARKS, 'X'),
      rule: oneOf(settings.rule, RULES, 'classic')
    };
  }

  function matchFields(value) {
    return object(value) && id(value.id) && MODES.includes(value.mode) && RULES.includes(value.rule) &&
      ['cpu', 'local'].includes(value.opponent) && LEVELS.includes(value.level) && MARKS.includes(value.human) &&
      day(value.day) && typeof value.assisted === 'boolean';
  }

  function cleanSession(value) {
    if (!matchFields(value) || !whole(value.seed, 0xFFFFFFFF) || !Array.isArray(value.moves) ||
        value.moves.length > 9 || !value.moves.every(move => whole(move, 8))) return null;
    return {
      id: value.id, mode: value.mode, rule: value.rule, seed: value.seed,
      opponent: value.opponent, level: value.level, human: value.human,
      day: value.day, moves: [...value.moves], assisted: value.assisted
    };
  }

  function cleanEntry(value) {
    if (!matchFields(value) || !whole(value.at, 8_640_000_000_000_000) ||
        !(value.status === 'won' && MARKS.includes(value.winner) || value.status === 'draw' && value.winner === null)) return null;
    return {
      id: value.id, mode: value.mode, rule: value.rule, opponent: value.opponent,
      level: value.level, human: value.human, winner: value.winner, status: value.status,
      assisted: value.assisted, day: value.day, at: value.at
    };
  }

  function cleanStats(value) {
    return Object.fromEntries(STATS.map(key => [key, object(value) && whole(value[key]) ? value[key] : 0]));
  }

  function cleanDay(value) {
    if (!object(value) || typeof value.won !== 'boolean' || typeof value.assisted !== 'boolean' ||
        !whole(value.attempts) || value.won && value.attempts === 0 || !value.won && value.assisted) return null;
    return { won: value.won, assisted: value.assisted, attempts: value.attempts };
  }

  function cleanDaily(value) {
    const daily = {};
    if (!object(value)) return daily;
    for (const [date, result] of Object.entries(value)) {
      const clean = cleanDay(result);
      if (day(date) && clean) daily[date] = clean;
    }
    return daily;
  }

  function mergeHistory(first, second = []) {
    const entries = new Map();
    for (const value of [...first, ...second]) {
      const entry = cleanEntry(value);
      if (entry && !entries.has(entry.id)) entries.set(entry.id, entry);
    }
    return [...entries.values()].sort((a, b) => b.at - a.at || a.id.localeCompare(b.id)).slice(0, MAX_HISTORY);
  }

  function seenIds(history, ...groups) {
    return [...new Set([...history.map(entry => entry.id), ...groups.flat()].filter(id))].slice(0, MAX_IDS);
  }

  function cleanProfile(value) {
    if (!object(value) || value.version !== VERSION) return defaults();
    const history = mergeHistory(Array.isArray(value.history) ? value.history : []);
    return {
      version: VERSION,
      settings: cleanSettings(value.settings),
      onboarded: value.onboarded === true,
      stats: cleanStats(value.stats),
      daily: cleanDaily(value.daily), history,
      seenIds: seenIds(history, Array.isArray(value.seenIds) ? value.seenIds : []),
      session: cleanSession(value.session)
    };
  }

  function read(storage) {
    const raw = storage.getItem(KEY);
    let value;
    try { value = JSON.parse(raw ?? 'null'); } catch { value = null; }
    return { raw, value, profile: cleanProfile(value) };
  }

  function load(storage) {
    try { return read(storage ?? globalThis.localStorage).profile; }
    catch { return defaults(); }
  }

  function mergeDay(first, second) {
    const won = first.won || second.won;
    const unassisted = first.won && !first.assisted || second.won && !second.assisted;
    return { won, assisted: won && !unassisted, attempts: Math.max(first.attempts, second.attempts) };
  }

  function mergeProgress(current, incoming) {
    const daily = cleanDaily(current.daily);
    for (const [date, result] of Object.entries(incoming.daily)) {
      daily[date] = daily[date] ? mergeDay(daily[date], result) : { ...result };
    }
    const history = mergeHistory(current.history, incoming.history);
    return {
      onboarded: current.onboarded || incoming.onboarded,
      stats: Object.fromEntries(STATS.map(key => [key, Math.max(current.stats[key], incoming.stats[key])])),
      daily, history,
      seenIds: seenIds(history, current.seenIds, incoming.seenIds)
    };
  }

  function statFor(entry) {
    if (entry.mode === 'daily') return null;
    if (entry.opponent === 'local') return 'localGames';
    return entry.status === 'draw' ? 'draws' : entry.winner === entry.human ? 'wins' : 'losses';
  }

  function save(profile, storage) {
    if (!object(profile) || profile.version !== VERSION) return false;
    try {
      storage ??= globalThis.localStorage;
      const disk = read(storage);
      if (object(disk.value) && whole(disk.value.version) && disk.value.version > VERSION) return false;
      const current = cleanProfile(profile);
      const progress = mergeProgress(disk.profile, current);
      const known = new Set(disk.profile.seenIds);
      const fresh = (pending.get(profile) ?? []).filter(entry => !known.has(entry.id));
      for (const key of STATS) {
        const count = fresh.filter(entry => statFor(entry) === key).length;
        progress.stats[key] = Math.max(progress.stats[key], add(disk.profile.stats[key], count));
      }
      for (const date of new Set(fresh.filter(entry => entry.mode === 'daily').map(entry => entry.day))) {
        const count = fresh.filter(entry => entry.mode === 'daily' && entry.day === date).length;
        progress.daily[date].attempts = Math.max(progress.daily[date].attempts, add(disk.profile.daily[date]?.attempts ?? 0, count));
      }
      // Pending outcomes go first so a long-lived tab cannot evict its newest deduplication IDs.
      progress.seenIds = [...new Set([...fresh.map(entry => entry.id), ...progress.seenIds])].slice(0, MAX_IDS);
      const next = { ...current, ...progress };
      const serialized = JSON.stringify(next);
      if (serialized !== disk.raw) storage.setItem(KEY, serialized);
      Object.assign(profile, progress);
      pending.delete(profile);
      return true;
    } catch { return false; }
  }

  function record(profile, value) {
    const entry = cleanEntry(value);
    if (!object(profile) || profile.version !== VERSION || !entry) return false;
    const current = cleanProfile(profile);
    if (current.seenIds.includes(entry.id)) return false;
    if (entry.mode === 'daily') {
      const previous = current.daily[entry.day] ?? { won: false, assisted: false, attempts: 0 };
      const won = entry.status === 'won' && entry.winner === entry.human;
      const result = mergeDay(previous, { won, assisted: won && entry.assisted, attempts: add(previous.attempts) });
      current.daily[entry.day] = result;
    } else {
      const key = statFor(entry);
      current.stats[key] = add(current.stats[key]);
    }
    current.history = mergeHistory([entry], current.history);
    current.seenIds = [entry.id, ...current.seenIds].slice(0, MAX_IDS);
    Object.assign(profile, {
      stats: current.stats, daily: current.daily, history: current.history, seenIds: current.seenIds
    });
    pending.set(profile, [entry, ...(pending.get(profile) ?? [])].slice(0, MAX_IDS));
    return true;
  }

  function progressData(profile) {
    const clean = cleanProfile(profile);
    return { onboarded: clean.onboarded, stats: clean.stats, daily: clean.daily, history: clean.history, seenIds: clean.seenIds };
  }

  function exportProgress(profile) {
    if (!object(profile) || profile.version !== VERSION) throw new Error('invalidProgress');
    const text = JSON.stringify({ format: 'ttr-progress', version: VERSION, progress: progressData(profile) }, null, 2) + '\n';
    if (new TextEncoder().encode(text).byteLength > MAX_BACKUP_SIZE) throw new Error('progressTooLarge');
    return text;
  }

  function importProgress(profile, text) {
    if (!object(profile) || profile.version !== VERSION || typeof text !== 'string' ||
        text.length > MAX_BACKUP_SIZE || new TextEncoder().encode(text).byteLength > MAX_BACKUP_SIZE) throw new Error('invalidProgress');
    let file;
    try { file = JSON.parse(text); } catch { throw new Error('invalidProgress'); }
    const value = file?.progress;
    if (!object(file) || file.format !== 'ttr-progress' || file.version !== VERSION || !object(value) ||
        typeof value.onboarded !== 'boolean' || !object(value.stats) || !STATS.every(key => whole(value.stats[key])) ||
        !object(value.daily) || !Object.entries(value.daily).every(([date, result]) => day(date) && cleanDay(result)) ||
        !Array.isArray(value.history) || value.history.length > MAX_HISTORY || !value.history.every(cleanEntry) ||
        new Set(value.history.map(entry => entry.id)).size !== value.history.length ||
        !Array.isArray(value.seenIds) || value.seenIds.length > MAX_IDS || !value.seenIds.every(id) ||
        new Set(value.seenIds).size !== value.seenIds.length || !value.history.every(entry => value.seenIds.includes(entry.id))) {
      throw new Error('invalidProgress');
    }
    const current = cleanProfile(profile);
    const incoming = cleanProfile({ ...value, version: VERSION });
    const result = { ...current, ...mergeProgress(current, incoming) };
    const unsaved = pending.get(profile);
    if (unsaved) pending.set(result, [...unsaved]);
    return result;
  }

  TTR.Store = { KEY, MAX_BACKUP_SIZE, defaults, load, save, record, exportProgress, importProgress };
})();
