(() => {
  'use strict';

  const { Rules, AI, Puzzles, Store, I18n, TableAudio, OfflineApp } = globalThis.TTR;
  const $ = id => document.getElementById(id);
  const cells = [...document.querySelectorAll('[data-cell]')];
  const ruleKeys = ['classic', 'blocked', 'misere', 'orbit'];
  const ruleNames = { classic: 'ruleClassic', blocked: 'ruleBlocked', misere: 'ruleMisere', orbit: 'ruleOrbit' };
  const ruleIcons = { classic: '#', blocked: '▧', misere: '↯', orbit: '↻' };
  const symbols = {
    X: '<svg class="mark" viewBox="0 0 64 64" aria-hidden="true"><path d="M15 14L50 49M49 14L15 50" stroke="currentColor"/></svg>',
    O: '<svg class="mark" viewBox="0 0 64 64" aria-hidden="true"><circle cx="32" cy="32" r="22" stroke="currentColor"/></svg>',
    '#': '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="5" y="5" width="14" height="14" rx="3"/><path d="M8 16L16 8"/></svg>'
  };
  const mediaTheme = matchMedia('(prefers-color-scheme: dark)');
  const audio = new TableAudio();
  let profile = Store.load();
  let session;
  let initial;
  let state;
  let positions = [];
  let aiTimer = null;
  let revision = 0;
  let hintIndex = null;
  let message = null;
  let toastTimer = null;
  let storageAvailable = true;
  let guideStep = 0;
  let guideFocus = null;
  let offlineState = null;

  const tr = (key, vars) => I18n.t(profile.settings.lang, key, vars);
  const today = () => new Date().toISOString().slice(0, 10);
  const coord = index => 'ABC'[index % 3] + (Math.floor(index / 3) + 1);
  const isActive = () => state?.status === 'playing' && session?.moves.length > 0;
  const modalOpen = () => Boolean(document.querySelector('dialog[open]'));
  const cpuTurn = () => session?.opponent === 'cpu' && state?.status === 'playing' && state.turn !== session.human;
  const offline = new OfflineApp({
    onChange: value => { offlineState = value; renderOffline(); },
    canReload: () => !isActive()
  });

  function randomSeed() {
    if (globalThis.crypto?.getRandomValues) return crypto.getRandomValues(new Uint32Array(1))[0];
    return Math.floor(Math.random() * 0x100000000);
  }

  function save() {
    profile.session = session ? { ...session, moves: [...session.moves] } : null;
    storageAvailable = Store.save(profile);
    $('storage-note').textContent = tr(storageAvailable ? 'savedHere' : 'storageUnavailable');
  }

  function stopComputer() {
    revision++;
    clearTimeout(aiTimer);
    aiTimer = null;
  }

  function newRound() {
    stopComputer();
    const seed = randomSeed();
    const settings = profile.settings;
    const day = today();
    const deck = ruleKeys.filter(rule => rule !== (session?.mode === 'random' ? session.rule : ''));
    const rule = settings.mode === 'random' ? deck[seed % deck.length] : 'classic';
    initial = settings.mode === 'daily' ? Puzzles.forDay(day).initial : Rules.create({ rule, seed });
    session = {
      id: `${Date.now().toString(36)}-${seed.toString(36)}-${randomSeed().toString(36)}`,
      mode: settings.mode, rule: initial.rule, seed: initial.seed,
      opponent: settings.mode === 'daily' ? 'cpu' : settings.opponent,
      level: settings.mode === 'daily' ? 'expert' : settings.level,
      human: settings.mode === 'daily' ? initial.turn : settings.human,
      day, moves: [], assisted: false
    };
    state = initial;
    positions = [initial];
    hintIndex = null;
    message = null;
    save();
    render();
    scheduleComputer();
  }

  function restoreRound(saved) {
    if (!saved) return false;
    try {
      if (saved.mode !== 'random' && saved.rule !== 'classic') return false;
      const start = saved.mode === 'daily'
        ? Puzzles.forDay(saved.day).initial
        : Rules.create({ rule: saved.rule, seed: saved.seed });
      if (saved.mode === 'daily' && (saved.human !== start.turn || saved.opponent !== 'cpu' || saved.level !== 'expert')) return false;
      const replay = [start];
      for (const index of saved.moves) {
        const previous = replay.at(-1);
        const next = Rules.play(previous, index);
        if (next === previous) return false;
        replay.push(next);
      }
      initial = start;
      positions = replay;
      state = replay.at(-1);
      session = { ...saved, moves: [...saved.moves] };
      profile.settings.mode = session.mode;
      if (session.mode !== 'daily') Object.assign(profile.settings, {
        opponent: session.opponent, level: session.level, human: session.human
      });
      if (saved.moves.length) message = { key: 'replaySaved' };
      return true;
    } catch {
      return false;
    }
  }

  function recordResult() {
    if (state.status === 'playing') return;
    Store.record(profile, {
      id: session.id, mode: session.mode, rule: session.rule, opponent: session.opponent,
      level: session.level, human: session.human, winner: state.winner,
      status: state.status, assisted: session.assisted, day: session.day, at: Date.now()
    });
  }

  function play(index, byComputer = false) {
    if (modalOpen() || (!byComputer && cpuTurn())) return;
    const next = Rules.play(state, index);
    if (next === state) return;
    const playedMark = state.turn;
    session.moves.push(index);
    state = next;
    positions.push(next);
    hintIndex = null;
    message = state.lastRotation ? { key: 'orbitTurned' } : null;
    recordResult();
    save();
    render();
    if (state.status === 'playing') audio.play(state.lastRotation ? 'orbit' : playedMark);
    else audio.play(state.status === 'draw' ? 'draw' : session.opponent === 'local' || state.winner === session.human ? 'win' : 'loss');
    scheduleComputer();
  }

  function scheduleComputer() {
    stopComputer();
    if (!cpuTurn() || modalOpen() || document.hidden) return;
    const pendingRevision = revision;
    aiTimer = setTimeout(() => {
      aiTimer = null;
      if (pendingRevision !== revision || !cpuTurn() || modalOpen() || document.hidden) return;
      const move = AI.chooseMove(state, session.level);
      if (move !== null) play(move, true);
    }, session.level === 'expert' ? 480 : 330);
  }

  function undoTarget() {
    if (state.status !== 'playing' || !session.moves.length) return null;
    if (session.opponent === 'local') return session.moves.length - 1;
    for (let index = session.moves.length - 1; index >= 0; index--) {
      if (positions[index].turn === session.human) return index;
    }
    return null;
  }

  function undo() {
    const target = undoTarget();
    if (target === null) return;
    stopComputer();
    session.moves = session.moves.slice(0, target);
    positions = positions.slice(0, target + 1);
    state = positions.at(-1);
    hintIndex = null;
    if (session.mode === 'daily') session.assisted = true;
    message = session.mode === 'daily' ? { key: 'assistNote' } : null;
    save();
    render();
    scheduleComputer();
  }

  function hint() {
    if (state.status !== 'playing' || cpuTurn() || session.opponent === 'local') return;
    const best = AI.analyze(state)[0];
    if (!best) return;
    hintIndex = best.index;
    session.assisted = true;
    message = { key: best.outcome === 'win' ? 'hintWin' : best.outcome === 'draw' ? 'hintDraw' : 'hintLoss' };
    save();
    render();
    audio.play('hint');
  }

  let renderedLocale;

  function renderPreferences() {
    const settings = profile.settings;
    document.documentElement.lang = settings.lang;
    document.documentElement.dataset.theme = settings.theme;
    document.querySelector('meta[name="theme-color"]').content =
      (settings.theme === 'dark' || settings.theme === 'system' && mediaTheme.matches) ? '#142721' : '#f6f1e7';
    if (renderedLocale !== settings.lang) {
      document.querySelectorAll('[data-i18n]').forEach(node => { node.textContent = tr(node.dataset.i18n); });
      document.querySelectorAll('[data-i18n-aria]').forEach(node => { node.setAttribute('aria-label', tr(node.dataset.i18nAria)); });
      renderedLocale = settings.lang;
    }
    document.querySelectorAll('[data-lang]').forEach(button => button.setAttribute('aria-pressed', String(button.dataset.lang === settings.lang)));
    document.querySelectorAll('[data-theme-choice]').forEach(button => button.setAttribute('aria-pressed', String(button.dataset.themeChoice === settings.theme)));
    $('sound').setAttribute('aria-pressed', String(settings.sound));
    const soundLabel = tr(settings.sound ? 'soundOn' : 'soundOff');
    $('sound').querySelector('span').textContent = soundLabel;
    $('sound').setAttribute('aria-label', soundLabel);
  }

  function renderSetup() {
    const daily = session.mode === 'daily';
    for (const key of ['mode', 'opponent', 'level', 'human']) {
      document.querySelectorAll(`[data-${key}]`).forEach(button => {
        button.setAttribute('aria-pressed', String(button.dataset[key] === session[key]));
        button.disabled = daily && key !== 'mode';
      });
    }
    $('computer-settings').hidden = session.opponent === 'local';
    $('settings-note').textContent = tr(daily ? 'dailyNote' : 'settingsNote');
    $('rule-strip').dataset.rule = state.rule;
    $('rule-icon').textContent = ruleIcons[state.rule];
    $('rule-name').textContent = daily ? tr('dailyLabel', { day: session.day }) : tr(ruleNames[state.rule]);
    $('rule-description').textContent = tr(ruleNames[state.rule] + 'Desc');
    $('orbit-label').hidden = state.rule !== 'orbit';
  }

  function renderBoard() {
    const terminal = state.status !== 'playing';
    const mark = terminal ? state.winner : state.turn;
    $('turn-mark').textContent = mark || '—';
    $('turn-mark').classList.toggle('o', mark === 'O');
    let status;
    if (state.status === 'draw') status = 'drawResult';
    else if (terminal && session.mode === 'daily') status = state.winner === session.human ? 'dailySolved' : 'dailyFailed';
    else if (terminal && session.opponent === 'local') status = 'localWinner';
    else if (terminal) status = state.winner === session.human ? 'youWon' : 'youLost';
    else status = session.opponent === 'local' ? 'turnLocal' : cpuTurn() ? 'computerThinking' : 'yourTurn';
    $('turn-label').textContent = tr(status, { mark: mark || '' });
    const capacity = state.board.filter(value => value !== '#').length;
    $('move-count').textContent = tr('movesCount', { count: state.ply, total: capacity });
    $('move-progress').max = capacity;
    $('move-progress').value = state.ply;
    $('board').dataset.turn = terminal ? '' : state.turn;
    cells.forEach((button, index) => {
      const value = state.board[index];
      if (button.dataset.mark !== (value || '')) {
        button.innerHTML = `<span class="cell-number" aria-hidden="true">${index + 1}</span>${symbols[value] || ''}`;
        button.dataset.mark = value || '';
      }
      button.classList.toggle('x', value === 'X');
      button.classList.toggle('o', value === 'O');
      button.classList.toggle('blocked', value === '#');
      button.classList.toggle('winning', terminal && state.line.includes(index));
      button.classList.toggle('losing', terminal && state.rule === 'misere' && state.line.includes(index));
      button.classList.toggle('last', state.lastMove === index);
      button.classList.toggle('hint', hintIndex === index);
      button.setAttribute('aria-disabled', String(terminal || Boolean(value) || cpuTurn()));
      const content = value === '#' ? tr('cellBlocked') : value || tr('cellEmpty');
      button.setAttribute('aria-label', tr('cellLabel', { cell: coord(index), content }) + (hintIndex === index ? '. ' + tr('cellHint', { cell: coord(index) }) : ''));
    });
    $('board').classList.toggle('rotated', Boolean(state.lastRotation));
    let note;
    if (terminal) {
      if (state.rule === 'misere' && state.status === 'won') note = tr('misereResultNote');
      else if (state.status === 'draw') note = tr(state.rule === 'orbit' && state.lastRotation && state.board.includes(null) ? 'orbitBothDraw' : 'drawNote');
      else note = tr(session.opponent === 'local' || state.winner === session.human ? 'winNote' : 'loseNote');
      if (session.mode === 'daily' && session.assisted) note += ' ' + tr('dailyAssisted');
    } else if (message) {
      note = tr(message.key, message.vars);
      if (hintIndex !== null && session.mode === 'daily') note += ' ' + tr('assistNote');
    } else note = tr(cpuTurn() ? 'thinkingNote' : session.mode === 'daily' ? 'dailyNote' : session.opponent === 'local' ? 'localNote' : 'firstMoveNote');
    $('board-message').textContent = note;
    $('board-message').classList.toggle('result', terminal);
    $('undo').disabled = undoTarget() === null;
    $('hint').disabled = terminal || cpuTurn() || session.opponent === 'local';
    $('new-round').textContent = tr(session.mode === 'daily' ? 'retryDaily' : terminal ? 'nextRound' : 'newRound');
    const log = document.createDocumentFragment();
    session.moves.forEach((index, turn) => {
      const item = document.createElement('li');
      const symbol = document.createElement('b');
      symbol.textContent = positions[turn].turn;
      item.className = positions[turn].turn.toLowerCase();
      item.append(symbol, coord(index));
      log.append(item);
    });
    if (!session.moves.length) {
      const item = document.createElement('li');
      item.textContent = tr('noMovesYet');
      log.append(item);
    }
    $('moves').replaceChildren(log);
  }

  function renderRecords() {
    for (const key of ['wins', 'draws', 'losses']) $(key).textContent = profile.stats[key].toLocaleString(profile.settings.lang);
    $('local-progress').textContent = profile.stats.localGames ? tr('localPlayed', { count: profile.stats.localGames }) : '';
    const progress = profile.daily[today()];
    $('daily-progress').textContent = tr(progress?.won ? progress.assisted ? 'dailyHinted' : 'dailyDone' : 'dailyNotYet');
    const list = document.createDocumentFragment();
    const history = [...profile.history].sort((a, b) => b.at - a.at).slice(0, 8);
    for (const entry of history) {
      const item = document.createElement('li');
      const result = entry.status === 'draw' ? 'draw' : entry.winner === entry.human ? 'win' : 'loss';
      item.className = entry.opponent === 'local' ? '' : result;
      const title = document.createElement('strong');
      title.textContent = entry.opponent === 'local' && entry.winner
        ? tr('historyLocal', { mark: entry.winner })
        : tr(result === 'win' ? 'historyWin' : result === 'loss' ? 'historyLoss' : 'historyDraw');
      const detail = document.createElement('span');
      detail.textContent = (entry.mode === 'daily' ? tr('historyDaily') : tr(ruleNames[entry.rule])) + (entry.assisted ? ' · ' + tr('assistedLabel') : '');
      const time = document.createElement('time');
      const date = new Date(entry.at);
      if (Number.isFinite(date.getTime())) {
        time.dateTime = date.toISOString();
        time.textContent = new Intl.DateTimeFormat(profile.settings.lang, { month: 'short', day: 'numeric' }).format(date);
      }
      item.append(title, detail, time);
      list.append(item);
    }
    if (!history.length) {
      const item = document.createElement('li');
      item.className = 'empty-history';
      item.textContent = tr('emptyHistory');
      list.append(item);
    }
    $('history').replaceChildren(list);
    $('storage-note').textContent = tr(storageAvailable ? 'savedHere' : 'storageUnavailable');
  }

  function renderOffline() {
    if (!offlineState) return;
    const current = offlineState;
    let key = { checking: 'offlineChecking', installing: 'offlineInstalling', ready: 'offlineReady', error: 'offlineError', unsupported: 'offlineUnsupported' }[current.status];
    if (current.reason === 'file') key = 'offlineFile';
    if (current.offline && current.status === 'ready') key = 'offlineDisconnected';
    if (current.updateReady || current.reloadPending) key = isActive() ? 'updateAfterRound' : 'updateReady';
    $('offline-status').textContent = tr(key || 'offlineChecking');
    $('offline-status').dataset.status = current.status;
    $('update-app').hidden = !(current.updateReady || current.reloadPending || current.status === 'error');
    $('update-app').disabled = isActive() || current.applying;
    $('update-app').textContent = tr(current.applying ? 'updatingApp' : current.status === 'error' && !current.updateReady ? 'retryOffline' : 'updateApp');
    $('install-app').disabled = current.installed || current.status === 'unsupported';
    $('install-app').textContent = tr(current.installed ? 'installedApp' : 'installApp');
    $('version').textContent = '2.0' + (current.version ? ' · ' + current.version.slice(0, 8) : '');
  }

  function render() {
    renderPreferences();
    renderSetup();
    renderBoard();
    renderRecords();
    renderOffline();
    $('guide-invite').hidden = profile.onboarded || isActive() || modalOpen();
    if ($('guide-dialog').open) renderGuide();
  }

  function toast(key) {
    clearTimeout(toastTimer);
    $('toast').textContent = tr(key);
    $('toast').hidden = false;
    toastTimer = setTimeout(() => { $('toast').hidden = true; }, 4000);
  }

  function renderGuide() {
    $('guide-step').textContent = '0' + (guideStep + 1) + ' / 04';
    $('guide-title').textContent = tr('guideTitle' + (guideStep + 1));
    $('guide-copy').textContent = tr('guideCopy' + (guideStep + 1));
    const cross = '<path class="cross" d="M15 15L35 35M35 15L15 35" fill="none" stroke-width="6" stroke-linecap="round"/>';
    const circle = '<circle class="nought" cx="25" cy="25" r="13" fill="none" stroke-width="6"/>';
    const art = [
      `<path d="M50 0v150M100 0v150M0 50h150M0 100h150" stroke="currentColor" opacity=".15"/><g>${cross}</g><g transform="translate(50 0)">${cross}</g><g transform="translate(100 0)">${cross}</g><g transform="translate(50 50)">${circle}</g><g transform="translate(0 100)">${circle}</g>`,
      `<path d="M38 40A51 51 0 1 1 32 102" stroke="currentColor" fill="none" stroke-width="3"/><path d="M24 37l14 3-3-14" stroke="currentColor" fill="none" stroke-width="3"/><g transform="translate(27 25)">${cross}</g><g transform="translate(78 75)">${circle}</g>`,
      `<rect x="20" y="23" width="110" height="104" rx="9" stroke="currentColor" fill="none" stroke-width="2"/><path d="M20 50h110M48 13v20M102 13v20" stroke="currentColor" stroke-width="3"/><g transform="translate(50 62)">${cross}</g>`,
      `<rect x="36" y="12" width="78" height="126" rx="12" stroke="currentColor" fill="none" stroke-width="3"/><path d="M62 23h26M67 126h16" stroke="currentColor" stroke-width="3"/><path d="M54 77l15 15 30-38" class="nought" fill="none" stroke-width="6" stroke-linecap="round" stroke-linejoin="round"/>`
    ];
    $('guide-art').innerHTML = `<svg viewBox="0 0 150 150" aria-hidden="true">${art[guideStep]}</svg>`;
    $('guide-prev').disabled = guideStep === 0;
    $('guide-next').textContent = tr(guideStep === 3 ? 'gotIt' : 'next');
  }

  function openGuide() {
    stopComputer();
    profile.onboarded = true;
    save();
    guideStep = 0;
    guideFocus = document.activeElement;
    $('guide-invite').hidden = true;
    renderGuide();
    $('guide-dialog').showModal();
  }

  function focusCell(index) {
    cells.forEach((cell, cellIndex) => { cell.tabIndex = cellIndex === index ? 0 : -1; });
    cells[index].focus();
  }

  cells.forEach((button, index) => {
    button.addEventListener('focus', () => cells.forEach((cell, cellIndex) => { cell.tabIndex = cellIndex === index ? 0 : -1; }));
    button.addEventListener('click', () => {
      void audio.enable(profile.settings.sound);
      play(index);
    });
    button.addEventListener('keydown', event => {
      const direction = { ArrowRight: 1, ArrowLeft: -1, ArrowDown: 3, ArrowUp: -3 }[event.key];
      if (direction !== undefined || event.key === 'Home' || event.key === 'End') {
        event.preventDefault();
        focusCell(event.key === 'Home' ? 0 : event.key === 'End' ? 8 : (index + direction + 9) % 9);
      }
    });
  });
  document.addEventListener('keydown', event => {
    if (event.repeat || event.ctrlKey || event.altKey || event.metaKey || modalOpen()) return;
    if (event.target.closest('input,textarea,select,[contenteditable=true]')) return;
    if (/^[1-9]$/.test(event.key)) {
      event.preventDefault();
      const index = Number(event.key) - 1;
      focusCell(index);
      void audio.enable(profile.settings.sound);
      play(index);
    }
  });
  for (const key of ['mode', 'opponent', 'level', 'human']) {
    document.querySelectorAll(`[data-${key}]`).forEach(button => button.addEventListener('click', () => {
      if (button.disabled || session[key] === button.dataset[key]) return;
      profile.settings[key] = button.dataset[key];
      newRound();
    }));
  }
  document.querySelectorAll('[data-lang]').forEach(button => button.addEventListener('click', () => {
    if (profile.settings.lang === button.dataset.lang) return;
    profile.settings.lang = button.dataset.lang;
    render();
    save();
  }));
  document.querySelectorAll('[data-theme-choice]').forEach(button => button.addEventListener('click', () => {
    if (profile.settings.theme === button.dataset.themeChoice) return;
    profile.settings.theme = button.dataset.themeChoice;
    renderPreferences();
    save();
  }));
  mediaTheme.addEventListener('change', renderPreferences);
  $('sound').addEventListener('click', async () => {
    profile.settings.sound = !profile.settings.sound;
    if (!await audio.enable(profile.settings.sound) && profile.settings.sound) {
      profile.settings.sound = false;
      toast('soundUnavailable');
    }
    save();
    render();
    audio.play('O');
  });
  $('new-round').addEventListener('click', () => { void audio.enable(profile.settings.sound); newRound(); });
  $('undo').addEventListener('click', undo);
  $('hint').addEventListener('click', hint);
  $('open-guide').addEventListener('click', openGuide);
  $('invite-guide').addEventListener('click', openGuide);
  $('dismiss-guide').addEventListener('click', () => { profile.onboarded = true; save(); $('guide-invite').hidden = true; });
  $('guide-prev').addEventListener('click', () => { guideStep = Math.max(0, guideStep - 1); renderGuide(); });
  $('guide-next').addEventListener('click', () => {
    if (guideStep === 3) $('guide-dialog').close();
    else { guideStep++; renderGuide(); }
  });
  document.querySelectorAll('[data-close]').forEach(button => button.addEventListener('click', () => $(button.dataset.close).close()));
  document.querySelectorAll('dialog').forEach(dialog => {
    dialog.addEventListener('keydown', event => event.stopPropagation());
    dialog.addEventListener('close', () => {
      if (guideFocus?.isConnected && !guideFocus.closest('[hidden]')) guideFocus.focus();
      scheduleComputer();
    });
  });
  $('export-progress').addEventListener('click', () => {
    try {
      const blob = new Blob([Store.exportProgress(profile)], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = `tic-tac-random-progress-${today()}.json`;
      link.click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
      toast('exported');
    } catch { toast('exportFailed'); }
  });
  $('import-progress').addEventListener('click', () => $('import-file').click());
  $('import-file').addEventListener('change', async event => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;
    try {
      if (file.size > 256 * 1024) throw new Error('Progress file is too large');
      profile = Store.importProgress(profile, await file.text());
      save();
      render();
      toast('imported');
    } catch { toast('importFailed'); }
  });
  $('install-app').addEventListener('click', async () => {
    const result = await offline.install();
    if (result === 'manual' || result === 'unavailable') {
      stopComputer();
      guideFocus = document.activeElement;
      $('install-dialog').showModal();
    }
  });
  $('update-app').addEventListener('click', async () => {
    if (isActive()) return;
    if (offlineState?.status === 'error' && !offlineState.updateReady) await offline.checkForUpdate();
    else await offline.applyUpdate();
  });
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) { stopComputer(); audio.pause(); save(); }
    else scheduleComputer();
  });
  window.addEventListener('pagehide', save);
  window.addEventListener('storage', event => {
    if (event.key !== Store.KEY) return;
    const latest = Store.load();
    for (const key of ['stats', 'daily', 'history', 'seenIds']) profile[key] = latest[key];
    renderRecords();
  });

  if (restoreRound(profile.session)) {
    recordResult();
    save();
    render();
    scheduleComputer();
  } else newRound();
  void offline.start();
})();
