import test from 'node:test';
import assert from 'node:assert/strict';
import '../game/rules.js';
import '../game/ai.js';

const { Rules, AI } = globalThis.TTR;
const round = (rule, moves) => moves.reduce((state, index) => Rules.play(state, index), Rules.create({ rule }));

test('Easy samples only free squares and clamps malformed random inputs', () => {
  const state = round('classic', [0, 4]);
  assert.equal(AI.chooseMove(state, 'easy', () => 0), 1);
  assert.equal(AI.chooseMove(state, 'easy', () => 1), 8);
  for (const sample of [-1, 12, Infinity, NaN, undefined]) {
    assert.ok(Rules.legalMoves(state).includes(AI.chooseMove(state, 'easy', () => sample)));
  }
});

test('Smart takes an immediate win, blocks one and avoids making a losing Misère line', () => {
  assert.equal(AI.chooseMove(round('classic', [0, 3, 1, 4]), 'smart', () => 0), 2);
  assert.equal(AI.chooseMove(round('classic', [0, 4, 1]), 'smart', () => 0), 2);
  const misere = round('misere', [0, 3, 1, 4]);
  assert.notEqual(AI.chooseMove(misere, 'smart', () => 0), 2);
});

test('analysis preserves the board, ranks outcomes and stops on finished rounds', () => {
  const state = round('classic', [0, 3, 1, 4]);
  const before = JSON.stringify(state);
  const moves = AI.analyze(state);
  assert.equal(moves[0].index, 2);
  assert.equal(moves[0].outcome, 'win');
  assert.equal(JSON.stringify(state), before);
  assert.deepEqual([...moves.map(move => move.index)].sort(), Rules.legalMoves(state));
  const terminal = Rules.play(state, 2);
  assert.deepEqual(AI.analyze(terminal), []);
  for (const level of ['easy', 'smart', 'expert']) assert.equal(AI.chooseMove(terminal, level), null);
});

test('Expert cannot lose from any rule’s starting position, with either mark, against every legal reply', () => {
  for (const rule of ['classic', 'blocked', 'misere', 'orbit']) {
    for (const seed of rule === 'blocked' ? [0, 1, 2, 3] : [0]) {
      for (const mark of ['X', 'O']) {
        const visited = new Set();
        let terminalCount = 0;
        function visit(state) {
          const key = state.board.map(value => value ?? '-').join('') + state.turn + state.status;
          if (visited.has(key)) return;
          visited.add(key);
          if (state.status !== 'playing') {
            terminalCount++;
            assert.ok(state.winner === null || state.winner === mark, `${rule}, corner ${seed}, expert ${mark} lost`);
            return;
          }
          const legal = Rules.legalMoves(state);
          assert.ok(legal.length > 0);
          const moves = state.turn === mark ? [AI.chooseMove(state, 'expert')] : legal;
          for (const move of moves) {
            assert.ok(legal.includes(move));
            visit(Rules.play(state, move));
          }
        }
        visit(Rules.create({ rule, seed }));
        assert.ok(terminalCount > 0);
      }
    }
  }
});
