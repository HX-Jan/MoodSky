const { getLevel } = require('./catalogue');
const glyphs = { 3: '└', 5: '│', 6: '┌', 9: '┘', 10: '─', 12: '┐' };
const directions = { 1: '上', 2: '右', 4: '下', 8: '左' };
const rotate = (mask) => ((mask << 1) & 15) | (mask >> 3);
function direction(from, to) {
  return { '-4': 1, 1: 2, 4: 4, '-1': 8 }[to - from];
}
function targetMask(path, index) {
  return (
    (index === 0 ? 8 : direction(path[index], path[index - 1])) |
    (index === path.length - 1 ? 2 : direction(path[index], path[index + 1]))
  );
}
function start(id) {
  const level = getLevel(id);
  if (!level) {
    throw new Error('关卡不存在');
  }
  if (level.kind === 'puzzle') {
    return { id, tiles: [false, false, false, false] };
  }
  const tiles = Array(16).fill(0);
  level.path.forEach((cell, i) => {
    let mask = targetMask(level.path, i);
    for (let j = 0; j < 1 + (i % 3); j++) {
      mask = rotate(mask);
    }
    tiles[cell] = mask;
  });
  return { id, tiles };
}
function validRound(round) {
  const level = getLevel(round?.id);
  if (!level || !Array.isArray(round.tiles)) {
    return false;
  }
  if (level.kind === 'puzzle') {
    return round.tiles.length === 4 && round.tiles.every((x) => typeof x === 'boolean');
  }
  return (
    round.tiles.length === 16 &&
    round.tiles.every((mask, i) => {
      const at = level.path.indexOf(i);
      if (at < 0) {
        return mask === 0;
      }
      const original = targetMask(level.path, at);
      return [
        original,
        rotate(original),
        rotate(rotate(original)),
        rotate(rotate(rotate(original))),
      ].includes(mask);
    })
  );
}
function nextHint(round) {
  const level = getLevel(round.id);
  if (level.kind === 'puzzle') {
    return round.tiles.indexOf(false);
  }
  return level.path.find((cell, i) => round.tiles[cell] !== targetMask(level.path, i)) ?? -1;
}
function move(round, slot, piece) {
  if (!Number.isInteger(slot) || slot < 0 || slot >= round.tiles.length) {
    return round;
  }
  const tiles = round.tiles.slice();
  if (getLevel(round.id).kind === 'puzzle') {
    if (slot !== piece || tiles[slot]) {
      return round;
    }
    tiles[slot] = true;
  } else {
    if (!tiles[slot]) {
      return round;
    }
    tiles[slot] = rotate(tiles[slot]);
  }
  return { id: round.id, tiles };
}
function windCells(round) {
  const { path } = getLevel(round.id);
  const firstGap = nextHint(round);
  const reached = firstGap === -1 ? path : path.slice(0, path.indexOf(firstGap));
  return round.tiles.map((mask, i) => ({
    index: i,
    glyph: glyphs[mask] || '·',
    rock: !mask,
    lit: reached.includes(i),
    end: i === path[0] ? '入风' : i === path[path.length - 1] ? '云岛' : '',
    label:
      '第' +
      (Math.floor(i / 4) + 1) +
      '行第' +
      ((i % 4) + 1) +
      '列，' +
      Object.keys(directions)
        .filter((bit) => mask & Number(bit))
        .map((bit) => directions[bit])
        .join('通'),
  }));
}
module.exports = { start, validRound, nextHint, move, windCells };
