(() => {
  'use strict';

  const TTR = globalThis.TTR ??= {};
  const {Rules} = TTR;
  const preference = [4, 0, 2, 6, 8, 1, 3, 5, 7];
  const memo = new Map();
  const outcome = score => score > 0 ? 'win' : score < 0 ? 'loss' : 'draw';

  function orderedMoves(state) {
    const legal = new Set(Rules.legalMoves(state));
    return preference.filter(index => legal.has(index));
  }

  function value(state) {
    if (state.status !== 'playing') {
      if (!state.winner) return 0;
      // Prefer an earlier win or a later loss without changing the solved outcome.
      const score = 100 + state.board.filter(cell => cell === null).length;
      return state.winner === state.turn ? score : -score;
    }
    const key = `${state.rule}:${state.turn}:${state.board.map(cell => cell ?? '-').join('')}`;
    if (memo.has(key)) return memo.get(key);
    let best = -Infinity;
    for (const index of orderedMoves(state)) best = Math.max(best, -value(Rules.play(state, index)));
    if (best === -Infinity) best = 0;
    memo.set(key, best);
    return best;
  }

  function analyze(state) {
    return orderedMoves(state).map(index => {
      const score = -value(Rules.play(state, index));
      return {index, score, outcome: outcome(score)};
    }).sort((left, right) => right.score - left.score);
  }

  function sample(moves, rng) {
    if (!moves.length) return null;
    const random = typeof rng === 'function' ? Number(rng()) : Math.random();
    const fraction = Number.isFinite(random) ? Math.min(1 - Number.EPSILON, Math.max(0, random)) : 0;
    return moves[Math.floor(fraction * moves.length)];
  }

  function tacticalScore(next, player, index) {
    if (next.status !== 'playing') {
      if (!next.winner) return 200;
      return next.winner === player ? 1000000 : -1000000;
    }
    let danger = 0;
    let traps = 0;
    let threats = 0;
    for (const reply of Rules.legalMoves(next)) {
      const afterReply = Rules.play(next, reply);
      if (afterReply.status !== 'playing') {
        if (afterReply.winner && afterReply.winner !== player) danger++;
        continue;
      }
      const answers = Rules.legalMoves(afterReply).map(move => Rules.play(afterReply, move));
      if (answers.every(answer => answer.status === 'won' && answer.winner !== player)) traps++;
      if (answers.some(answer => answer.status === 'won' && answer.winner === player)) threats++;
    }
    const position = index === 4 ? 3 : [0, 2, 6, 8].includes(index) ? 2 : 1;
    return -danger * 1000 - traps * 100 + threats * 2 + position;
  }

  function chooseMove(state, level = 'smart', rng = Math.random) {
    const moves = Rules.legalMoves(state);
    if (!moves.length) return null;
    if (level === 'easy') return sample(moves, rng);
    if (level === 'expert') return analyze(state)[0].index;
    const scored = moves.map(index => ({index, score: tacticalScore(Rules.play(state, index), state.turn, index)}));
    const best = Math.max(...scored.map(move => move.score));
    return sample(scored.filter(move => move.score === best).map(move => move.index), rng);
  }

  TTR.AI = Object.freeze({chooseMove, analyze});
})();
