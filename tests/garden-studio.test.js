const { readFileSync } = require('node:fs');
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
const { start, localDateKey } = require('../miniprogram/garden/game');
const { methods, initialView } = require('../miniprogram/garden/studio-page');
const tap = (dataset) => ({ currentTarget: { dataset } });
function studioPage(t, platform = {}) {
  const previous = globalThis.wx;
  t.after(() => {
    globalThis.wx = previous;
  });
  globalThis.wx = platform;
  return {
    ...require('../miniprogram/garden/fold-rooms').methods,
    ...methods,
    data: { ...initialView, save: initial(), screen: 'photo' },
    current: () => true,
    stopGardenFeedback() {},
    setData(patch) {
      Object.assign(this.data, patch);
    },
  };
}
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
test('turning off garden sound stops the sparse studio audio pool', (t) => {
  let pageDefinition;
  const previous = globalThis.Page;
  globalThis.Page = (definition) => {
    pageDefinition = definition;
  };
  const path = require.resolve('../miniprogram/garden/index');
  try {
    delete require.cache[path];
    require(path);
  } finally {
    globalThis.Page = previous;
    delete require.cache[path];
  }
  const play = t.mock.fn();
  const stop = t.mock.fn();
  const page = studioPage(t, { createInnerAudioContext: () => ({ play, stop, onError() {} }) });
  page.openStudio('music');
  t.after(() => clearTimeout(page._tapTimer));
  page.data.save.sound = true;
  page.tapNote(tap({ i: 2 }));
  assert.equal(play.mock.callCount(), 1);
  assert.equal(0 in page._studioAudio, false);
  page._studioAudio[1] = {};
  page.change = (update) => {
    update(page.data.save);
    return true;
  };
  assert.doesNotThrow(() => pageDefinition.toggle.call(page, tap({ field: 'sound' })));
  assert.equal(page.data.save.sound, false);
  assert.equal(stop.mock.callCount(), 1);
  page.data.save.sound = true;
  page._audio = {};
  assert.doesNotThrow(() => pageDefinition.toggle.call(page, tap({ field: 'sound' })));
  assert.equal(stop.mock.callCount(), 2);
});

test('trying a look preserves expression and saved clothes until the mixed outfit is confirmed', (t) => {
  const page = studioPage(t);
  page.openStudio('wardrobe');
  page.tryFace(tap({ id: 'wink' }));
  const original = { ...page.data.save.wear };
  for (const id of ['picnic', 'seaside', 'bedtime']) {
    page.tryLook(tap({ id }));
    assert.deepEqual(page.data.save.wear, original);
    assert.equal(page.data.changedWear, true);
    assert.equal(page.data.fitting.face, 'wink');
    assert.ok(validStudio({ ...page.data.save, wear: page.data.fitting }));
  }
  assert.equal(page.data.fitting.side, '');
  page.restoreWear();
  assert.deepEqual(page.data.fitting, original);
  page.tryLook(tap({ id: 'picnic' }));
  page.wearItem(tap({ id: 'filmcase' }));
  page.change = (fn) => {
    fn(page.data.save);
    return true;
  };
  page.saveWear();
  assert.equal(page.data.save.wear.side, 'filmcase');
  assert.equal(page.data.save.wear.body, 'blossomdress');
  assert.equal(page.data.screen, 'island');
});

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
  original.strip.forEach((photo) => delete photo.date);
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
  assert.ok(changed.strip.every((photo) => !('date' in photo)));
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

test('garden accepts dated and legacy undated frames together and rejects impossible dates', () => {
  const { db, platform } = memory();
  const save = initial();
  save.strip = ['sit', 'laugh', 'listen'].map((pose) => frame(save, pose, 1, '2028-02-29'));
  delete save.strip[1].date;
  db.set('a', save);
  const store = createStore(platform, 'a');
  assert.deepEqual(
    store.load().strip.map(({ date }) => date),
    ['2028-02-29', undefined, '2028-02-29'],
  );
  for (const invalid of ['2026-02-29', '2026-4-01', '0000-01-01', null]) {
    assert.throws(() =>
      store.update(0, (value) => {
        value.strip[0].date = invalid;
      }),
    );
  }
  assert.equal(store.load().revision, 0);
});

