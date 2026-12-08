const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const app = path.resolve(process.argv[2], 'miniprogram');
const { initial, createStore } = require(path.join(app, 'garden/store'));
const { frame } = require(path.join(app, 'garden/studio'));
const { methods } = require(path.join(app, 'garden/studio-page'));
const { activeGardenKey } = require(path.join(app, 'modules/garden/storage-key'));
const rows = new Map();
global.wx = {
  getStorageSync: (key) => rows.get(key),
  setStorageSync: (key, value) => rows.set(key, value),
};
let actor;
const workspace = { currentActor: () => actor };
const key = () => activeGardenKey({}, workspace);
const saveJson = (name, data) =>
  fs.writeFileSync(path.join(__dirname, name + '.json'), JSON.stringify(data, null, 2) + '\n');
const view = {
  ...methods,
  data: {},
  current: () => true,
  stopStudio() {},
  setData(changes) {
    Object.assign(this.data, changes);
  },
};
for (const [name, version, dew] of [
  ['A', 2, 6],
  ['B', 3, 12],
]) {
  actor = name;
  const input = { ...initial(), version, dew };
  if (version === 2) {
    delete input.wear.body;
    delete input.wear.face;
  }
  input.strip = ['sit', 'listen', 'laugh'].map((pose) => {
    const photo = frame(input, pose, 1);
    delete photo.date;
    return photo;
  });
  saveJson('v' + version + '-before', input);
  wx.setStorageSync(key(), input);
}
for (const [account, dew] of [
  [undefined, 0],
  ['A', 6],
  ['B', 12],
  [undefined, 0],
  ['A', 6],
]) {
  actor = account;
  const save = createStore(wx, key()).load();
  view.data = { save };
  view.viewWall();
  assert.equal(view.data.screen, 'wall');
  if (account) {
    assert.equal(save.version, 3);
    assert.equal(save.dew, dew);
    assert.equal(save.strip.length, 3);
    assert.ok(save.strip.every((photo) => !Object.hasOwn(photo, 'date')));
    view.previewStripPhoto({ currentTarget: { dataset: { index: 0 } } });
    assert.equal(view.data.previewPhoto.photo.pose, 'sit');
    saveJson(account === 'A' ? 'v2-after-load' : 'v3-after-load', save);
  } else {
    assert.equal(save.strip, null);
  }
  console.log(account || 'guest', 'PASS', key(), 'photos:', save.strip?.length ?? 0);
}
