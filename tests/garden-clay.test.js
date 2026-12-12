const test = require('node:test');
const assert = require('node:assert/strict');
const { model, weather } = require('../miniprogram/garden/clay/model');
const { render } = require('../miniprogram/garden/clay/render');
const { clothes } = require('../miniprogram/garden/studio');
const front = (parts, options = {}) => render(parts, 104, 104, options);
function opaque(pixels) {
  let count = 0;
  for (let i = 3; i < pixels.length; i += 4) {
    if (pixels[i]) {
      count++;
    }
  }
  return count;
}
test('the face and the bag are correctly occluded on a full turn', () => {
  const doll = model({ wear: { body: 'sailor', side: 'bag' } });
  assert.ok(opaque(front(doll, { only: 'face' })) > 0);
  assert.equal(opaque(front(doll, { only: 'face', angle: Math.PI })), 0);
  assert.ok(opaque(front(doll, { only: 'bag', angle: Math.PI })) > 0);
  assert.notDeepEqual(front(doll), front(doll, { angle: Math.PI }));
});
test('all wardrobe pieces are visible on the doll and every sky has a visible ornament with a hat', () => {
  for (const { id, slot } of clothes) {
    const parts = model({ wear: { [slot]: id } });
    assert.ok(opaque(front(parts, { only: id })) > 8, id);
  }
  for (const scene of Object.keys(weather)) {
    const parts = model({ scene, wear: { head: 'beret' } });
    assert.ok(opaque(front(parts, { only: 'weather' })) > 8, scene);
  }
  for (const shape of ['round', 'bread', 'bunny']) {
    const parts = model({ shape, pose: 'listen', wear: { head: 'boat' } });
    for (const angle of [0, 0.8, Math.PI, 4.6]) {
      assert.ok(opaque(front(parts, { only: 'boat', angle, bread: shape === 'bread' })) > 8);
    }
  }
});

test('fold navigation wraps, ignores repeat taps during a fold, and honors reduced motion', () => {
  const { methods, initialRoom, step } = require('../miniprogram/garden/fold-rooms');
  const view = {
    ...methods,
    data: { ...initialRoom, save: { quiet: false }, screen: 'island' },
    current: () => true,
    setData(patch) {
      Object.assign(this.data, patch);
    },
  };
  assert.equal(step(0, -1), 3);
  view.selectRoom({ currentTarget: { dataset: { index: 1 } } });
  view.selectRoom({ currentTarget: { dataset: { index: 2 } } });
  assert.equal(view.data.roomIndex, 1);
  assert.equal(view.data.foldFrom, 0);
  view.closeFold();
  const { foldFrame } = require('../miniprogram/garden/paper-fold');
  view.roomDoor();
  assert.equal(view.data.roomIndex, 3);
  assert.deepEqual(view.data.foldFrame, foldFrame(0, 1));
  view.closeFold();
  view.roomDoor();
  assert.equal(view.data.roomIndex, 0);
  assert.deepEqual(view.data.foldFrame, foldFrame(0, -1));
  view.closeFold();
  view.data.save.quiet = true;
  view.roomDoor();
  assert.equal(view.data.roomIndex, 3);
  assert.equal(view.data.folding, false);
  view.roomDoor();
  assert.equal(view.data.roomIndex, 0);
});

test('room greetings alternate in place, expire from the latest tap, and clear on a room turn', (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const { initialRoom, methods } = require('../miniprogram/garden/fold-rooms');
  const view = {
    ...methods,
    data: { ...initialRoom, screen: 'island', save: { quiet: true, wear: { head: 'boat' } } },
    current: () => true,
    setData(patch) {
      Object.assign(this.data, patch);
    },
  };
  view.greetInRoom();
  assert.equal(view.data.greeting.pose, 'wink');
  assert.match(view.data.greeting.line, /船/);
  t.mock.timers.tick(2000);
  view.greetInRoom();
  t.mock.timers.tick(1500);
  assert.equal(view.data.greeting.pose, 'laugh');
  assert.equal(view.data.screen, 'island');
  t.mock.timers.tick(1900);
  assert.equal(view.data.greeting, null);
  view.greetInRoom();
  view.unfoldTo(1);
  assert.equal(view.data.greeting, null);
  view.greetInRoom();
  assert.match(view.data.greeting.line, /风铃/);
  view.closeFold();
  view.data.folding = true;
  view.greetInRoom();
  assert.equal(view.data.greeting, null);
});

test('a light touch greets the umbrella cloud without moving it, while a drag selects a destination', (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const { methods } = require('../miniprogram/garden/studio-page');
  const { methods: rooms } = require('../miniprogram/garden/fold-rooms');
  const rect = { left: 0, width: 300 };
  const query = {
    in: () => query,
    select: () => query,
    boundingClientRect(cb) {
      cb(rect);
      return query;
    },
    exec() {},
  };
  t.after(() => {
    delete global.wx;
  });
  global.wx = { createSelectorQuery: () => query };
  const page = {
    ...rooms,
    ...methods,
    current: () => true,
    data: { screen: 'umbrella', save: { sprouted: true }, rainPos: 1 },
    setData(values) {
      Object.assign(this.data, values);
    },
  };
  const touch = (x) => ({ clientX: x });
  page.rainStart({ touches: [touch(60)] });
  page.rainDrag({ changedTouches: [touch(61)] });
  page.greetInStudio();
  assert.equal(page.data.rainPos, 1);
  assert.match(page.data.greeting.line, /伞/);
  page.clearCloudGreeting();
  page.rainStart({ touches: [touch(150)] });
  page.rainMove({ touches: [touch(60)] });
  page.rainDrag({ changedTouches: [touch(60)] });
  page.greetInStudio();
  assert.equal(page.data.rainPos, 0);
  assert.equal(page.data.greeting, null);
});