test('prop shortfalls and locked outfits give visible feedback before and after selecting a position', (t) => {
  const modals = [];
  const toasts = [];
  const page = studioPage(t, {
    showModal: (options) => modals.push(options),
    showToast: (options) => toasts.push(options),
  });
  page.data.screen = 'music';
  page.quickBell();
  assert.equal(page.data.screen, 'shop');
  assert.equal(page.data.shopTab, 'market');
  assert.match(page.data.notice, /需要 3 颗露珠.*当前有 0 颗.*还差 3 颗/);
  page.commitProp();
  assert.equal(modals[0].title, '露珠不够');
  assert.equal(modals[0].showCancel, false);
  assert.match(modals[0].content, /每日签到或通关小游戏/);
  page.spot(tap({ i: 0 }));
  page.commitProp();
  assert.equal(modals[1].content, modals[0].content);
  assert.deepEqual(page.data.save, initial());
  page.openStudio('wardrobe');
  for (const id of ['boat', 'bow', 'lamp']) {
    page.wearItem(tap({ id }));
    assert.equal(modals.at(-1).title, '还没解锁');
    assert.equal(modals.at(-1).content, page.data.notice);
  }
  delete wx.showModal;
  page.openStudio('shop');
  page.pickProp(tap({ id: 'chime' }));
  page.commitProp();
  assert.deepEqual(toasts.at(-1), { title: '露珠不够', icon: 'none' });
  page.data.save.dew = 3;
  page.commitProp();
  assert.equal(toasts.at(-1).title, '先选一个摆放位置。');
});

test('three timed exposures capture live poses, preview both strips, and cancel on lifecycle shutdown', (t) => {
  t.mock.timers.enable({ apis: ['setTimeout', 'Date'], now: new Date('2026-12-03T15:59:56Z') });
  const page = studioPage(t);
  page.data.save.quiet = true;
  const firstDate = localDateKey();
  page.startPhoto();
  assert.equal(page.data.countdown, 3);
  page.startPhoto();
  const poses = ['sit', 'listen', 'laugh'];
  for (const [index, pose] of poses.entries()) {
    t.mock.timers.tick(949);
    assert.equal(page.data.countdown, 3);
    t.mock.timers.tick(1);
    assert.equal(page.data.countdown, 2);
    page.pose(tap({ pose }));
    t.mock.timers.tick(950);
    assert.equal(page.data.countdown, 1);
    t.mock.timers.tick(950);
    assert.equal(page.data.countdown, 0);
    assert.equal(page.data.shutterFlash, true);
    assert.equal(page.data.frames.length, index + 1);
    assert.equal(page.data.frames[index].pose, pose);
    assert.equal(page.data.frames[index].date, localDateKey());
    t.mock.timers.tick(240);
  }
  assert.equal(firstDate, '2026-12-03');
  assert.equal(page.data.frames[0].date, firstDate);
  assert.equal(page.data.frames[2].date, '2026-12-04');
  assert.equal(page.data.shooting, false);
  page.previewStripPhoto(tap({ index: 1 }));
  assert.deepEqual(page.data.previewPhoto, { index: 2, photo: page.data.frames[1] });
  page.closePhotoPreview();
  assert.equal(page.data.previewPhoto, null);
  page.data.save.strip = page.data.frames.slice();
  page.viewWall();
  page.previewStripPhoto(tap({ index: 2 }));
  assert.equal(page.data.previewPhoto.photo.pose, 'laugh');
  page.stopStudio();
  assert.equal(page.data.previewPhoto, null);
  page.openStudio('photo');
  page.startPhoto();
  t.mock.timers.tick(950);
  page.openStudio('island');
  t.mock.timers.tick(20000);
  assert.equal(page.data.countdown, 0);
  assert.equal(page.data.shutterFlash, false);
  assert.equal(page.data.shooting, false);
  assert.deepEqual(page.data.frames, []);
});

