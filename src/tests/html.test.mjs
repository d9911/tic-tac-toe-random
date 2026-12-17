import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile, access } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import vm from 'node:vm';

const root = new URL('../../', import.meta.url);
const html = await readFile(new URL('index.html', root), 'utf8');
const main = await readFile(new URL('src/main.js', root), 'utf8');

test('the entry point loads existing classic scripts in dependency order', async () => {
  const scripts = [...html.matchAll(/<script\b([^>]*)><\/script>/g)].map(([, attributes]) => {
    assert.match(attributes, /\bdefer\b/);
    assert.doesNotMatch(attributes, /\btype\s*=\s*["']module["']/);
    const source = /\bsrc="([^"]+)"/.exec(attributes)?.[1];
    assert.ok(source?.startsWith('./src/'));
    return new URL(source, root);
  });
  for (const script of scripts) await access(fileURLToPath(script));
  const files = scripts.map(url => url.pathname.split('/').at(-1));
  for (const [first, second] of [['rules.js', 'ai.js'], ['ai.js', 'puzzles.js'], ['puzzles.js', 'main.js'], ['storage.js', 'main.js'], ['i18n.js', 'main.js'], ['audio.js', 'main.js'], ['app.js', 'main.js']]) {
    assert.ok(files.indexOf(first) !== -1 && files.indexOf(first) < files.indexOf(second), `${first} must load before ${second}`);
  }
});

test('every controller element exists once in the document', () => {
  const ids = [...html.matchAll(/\bid="([^"]+)"/g)].map(match => match[1]);
  assert.equal(new Set(ids).size, ids.length, 'duplicate document ID');
  for (const [, id] of main.matchAll(/\$\('([^']+)'\)/g)) assert.ok(ids.includes(id), `missing #${id}`);
  assert.equal([...html.matchAll(/data-cell="[0-8]"/g)].length, 9);
});

test('all UI keys and interpolation fields are translated in EN, RU, KO and ES', async () => {
  const context = vm.createContext({});
  vm.runInContext(await readFile(new URL('src/i18n.js', root), 'utf8'), context);
  const { messages, t } = context.TTR.I18n;
  const required = new Set([
    ...[...html.matchAll(/data-i18n(?:-aria)?="([^"]+)"/g)].map(match => match[1]),
    ...[...main.matchAll(/(?:tr|toast)\('([^']+)'(?=\s*[,)])/g)].map(match => match[1]),
    ...['Classic', 'Blocked', 'Misere', 'Orbit'].flatMap(rule => ['rule' + rule, 'rule' + rule + 'Desc']),
    ...[1, 2, 3, 4].flatMap(step => ['guideTitle' + step, 'guideCopy' + step]),
    'yourTurn', 'computerThinking', 'turnLocal', 'youWon', 'youLost', 'drawResult', 'localWinner',
    'dailySolved', 'dailyFailed', 'offlineChecking', 'offlineInstalling', 'offlineReady',
    'offlineError', 'offlineUnsupported', 'offlineFile', 'offlineDisconnected', 'updateAfterRound',
    'updateReady', 'updatingApp', 'retryOffline', 'updateApp', 'installedApp', 'installApp',
    'hintWin', 'hintDraw', 'hintLoss', 'soundOn', 'soundOff', 'storageUnavailable',
    'retryDaily', 'nextRound', 'newRound', 'dailyHinted', 'dailyDone', 'dailyNotYet',
    'historyWin', 'historyLoss', 'historyDraw', 'winNote', 'loseNote', 'drawNote',
    'orbitBothDraw', 'thinkingNote', 'localNote', 'firstMoveNote', 'cellEmpty', 'cellBlocked'
  ]);
  const fields = value => [...value.matchAll(/\{(\w+)\}/g)].map(match => match[1]).sort();
  for (const locale of ['en', 'ru', 'ko', 'es']) {
    assert.deepEqual(Object.keys(messages[locale]).sort(), Object.keys(messages.en).sort());
    for (const key of required) {
      assert.equal(typeof messages[locale][key], 'string', `${locale}.${key}`);
      assert.ok(messages[locale][key].trim(), `${locale}.${key} is empty`);
      assert.deepEqual(fields(messages[locale][key]), fields(messages.en[key]), `${locale}.${key} placeholders`);
    }
    assert.ok(!t(locale, 'cellLabel', { cell: 'B2', content: 'X' }).includes('{'));
  }
});
