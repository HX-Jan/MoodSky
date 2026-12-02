const test = require('node:test');
const assert = require('node:assert/strict');
const { levels } = require('../miniprogram/garden/catalogue');
const { start, move, nextHint, validRound } = require('../miniprogram/garden/game');
const { initial, createStore, settle, buy, place } = require('../miniprogram/garden/store');
function finish(id) {
  let round = start(id),
    moves = 0;
  while (nextHint(round) !== -1) {
    const index = nextHint(round);
    round = move(round, index, index);
    assert.ok(++moves <= 48);
  }
  return round;
}
test('each weather stamp and wind trail is solvable; wind trails connect adjacent tiles from west to east', () => {
  for (const level of levels) {
    if (level.kind === 'wind') {
      assert.equal(level.path[0] % 4, 0);
      assert.equal(level.path.at(-1) % 4, 3);
      assert.equal(new Set(level.path).size, level.path.length);
      level.path.slice(1).forEach((to, i) => {
        const from = level.path[i];
        assert.equal(Math.abs((from % 4) - (to % 4)) + Math.abs((from >> 2) - (to >> 2)), 1);
      });
    }
    const s = initial();
    s.round = start(level.id);
    assert.ok(validRound(s.round));
    assert.throws(() => settle(s));
    const done = finish(level.id);
    assert.ok(validRound(done));
    s.round = done;
    assert.equal(settle(s), 3);
    s.round = done;
    assert.equal(settle(s), 0);
    assert.equal(s.dew, 3);
  }
});
test('a wrong piece has no effect and a move cannot modify the prior board', () => {
  const round = start('sun');
  assert.equal(move(round, 0, 1), round);
  const next = move(round, 0, 0);
  assert.deepEqual(round.tiles, [false, false, false, false]);
  assert.deepEqual(next.tiles, [true, false, false, false]);
});
test('progress, purchases and resets stay within the selected garden; stale or failed saves cannot award items', () => {
  const rows = new Map(),
    platform = {
      getStorageSync: (k) => rows.get(k),
      setStorageSync: (k, v) => rows.set(k, v),
      removeStorageSync: (k) => rows.delete(k),
    };
  const a = createStore(platform, 'a'),
    b = createStore(platform, 'b');
  const earned = a.update(0, (s) => {
    s.round = finish('sun');
    settle(s);
  });
  assert.throws(() => a.update(0, (s) => buy(s, 'chime')));
  const placed = a.update(earned.revision, (s) => {
    buy(s, 'chime');
    place(s, 'chime', 0);
    place(s, 'chime', 2);
  });
  assert.deepEqual(placed.slots, [null, null, 'chime']);
  assert.throws(() => a.update(placed.revision, (s) => buy(s, 'chime')));
  assert.deepEqual(b.load(), initial());
  platform.setStorageSync = () => {
    throw new Error('storage full');
  };
  assert.throws(() =>
    a.update(placed.revision, (s) => {
      s.round = finish('star');
      settle(s);
    }),
  );
  assert.deepEqual(a.load(), placed);
  b.reset();
  assert.deepEqual(a.load(), placed);
  rows.set('a', { version: 20 });
  assert.throws(() => a.load());
  assert.deepEqual(rows.get('a'), { version: 20 });
  a.reset();
  assert.deepEqual(a.load(), initial());
});