test('the tune reuses one fixed audio source per pitch and rain replay does not update the score', (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const sources = [];
  const played = [];
  let destroyed = 0;
  const page = studioPage(t, {
    createInnerAudioContext() {
      return {
        set src(path) {
          sources.push(path);
          this.path = path;
        },
        onError() {},
        seek(time) {
          assert.equal(time, 0);
        },
        play() {
          played.push(this.path);
        },
        destroy() {
          destroyed++;
        },
      };
    },
  });
  page.data.screen = 'umbrella';
  page.data.save.sound = true;
  page.data.save.tune = [0, 1, 0];
  const setData = page.setData;
  page.setData = () => assert.fail('rain does not have a score to update');
  page.replayTune();
  page.replayTune();
  for (let i = 0; i < 6; i++) {
    t.mock.timers.tick(i === 2 ? 640 : 380);
  }
  assert.equal(played.length, 6);
  assert.equal(new Set(sources).size, sources.length);
  assert.ok(sources.length <= 3);
  page.setData = setData;
  page.stopStudio();
  assert.equal(destroyed, sources.length);
});

test('leaving a finished unmounted photo strip asks once and cancellation keeps the frames', (t) => {
  const modals = [];
  const page = studioPage(t, { showModal: (options) => modals.push(options) });
  page.data.frames = ['sit', 'listen', 'laugh'].map((pose) => frame(page.data.save, pose, 1));
  page.gardenHome();
  page.gardenHome();
  assert.equal(modals.length, 1);
  modals[0].success({ confirm: false });
  assert.equal(page.data.frames.length, 3);
  page.gardenHome();
  modals[1].success({ confirm: true });
  assert.equal(page.data.screen, 'island');
  assert.deepEqual(page.data.frames, []);
});

test('the freshly mounted strip exposes the island shortcut and opens the saved photo wall', (t) => {
  const page = studioPage(t);
  page.data.frames = ['sit', 'listen', 'laugh'].map((pose) => frame(page.data.save, pose, 1));
  const captured = page.data.frames.slice();
  page.change = (update) => {
    update(page.data.save);
    return true;
  };
  page.mountPhoto();
  assert.equal(page.data.screen, 'island');
  assert.equal(page.data.wallShortcut, true);
  page.viewWall();
  assert.equal(page.data.screen, 'wall');
  assert.equal(page.data.wallShortcut, false);
  assert.deepEqual(page.data.save.strip, captured);
});

test('a look with a locked piece gives a hint without replacing the outfit', (t) => {
  const { looks } = require('../miniprogram/garden/studio');
  const look = looks[0];
  const original = look.wear;
  look.wear = { ...original, head: 'boat' };
  t.after(() => {
    look.wear = original;
  });
  const page = studioPage(t);
  page.openStudio('wardrobe');
  const fitting = page.data.fitting;
  page.tryLook(tap({ id: look.id }));
  assert.equal(page.data.fitting, fitting);
  assert.match(page.data.notice, /折纸船帽.*解锁条件/);
});

test('the room souvenir stays tappable and every photostrip frame uses a fixed grid track', () => {
  const rooms = readFileSync(require.resolve('../miniprogram/garden/rooms.wxss'), 'utf8');
  const studio = readFileSync(require.resolve('../miniprogram/garden/studio.wxss'), 'utf8');
  assert.match(rooms, /\.garden \.room-souvenir\s*\{[^}]*z-index:\s*3\s*;/);
  assert.match(studio, /\.strip\s*\{[^}]*display:\s*grid;[^}]*repeat\(3,\s*minmax\(0,\s*1fr\)\)/);
  assert.match(studio, /\.strip\s*>\s*\.paper\s*\{[^}]*min-width:\s*0\s*;/);
  assert.doesNotMatch(studio, /\.garden button\.paper\b/);
});
