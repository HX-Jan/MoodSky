const test = require('node:test');
const assert = require('node:assert/strict');
const { model } = require('../miniprogram/modules/garden/clay-model');
const { render } = require('../miniprogram/modules/garden/clay-render');
const {
  wardrobeActions,
  hitWear,
  actionMethods,
} = require('../miniprogram/modules/garden/wardrobe-actions');

test('taps belong to the visible garment surface, including after turning or changing shape', () => {
  const wear = { body: 'blossomdress', head: 'sleepcap', side: 'filmcase' };
  const size = 112,
    rect = { left: 20, top: 8, width: 224, height: 224 };
  for (const shape of ['round', 'bread', 'bunny']) {
    for (const angle of [0, 1.4, Math.PI]) {
      const pieces = model({ wear, shape }),
        hitMap = new Uint8Array(size * size);
      const options = { angle, bread: shape === 'bread' };
      render(pieces, size, size, { ...options, hitMap });
      for (const [key, { id }] of Object.entries(wardrobeActions)) {
        const mask = render(pieces, size, size, { ...options, only: key });
        for (let i = 0; i < hitMap.length; i++) {
          assert.equal(hitMap[i] === id, mask[i * 4 + 3] > 0);
        }
        const pos = hitMap.indexOf(id);
        if (!angle) {
          assert.ok(pos >= 0, key);
        }
        if (pos >= 0) {
          assert.equal(
            hitWear(hitMap, size, rect, {
              clientX: 21 + (pos % size) * 2,
              clientY: 9 + Math.floor(pos / size) * 2,
            }),
            key,
          );
        }
        const posed = model({ wear, shape, gesture: key, amount: 1 });
        assert.notDeepEqual(
          render(posed, size, size, options),
          render(pieces, size, size, options),
          key,
        );
      }
      assert.equal(hitWear(hitMap, size, rect, { clientX: 0, clientY: 0 }), '');
    }
  }
});

test('only the equipped item responds; a late shutter cannot replace the next action', (t) => {
  t.mock.timers.enable({ apis: ['Date', 'setTimeout'] });
  const old = global.wx;
  let capture,
    played = 0,
    destroyed = 0;
  let sound = false;
  global.wx = {
    createInnerAudioContext() {
      return {
        onError() {},
        onEnded() {},
        play() {
          played++;
        },
        destroy() {
          destroyed++;
        },
      };
    },
    canvasToTempFilePath(o) {
      capture = o;
    },
  };
  t.after(() => {
    global.wx = old;
  });
  const view = {
    ...actionMethods,
    data: { ready: true },
    _surface: {},
    wornOutfit: () => ({ wear: { side: 'filmcase', head: 'sleepcap' }, quiet: true, sound }),
    paint() {
      assert.fail('quiet outfit actions must not repaint');
    },
    setData(p) {
      Object.assign(this.data, p);
    },
  };
  view.playWearAction('blossomdress');
  assert.equal(view._wearRun, undefined);
  view.playWearAction('filmcase');
  t.mock.timers.tick(300);
  assert.ok(capture);
  view.playWearAction('sleepcap');
  capture.success({ tempFilePath: 'stale' });
  assert.equal(view.data.wearLine, '再睡五分钟。');
  assert.equal(view.data.instantPhoto, '');
  view.playWearAction('filmcase');
  t.mock.timers.tick(300);
  capture.success({ tempFilePath: 'snapshot' });
  assert.equal(view.data.instantPhoto, 'snapshot');
  assert.equal(played, 0);
  sound = true;
  view.playWearAction('sleepcap');
  assert.equal(played, 1);
  view.clearWearAction();
  assert.equal(destroyed, 1);
  view.clearWearAction();
  assert.equal(view.data.instantPhoto, '');
});

test('animated outfit actions release their run and reset to the resting pose', (t) => {
  t.mock.timers.enable({ apis: ['Date', 'setTimeout'], now: 0 });
  const poses = [];
  const view = {
    ...actionMethods,
    data: {},
    wornOutfit: () => ({ wear: { body: 'blossomdress' } }),
    paint() {
      poses.push(this._wearAmount);
    },
    setData(patch) {
      Object.assign(this.data, patch);
    },
  };
  view.playWearAction('blossomdress');
  t.mock.timers.tick(300);
  assert.ok(poses.some((value) => value > 0));
  t.mock.timers.tick(900);
  assert.equal(poses.at(-1), 0);
  assert.equal(view._wearRun, null);
});
