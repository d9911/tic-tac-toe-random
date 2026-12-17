import test from 'node:test';
import assert from 'node:assert/strict';
import '../game/rules.js';
import '../game/puzzles.js';

const { Rules, Puzzles } = globalThis.TTR;
const lines = [[0, 1, 2], [3, 4, 5], [6, 7, 8], [0, 3, 6], [1, 4, 7], [2, 5, 8], [0, 4, 8], [2, 4, 6]];
const memo = new Map();

// An independent Classic solver checks the supplied answers, without using TTR.AI.
function value(board, turn) {
  for (const [a, b, c] of lines) if (board[a] && board[a] === board[b] && board[b] === board[c]) return board[a] === turn ? 1 : -1;
  if (!board.includes(null)) return 0;
  const key = board.map(mark => mark || '-').join('') + turn;
  if (memo.has(key)) return memo.get(key);
  let best = -1;
  for (let index = 0; index < 9; index++) {
    if (board[index] !== null) continue;
    const next = [...board];
    next[index] = turn;
    best = Math.max(best, -value(next, turn === 'X' ? 'O' : 'X'));
  }
  memo.set(key, best);
  return best;
}

function wins(state) {
  return Rules.legalMoves(state).filter(index => {
    const board = [...state.board];
    board[index] = state.turn;
    return -value(board, state.turn === 'X' ? 'O' : 'X') === 1;
  });
}

function transform(index, symmetry) {
  let x = index % 3;
  let y = Math.floor(index / 3);
  if (symmetry & 4) x = 2 - x;
  for (let step = 0; step < (symmetry & 3); step++) [x, y] = [2 - y, x];
  return 3 * y + x;
}

test('all 16 presets in all 8 orientations are legal and have exactly one winning first move', () => {
  assert.equal(Puzzles.presets.length, 16);
  for (const preset of Puzzles.presets) {
    for (let symmetry = 0; symmetry < 8; symmetry++) {
      let state = Rules.create();
      for (const index of preset.moves.map(move => transform(move, symmetry))) {
        const next = Rules.play(state, index);
        assert.notEqual(next, state);
        state = next;
      }
      assert.equal(state.status, 'playing');
      assert.ok(Rules.legalMoves(state).length >= 3);
      assert.deepEqual(wins(state), [transform(preset.win, symmetry)]);
    }
  }
});

test('each day has a stable frozen position and the published answer agrees with the independent solver', () => {
  const first = Puzzles.forDay('2026-12-16');
  assert.deepEqual(first, Puzzles.forDay('2026-12-16'));
  assert.ok(Object.isFrozen(first) && Object.isFrozen(first.initial) && Object.isFrozen(first.solution));
  const positions = new Set();
  for (let offset = 0; offset < 366; offset++) {
    const day = new Date(Date.UTC(2026, 0, 1 + offset)).toISOString().slice(0, 10);
    const puzzle = Puzzles.forDay(day);
    assert.equal(puzzle.day, day);
    assert.deepEqual(puzzle.solution, wins(puzzle.initial));
    positions.add(puzzle.initial.board.join(''));
  }
  assert.ok(positions.size > 30, 'daily selection should vary');
});

test('invalid and non-string dates are rejected rather than silently selecting a different puzzle', () => {
  for (const day of ['2026-02-29', '2026-13-01', '2026-1-01', 'today', ['2026-12-16'], {}, null]) {
    assert.throws(() => Puzzles.forDay(day));
  }
  assert.equal(Puzzles.forDay('2024-02-29').day, '2024-02-29');
});