test('the renderer resets caller-supplied pixel, occlusion and hit buffers between frames', () => {
  const size = 104;
  const pixels = new Uint8ClampedArray(size * size * 4).fill(255);
  const depth = new Float32Array(size * size).fill(90);
  const headDepth = new Float32Array(size * size).fill(90);
  const hitMap = new Uint8Array(size * size).fill(42);
  const buffers = { pixels, depth, headDepth, hitMap };
  const doll = model({ wear: { side: 'filmcase' } });
  for (const angle of [0, 1.2]) {
    assert.equal(render(doll, size, size, { ...buffers, angle }), pixels);
    assert.deepEqual(pixels, front(doll, { angle }));
  }
  render([], size, size, buffers);
  assert.ok(pixels.every((value) => value === 0));
  assert.ok(hitMap.every((value) => value === 0));
  assert.ok(depth.every((value) => value === -100));
  assert.ok(headDepth.every((value) => value === -100));
});

test('fold tween uses sine progress, finishes once, and can be killed', (t) => {
  t.mock.timers.enable({ apis: ['Date', 'setTimeout'], now: 0 });
  const { animateFold, foldFrame } = require('../miniprogram/garden/paper-fold');
  const frames = [];
  let completed = 0;
  const done = () => completed++;
  animateFold((frame) => frames.push(frame), done, -1);
  t.mock.timers.tick(215);
  assert.deepEqual(frames.at(-1), foldFrame(0.5 - Math.SQRT1_2 / 2, -1));
  t.mock.timers.tick(645);
  assert.deepEqual(frames.at(-1), foldFrame(1, -1));
  assert.equal(completed, 1);
  const stopped = animateFold(() => assert.fail('killed tween rendered'), done, 1);
  stopped.kill();
  t.mock.timers.tick(1000);
  assert.equal(completed, 1);
});

test('turntable ignores two-finger touches before the first release and drops canvas references', (t) => {
  const previous = globalThis.Component;
  let definition;
  globalThis.Component = (input) => {
    definition = input;
  };
  t.after(() => {
    globalThis.Component = previous;
  });
  require('../miniprogram/garden/clay/turntable');
  const events = [];
  const view = {
    ...definition.methods,
    data: {},
    setData() {},
    triggerEvent: (name) => events.push(name),
  };
  const point = { clientX: 30, clientY: 20 };
  view.grab({ touches: [point, point] });
  view.pet({});
  assert.deepEqual(events, []);
  view.release({ changedTouches: [point] });
  view.pet({});
  assert.deepEqual(events, []);
  view.grab({ touches: [point] });
  view.pet({});
  assert.deepEqual(events, ['pet']);
  for (const key of ['_surface', '_frame', '_ctx', '_hitMap', '_depth', '_headDepth']) {
    view[key] = {};
  }
  definition.lifetimes.detached.call(view);
  for (const key of ['_surface', '_frame', '_ctx', '_hitMap', '_depth', '_headDepth']) {
    assert.equal(view[key], null);
  }
});

test('the window sill drops its reusable canvas buffers on detach', (t) => {
  const previous = globalThis.Component;
  let definition;
  globalThis.Component = (input) => {
    definition = input;
  };
  t.after(() => {
    globalThis.Component = previous;
  });
  require('../miniprogram/components/cloud-sill/index');
  const keys = ['_surface', '_frame', '_ctx', '_hitMap', '_depth', '_headDepth'];
  const view = {
    ...definition.methods,
    ...Object.fromEntries(keys.map((key) => [key, {}])),
    _live: true,
    data: {},
  };
  definition.lifetimes.detached.call(view);
  assert.equal(view._live, false);
  assert.deepEqual(
    keys.map((key) => view[key]),
    keys.map(() => null),
  );
});

test('the garden template exposes room selection and selected clay and photo actions', () => {
  const { readFileSync } = require('node:fs');
  const template = readFileSync(require.resolve('../miniprogram/garden/index.wxml'), 'utf8');
  assert.match(
    template,
    /wx:for="{{rooms}}"[^\n]+bindtap="selectRoom"[^\n]+aria-pressed="{{index === roomIndex}}"/,
  );
  for (const [state, options] of [
    ['clayShape', ['bread', 'bunny', 'round']],
    ['photoPose', ['sit', 'listen', 'laugh']],
  ]) {
    for (const option of options) {
      assert.ok(
        template.includes('class="{{' + state + " === '" + option + "' ? 'active' : ''}}\""),
      );
      assert.ok(template.includes('aria-pressed="{{' + state + " === '" + option + '\'}}"'));
    }
  }
});

test('garden controls distinguish primary and selected states without filling the scene hit areas', () => {
  const { readFileSync } = require('node:fs');
  const style = readFileSync(require.resolve('../miniprogram/garden/index.wxss'), 'utf8');
  assert.match(style, /\.garden \.actions button\.primary\s*\{[^}]*var\(--gradient-cta\)/);
  assert.match(style, /\.garden \.actions button\.active,[^{]*\{[^}]*#ede0f5/);
  assert.match(style, /\.garden \.prop-target\.selected\s*\{[^}]*background:\s*transparent;/);
  assert.match(
    style,
    /\.garden \.room-dots \.room-dot\.active,[^{]*\{[^}]*background:\s*transparent;/,
  );
  assert.doesNotMatch(style, /\.garden \.closet-tabs button\s*[,\{]/);
  assert.doesNotMatch(style, /^\.garden (?:button)?\.(?:active|selected)\s*[,\{]/m);
});
