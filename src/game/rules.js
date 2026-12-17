(() => {
  'use strict';

  const TTR = globalThis.TTR ??= {};
  const variants = new Set(['classic', 'blocked', 'misere', 'orbit']);
  const corners = [0, 2, 8, 6];
  const rim = [0, 1, 2, 5, 8, 7, 6, 3];
  const lines = [
    [0, 1, 2], [3, 4, 5], [6, 7, 8],
    [0, 3, 6], [1, 4, 7], [2, 5, 8],
    [0, 4, 8], [2, 4, 6]
  ];
  const opponent = mark => mark === 'X' ? 'O' : 'X';

  function freeze(state) {
    Object.freeze(state.board);
    Object.freeze(state.line);
    return Object.freeze(state);
  }

  function create(options = {}) {
    const rule = variants.has(options?.rule) ? options.rule : 'classic';
    const seed = Number.isFinite(options?.seed) ? options.seed >>> 0 : 0;
    const blocked = rule === 'blocked' ? corners[seed % corners.length] : null;
    const board = Array(9).fill(null);
    if (blocked !== null) board[blocked] = '#';
    return freeze({
      rule, seed, board, turn: 'X', ply: 0, blocked,
      status: 'playing', winner: null, line: [],
      lastMove: null, lastRotation: false
    });
  }

  function playable(state) {
    return state?.status === 'playing' && variants.has(state.rule)
      && (state.turn === 'X' || state.turn === 'O')
      && Array.isArray(state.board) && state.board.length === 9
      && state.board.every(cell => cell === null || cell === 'X' || cell === 'O' || cell === '#');
  }

  function legalMoves(state) {
    if (!playable(state)) return [];
    const moves = [];
    for (let index = 0; index < 9; index++) if (state.board[index] === null) moves.push(index);
    return moves;
  }

  function result(board, rule) {
    const winning = {X: null, O: null};
    for (const line of lines) {
      const mark = board[line[0]];
      if ((mark === 'X' || mark === 'O') && line.every(index => board[index] === mark)) {
        winning[mark] ??= line;
      }
    }
    // Rotation can complete one line for each side in the same move.
    if (winning.X && winning.O) return {status: 'draw', winner: null, line: []};
    const mark = winning.X ? 'X' : winning.O ? 'O' : null;
    if (mark !== null) {
      return {status: 'won', winner: rule === 'misere' ? opponent(mark) : mark, line: [...winning[mark]]};
    }
    return {status: board.includes(null) ? 'playing' : 'draw', winner: null, line: []};
  }

  function play(state, index) {
    if (!playable(state) || !Number.isInteger(index) || index < 0 || index > 8 || state.board[index] !== null) return state;
    let board = [...state.board];
    board[index] = state.turn;
    let outcome = result(board, state.rule);
    let lastMove = index;
    let lastRotation = false;
    // A completed line takes precedence over Orbit's end-of-round rotation.
    if (state.rule === 'orbit' && state.turn === 'O' && outcome.status === 'playing') {
      const rotated = [...board];
      rim.forEach((source, position) => {
        rotated[rim[(position + 1) % rim.length]] = board[source];
      });
      board = rotated;
      const position = rim.indexOf(index);
      if (position !== -1) lastMove = rim[(position + 1) % rim.length];
      lastRotation = true;
      outcome = result(board, state.rule);
    }
    return freeze({
      rule: state.rule, seed: state.seed, board, turn: opponent(state.turn),
      ply: state.ply + 1, blocked: state.blocked,
      ...outcome, lastMove, lastRotation
    });
  }

  // FNV-1a over UTF-16 code units: browser and Node produce identical seeds.
  function hashSeed(text) {
    const value = String(text ?? '');
    let hash = 2166136261;
    for (let index = 0; index < value.length; index++) {
      hash = Math.imul(hash ^ value.charCodeAt(index), 16777619);
    }
    return hash >>> 0;
  }

  TTR.Rules = Object.freeze({create, play, legalMoves, hashSeed});
})();
