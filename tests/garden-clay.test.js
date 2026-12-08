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
  view.unfoldTo(1);
  view.unfoldTo(2);
  assert.equal(view.data.roomIndex, 1);
  assert.equal(view.data.foldFrom, 0);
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
