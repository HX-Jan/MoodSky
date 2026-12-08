const assert = require('node:assert/strict');
const delay = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
module.exports = async function studio({ mini, tap, state, shot, open }) {
  const back = () => tap('#home');
  const activity = async (name) => {
    await tap('#go-' + name);
  };
  await tap('#wardrobe');
  await tap('#tab-head');
  await tap('#wear-leaf');
  await tap('#tab-neck');
  await tap('#wear-scarf');
  await tap('#tab-side');
  await tap('#wear-bag');
  await tap('#tab-body');
  await tap('#wear-denim');
  await tap('#tab-face');
  await tap('#face-wink');
  assert.ok(
    await (await (await mini.currentPage()).$('#fitting-mirror')).data('ready'),
    'dressed cloud renders in mirror',
  );
  await shot('studio-02-wardrobe');
  await tap('#hang-mode');
  await tap('#hanger-0');
  await tap('#wear-save');
  assert.equal((await state()).save.wear.head, 'leaf');
  await tap('#wardrobe');
  assert.equal((await state()).fitting.face, 'wink');
  assert.equal((await state()).fitting.body, 'denim');
  await tap('#tab-head');
  await tap('#wear-boat');
  assert.match((await state()).notice, /芽/);
  await tap('#wear-leaf');
  await back();
  assert.equal((await state()).closetExit, true);
  await tap('#discard-wear');
  assert.equal((await state()).save.wear.head, 'leaf');
  await tap('#shop');
  await tap('#buy-pinwheel');
  await tap('#spot-0');
  await shot('studio-03-arrange');
  assert.notEqual((await state()).save.slots[0], 'pinwheel');
  await tap('#commit-prop');
  assert.equal((await state()).save.slots[0], 'pinwheel');
  await back();
  await shot('studio-01-island');
  await activity('umbrella');
  const rainPage = await mini.currentPage(),
    stage = await rainPage.$('#rain-stage');
  const pos = await stage.offset(),
    size = await stage.size();
  const finger = (frac) => ({
    identifier: 1,
    clientX: pos.left + Number(size.width) * frac,
    clientY: pos.top + Number(size.height) / 2,
  });
  await stage.touchstart({ touches: [finger(0.5)] });
  await stage.touchmove({ touches: [finger(0.25)] });
  await stage.touchend({ touches: [], changedTouches: [finger(0.15)] });
  await delay(250);
  assert.equal((await state()).save.sprouted, true);
  let gripOffset;
  for (const spot of [0, 2, 1]) {
    await tap('#rain-' + spot);
    await delay(350);
    const doll = await (await rainPage.$('.rain-pet')).offset();
    const canopy = await (await rainPage.$('.rain-parasol')).offset();
    const offset = [doll.left - canopy.left, doll.top - canopy.top];
    if (gripOffset) {
      assert.ok(offset.every((n, i) => Math.abs(n - gripOffset[i]) < 0.1));
    }
    gripOffset = offset;
  }
  await shot('studio-04-umbrella');
  await back();
  await activity('music');
  const music = await mini.currentPage();
  const input = mini.CDP();
  async function touchInWindow(selector) {
    const target = await music.$(selector);
    const box = await target.offset();
    const size = await target.size();
    const point = {
      x: Math.round(box.left + size.width / 2),
      y: Math.round(box.top + size.height / 2 - (await music.scrollTop())),
      id: 1,
    };
    for (const type of ['touchStart', 'touchEnd']) {
      await input.sendCommand('Input', 'dispatchTouchEvent', { type, touchPoints: [point] });
      await delay(60);
    }
  }
  await touchInWindow('.music-cloud');
  assert.equal((await state()).greeting.motion, 'tilt');
  assert.deepEqual((await state()).notes, []);
  for (const i of [0, 1, 2]) {
    await touchInWindow('#note-' + i);
  }
  assert.deepEqual((await state()).notes, [0, 1, 2]);
  await tap('#echo');
  await delay(3000);
  assert.deepEqual((await state()).replyNotes, [2, 1, 0]);
  await tap('#keep-tune');
  assert.deepEqual((await state()).save.tune, [0, 1, 2]);
  await shot('studio-05-music');
  await back();
  await activity('hide');
  const where = (await state()).hideAt;
  await tap('#seek-' + ((where + 1) % 3));
  assert.equal((await state()).found, false);
  await tap('#seek-' + where);
  assert.equal((await state()).found, true);
  await shot('studio-06-hide');
  await tap('#hide-again');
  assert.notEqual((await state()).hideAt, where);
  await back();
  await activity('clay');
  const pad = await (await mini.currentPage()).$('#clay-pad');
  const touch = (x, y, identifier = 1) => ({ clientX: x, clientY: y, identifier });
  await pad.touchstart({ touches: [touch(100, 180), touch(125, 180, 2)] });
  await pad.touchmove({ touches: [touch(80, 180), touch(160, 180, 2)] });
  await pad.touchend({ touches: [], changedTouches: [touch(80, 180)] });
  assert.equal((await state()).clayShape, 'bread');
  for (let i = 0; i < 2; i++) {
    await pad.touchstart({ touches: [touch(150, 190)] });
    await pad.touchend({ touches: [], changedTouches: [touch(150, 145)] });
  }
  assert.equal((await state()).clayShape, 'bunny');
  await shot('studio-07-clay');
  await tap('#keep-shape');
  const island = await mini.currentPage();
  await island.waitFor('.pet .ears');
  assert.equal(await (await island.$('.pet')).style('overflow-y'), 'visible');
  await activity('photo');
  await tap('#photo-spot-2');
  await tap('#shutter');
  const waitFrame = async (n) => {
    for (let i = 0; i < 50 && (await state()).frames.length < n; i++) {
      await delay(100);
    }
    assert.equal((await state()).frames.length, n);
  };
  await waitFrame(1);
  await tap('#listen');
  await waitFrame(2);
  await tap('#laugh');
  await waitFrame(3);
  assert.deepEqual(
    (await state()).frames.map((f) => f.pose),
    ['sit', 'listen', 'laugh'],
  );
  assert.equal((await (await mini.currentPage()).$$('.strip .print')).length, 3);
  for (let i = 0; i < 10 && (await state()).shooting; i++) {
    await delay(100);
  }
  assert.equal((await state()).shooting, false);
  assert.ok((await state()).frames.every(({ date }) => /^\d{4}-\d{2}-\d{2}$/.test(date)));
  await tap('.strip .paper');
  assert.equal((await state()).previewPhoto.index, 1);
  await shot('studio-08-booth');
  await tap('#close-photo-preview');
  await tap('#mount');
  await mini.navigateBack();
  await open();
  await tap('#wall');
  assert.equal((await state()).save.strip[2].shape, 'bunny');
  await tap('.strip .paper');
  assert.equal((await state()).previewPhoto.photo.date, (await state()).save.strip[0].date);
  await shot('studio-09-wall');
  await tap('#close-photo-preview');
  await back();
};
