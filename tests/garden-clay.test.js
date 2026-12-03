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
