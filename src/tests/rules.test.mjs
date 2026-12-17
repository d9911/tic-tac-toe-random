import test from 'node:test';
import assert from 'node:assert/strict';
import '../game/rules.js';

const { Rules } = globalThis.TTR;
const round = (rule, moves, seed = 0) => moves.reduce((state, index) => Rules.play(state, index), Rules.create({ rule, seed }));

test('X starts; accepted moves produce frozen snapshots and invalid moves change nothing', () => {
  const start = Rules.create();
  const next = Rules.play(start, 4);
  assert.equal(start.turn, 'X');
  assert.equal(start.board[4], null);
  assert.equal(next.board[4], 'X');
  assert.equal(next.turn, 'O');
  assert.equal(next.ply, 1);
  assert.ok(Object.isFrozen(next) && Object.isFrozen(next.board) && Object.isFrozen(next.line));
  for (const index of [-1, 9, 0.5, '0', null, NaN, 4]) assert.equal(Rules.play(next, index), next);
});

test('Classic resolves a winning line before a full board draw and freezes terminal play', () => {
  const win = round('classic', [0, 3, 1, 4, 2]);
  assert.equal(win.winner, 'X');
  assert.deepEqual(win.line, [0, 1, 2]);
  assert.equal(Rules.play(win, 8), win);
  assert.deepEqual(Rules.legalMoves(win), []);
  const draw = round('classic', [0, 1, 2, 4, 3, 5, 7, 6, 8]);
  assert.equal(draw.status, 'draw');
  assert.equal(draw.winner, null);
  const lastSquareWin = round('classic', [0, 1, 4, 2, 5, 3, 6, 7, 8]);
  assert.equal(lastSquareWin.ply, 9);
  assert.equal(lastSquareWin.winner, 'X');
});

test('a seeded blocked corner is reproducible and never playable', () => {
  const corners = [];
  for (const seed of [0, 1, 2, 3]) {
    const state = Rules.create({ rule: 'blocked', seed });
    corners.push(state.blocked);
    assert.deepEqual(state, Rules.create({ rule: 'blocked', seed }));
    assert.equal(Rules.legalMoves(state).length, 8);
    assert.equal(state.board[state.blocked], '#');
    assert.equal(Rules.play(state, state.blocked), state);
  }
  assert.deepEqual(corners.sort((a, b) => a - b), [0, 2, 6, 8]);
});

test('Misère awards the round to the other player when a line is made', () => {
  const state = round('misere', [0, 3, 1, 4, 2]);
  assert.equal(state.status, 'won');
  assert.equal(state.winner, 'O');
  assert.deepEqual(state.line, [0, 1, 2]);
});

test('Orbit turns the rim only after O, carries the last mark and leaves the center fixed', () => {
  let state = Rules.create({ rule: 'orbit' });
  state = Rules.play(state, 4);
  assert.equal(state.lastRotation, false);
  state = Rules.play(state, 0);
  assert.equal(state.board[4], 'X');
  assert.equal(state.board[1], 'O');
  assert.equal(state.board[0], null);
  assert.equal(state.lastMove, 1);
  assert.equal(state.lastRotation, true);
});

test('Orbit resolves an immediate O line before rotating it away', () => {
  const state = round('orbit', [0, 1, 0, 3, 3, 4, 3, 7]);
  assert.equal(state.status, 'won');
  assert.equal(state.winner, 'O');
  assert.equal(state.lastRotation, false);
  assert.deepEqual(state.line, [1, 4, 7]);
});

test('Orbit can give X a line on O’s turn, or produce a simultaneous-line draw', () => {
  const win = round('orbit', [0, 1, 0, 4, 7, 6, 1, 7]);
  assert.equal(win.winner, 'X');
  assert.equal(win.lastRotation, true);
  assert.deepEqual(win.line, [2, 5, 8]);
  const draw = round('orbit', [0, 5, 0, 6, 5, 6]);
  assert.equal(draw.status, 'draw');
  assert.equal(draw.winner, null);
  assert.equal(draw.lastRotation, true);
  assert.deepEqual(draw.board, ['O', null, 'X', 'O', null, 'X', 'O', null, 'X']);
});

test('a date seed is stable and all replayed variants retain alternating mark counts', () => {
  assert.equal(Rules.hashSeed('2026-12-16'), Rules.hashSeed('2026-12-16'));
  assert.notEqual(Rules.hashSeed('2026-12-16'), Rules.hashSeed('2026-12-17'));
  for (const rule of ['classic', 'blocked', 'misere', 'orbit']) {
    let state = Rules.create({ rule, seed: 8 });
    while (state.status === 'playing') {
      state = Rules.play(state, Rules.legalMoves(state)[0]);
      const xs = state.board.filter(value => value === 'X').length;
      const os = state.board.filter(value => value === 'O').length;
      assert.equal(xs, Math.ceil(state.ply / 2));
      assert.equal(os, Math.floor(state.ply / 2));
      assert.ok(state.ply <= 9);
    }
  }
});
