const assert = require('node:assert/strict');

module.exports = async function verifyRoomTouch(mini, shot) {
  const page = await mini.currentPage();
  const input = mini.CDP();
  const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
  const cloud = await page.$('#room-cloud');
  const revision = (await page.data('save')).revision;
  const startX = await page.data('petX');
  async function point() {
    const box = await cloud.offset();
    const size = await cloud.size();
    return {
      x: Math.round(box.left + size.width / 2),
      y: Math.round(box.top + size.height / 2 - (await page.scrollTop())),
      id: 1,
    };
  }
  async function touch(type, location) {
    await input.sendCommand('Input', 'dispatchTouchEvent', { type, touchPoints: [location] });
    await wait(60);
  }
  const face = await point();
  await touch('touchStart', face);
  await touch('touchEnd', face);
  assert.equal((await page.data('greeting')).pose, 'wink');
  assert.ok(await page.$('.pet-heart'));
  await cloud.tap();
  assert.equal((await page.data('greeting')).pose, 'wink', 'follow-up tap is consumed once');
  await shot('room-cloud-touch');
  const next = await point();
  await touch('touchStart', next);
  const jitter = { ...next, x: next.x + 7 };
  await touch('touchMove', jitter);
  await touch('touchEnd', jitter);
  assert.equal(await page.data('petX'), startX);
  assert.equal((await page.data('greeting')).pose, 'laugh');
  const moved = { ...next, x: next.x + 34 };
  await touch('touchStart', next);
  await touch('touchMove', moved);
  await touch('touchEnd', moved);
  assert.ok((await page.data('petX')) > startX);
  assert.ok(!(await page.data('greeting')));
  const final = await point();
  await touch('touchStart', final);
  await touch('touchCancel', final);
  await cloud.tap();
  assert.ok(!(await page.data('greeting')), 'cancelling the gesture stays silent');
  assert.equal((await page.data('save')).revision, revision);
};
