(() => {
  'use strict';

  const TTR = globalThis.TTR ??= {};
  const { Rules } = TTR;
  // Legal opening sequences. Tests solve every rotation and reflection independently.
  const presets = [
    { moves: [0, 1, 2, 3, 7, 5], win: 4 },
    { moves: [1, 0, 3, 2, 8, 6], win: 4 },
    { moves: [1, 4, 8, 7], win: 2 },
    { moves: [3, 0, 7, 8], win: 4 },
    { moves: [0, 1, 2, 3, 4, 6], win: 8 },
    { moves: [0, 3, 2, 6, 7, 8], win: 1 },
    { moves: [1, 3, 2, 6], win: 0 },
    { moves: [3, 0, 4, 5, 7, 6], win: 1 },
    { moves: [0, 1, 2, 3, 6], win: 4 },
    { moves: [0, 5, 3, 6, 7], win: 2 },
    { moves: [1, 2, 5, 8, 7], win: 4 },
    { moves: [3, 0, 4, 5, 6], win: 2 },
    { moves: [0, 1, 2, 4, 3], win: 7 },
    { moves: [0, 5, 1, 8, 6], win: 2 },
    { moves: [1, 3, 6, 5, 7], win: 4 },
    { moves: [3, 0, 4, 1, 6], win: 2 }
  ].map(preset => Object.freeze({ moves: Object.freeze(preset.moves), win: preset.win }));

  function transform(index, symmetry) {
    let row = Math.floor(index / 3);
    let column = index % 3;
    if (symmetry >= 4) column = 2 - column;
    for (let turn = 0; turn < symmetry % 4; turn++) [row, column] = [column, 2 - row];
    return row * 3 + column;
  }

  function forDay(day = new Date().toISOString().slice(0, 10)) {
    if (typeof day !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(day)) throw new TypeError('Expected a UTC date');
    const time = Date.parse(day + 'T00:00:00.000Z');
    if (!Number.isFinite(time) || new Date(time).toISOString().slice(0, 10) !== day) throw new RangeError('Invalid UTC date');
    const seed = Rules.hashSeed('ttr-daily-v1:' + day);
    const index = seed % presets.length;
    const symmetry = (seed >>> 4) % 8;
    const preset = presets[index];
    let initial = Rules.create({ rule: 'classic', seed });
    for (const move of preset.moves) initial = Rules.play(initial, transform(move, symmetry));
    return Object.freeze({
      day, id: `${day}:${index}:${symmetry}`, initial,
      solution: Object.freeze([transform(preset.win, symmetry)])
    });
  }

  TTR.Puzzles = Object.freeze({ forDay, presets: Object.freeze(presets) });
})();
