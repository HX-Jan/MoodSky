const test = require('node:test');
const assert = require('node:assert/strict');
const { initial, createStore } = require('../miniprogram/garden/store');
const {
  frame,
  validStudio,
  answer,
  hidingPlaces,
  chooseHide,
  clue,
  unlocked,
} = require('../miniprogram/garden/studio');
const { start } = require('../miniprogram/garden/game');
function memory() {
  const db = new Map();
  return {
    db,
    platform: {
      getStorageSync: (k) => db.get(k),
      setStorageSync: (k, v) => db.set(k, v),
      removeStorageSync: (k) => db.delete(k),
    },
  };
}
test('v1 migration retains furniture, currency, star discovery and the unfinished game without writing on read', () => {
  const { db, platform } = memory();
  const legacy = {
    version: 1,
    revision: 11,
    welcome: false,
    scene: 'dusk',
    quiet: true,
    sound: false,
    dew: 2,
    cleared: ['star'],
    owned: ['chime'],
    slots: [null, null, 'chime'],
    round: start('sun'),
  };
  db.set('a', legacy);
  const store = createStore(platform, 'a');
  const upgraded = store.load();
  assert.equal(db.get('a'), legacy);
  assert.deepEqual(upgraded.slots, legacy.slots);
  assert.deepEqual(upgraded.round, legacy.round);
  assert.equal(upgraded.dew, 2);
  assert.ok(unlocked(upgraded, 'lamp'));
  store.update(11, (s) => {
    s.wear.head = 'leaf';
  });
  assert.equal(db.get('a').version, 3);
  assert.deepEqual(store.load().owned, ['chime', 'pinwheel']);
  assert.deepEqual(createStore(platform, 'b').load(), initial());
  assert.throws(() =>
    store.update(11, (s) => {
      s.dew++;
    }),
  );
});
test('invalid costumes, fabricated notes and malformed photo strips cannot be saved', () => {
  const { platform } = memory(),
    store = createStore(platform, 'a');
  for (const edit of [
    (s) => {
      s.wear.head = 'lamp';
    },
    (s) => {
      s.wear.head = 'boat';
    },
    (s) => {
      s.tune = [3, 1, 0];
    },
    (s) => {
      s.strip = [frame(s, 'sit', 1)];
    },
  ]) {
    assert.throws(() => store.update(0, edit));
  }
  assert.equal(store.load().revision, 0);
});
test('three framed snapshots preserve the photographed costume, weather, shape and layout', () => {
  const s = initial();
  s.shape = 'bunny';
  s.wear.head = 'leaf';
  s.slots[2] = 'pinwheel';
  s.strip = ['sit', 'listen', 'laugh'].map((pose) => frame(s, pose, 2));
  s.wear.head = '';
  s.scene = 'rain';
  s.shape = 'bread';
  s.slots[2] = null;
  assert.ok(validStudio(s));
  assert.equal(s.strip[2].scene, 'sun');
  assert.equal(s.strip[2].shape, 'bunny');
  assert.equal(s.strip[2].wear.head, 'leaf');
  assert.equal(s.strip[2].props[2], 'pinwheel');
  assert.equal(s.strip[2].pose, 'laugh');
});
test('all 27 phrases have a deterministic playable reply and hide-and-seek uses the current garden and costume', () => {
  for (let a = 0; a < 3; a++) {
    for (let b = 0; b < 3; b++) {
      for (let c = 0; c < 3; c++) {
        const notes = [a, b, c];
        assert.ok(answer(notes).every((n) => [0, 1, 2].includes(n)));
        assert.deepEqual(notes, [a, b, c]);
      }
    }
  }
  assert.deepEqual(answer([0, 1, 2]), [2, 1, 0]);
  assert.deepEqual(answer([2, 2, 2]), [2, 2, 2]);
  assert.equal(hidingPlaces([null, 'pinwheel', null])[1].label, '纸风车');
  assert.equal(clue({ neck: 'scarf' }).id, 'scarf');
  for (const prev of [0, 1, 2]) {
    for (const rng of [0, 0.99]) {
      assert.notEqual(
        chooseHide(prev, () => rng),
        prev,
      );
    }
  }
});

test('old outfits, hangers and photos acquire defaults without changing the stored V2 record', () => {
  const { db, platform } = memory();
  const original = initial();
  original.version = 2;
  original.wear = { head: 'leaf', neck: 'scarf', side: 'bag' };
  original.hangers = [{ ...original.wear }, null];
  original.strip = ['sit', 'laugh', 'listen'].map((pose) => frame(original, pose, 1));
  db.set('a', original);
  const store = createStore(platform, 'a');
  const loaded = store.load();
  for (const wear of [loaded.wear, loaded.hangers[0], ...loaded.strip.map((f) => f.wear)]) {
    assert.deepEqual(wear, { ...original.wear, body: '', face: 'sit' });
  }
  assert.equal(db.get('a'), original);
  const changed = store.update(0, (s) => {
    s.wear.body = 'denim';
    s.wear.face = 'wink';
  });
  assert.deepEqual(store.load().wear, changed.wear);
  assert.equal(changed.strip[0].wear.face, 'sit');
  assert.equal(changed.hangers[0].body, '');
  assert.throws(() =>
    store.update(1, (s) => {
      s.wear.face = 'unknown';
    }),
  );
  assert.throws(() =>
    store.update(1, (s) => {
      s.wear.body = 'leaf';
    }),
  );
});
