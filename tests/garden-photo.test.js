const test = require('node:test');
const assert = require('node:assert/strict');
const { initial } = require('../miniprogram/garden/store');
const { methods, initialView } = require('../miniprogram/garden/studio-page');

const { methods: roomMethods } = require('../miniprogram/garden/fold-rooms');

function booth() {
  return {
    ...roomMethods,
    ...methods,
    _visit: 1,
    data: { ...initialView, save: initial(), screen: 'photo' },
    current: () => true,
    stopGardenFeedback() {},
    setData(changes) {
      Object.assign(this.data, changes);
    },
  };
}

test('the booth counts down for each saved pose and a retake needs a fresh replacement confirmation', (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const page = booth();
  page.data.replacing = true;
  page.startPhoto();
  page.startPhoto();
  assert.equal(page.data.replacing, false);
  ['sit', 'listen', 'laugh'].forEach((pose, i) => {
    page.data.photoPose = pose;
    for (const countdown of [3, 2, 1]) {
      assert.equal(page.data.countdown, countdown);
      assert.equal(page.data.frames.length, i);
      t.mock.timers.tick(950);
    }
    assert.equal(page.data.frames[i].pose, pose);
    if (i < 2) {
      t.mock.timers.tick(1000);
    } else {
      t.mock.timers.tick(240);
    }
  });
  assert.equal(page.data.shooting, false);
  page.data.save.strip = page.data.frames.slice();
  page.data.frames = [];
  page.data.screen = 'wall';
  page.previewStripPhoto({ currentTarget: { dataset: { index: 2 } } });
  assert.equal(page.data.previewPhoto.photo.pose, 'laugh');
  page.closePhotoPreview();
  assert.equal(page.data.previewPhoto, null);
});

test('leaving the booth cancels a pending shutter before the next visit', (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const page = booth();
  page.startPhoto();
  t.mock.timers.tick(1000);
  page.stopStudio();
  page.data = { ...page.data, ...initialView, screen: 'photo' };
  for (let i = 0; i < 12; i++) {
    t.mock.timers.tick(1000);
  }
  assert.equal(page.data.countdown, 0);
  assert.deepEqual(page.data.frames, []);
});
