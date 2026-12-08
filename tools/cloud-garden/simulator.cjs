const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const automator = require(process.env.MINIPROGRAM_AUTOMATOR_MODULE || 'miniprogram-automator');
const delay = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
async function run() {
  const out = process.argv[2];
  assert(out, 'Provide a screenshot directory for the dedicated offline simulator');
  const mini = await automator.connect({
    wsEndpoint: 'ws://127.0.0.1:' + (process.env.GARDEN_PORT || 9427),
  });
  console.log('Connected to the simulator');
  const guest = process.env.GARDEN_FIXTURE_KEY || 'moodsky:garden:local:classic:guest';
  let created = false;
  try {
    const tap = async (selector) => {
      const page = await mini.currentPage();
      console.log(page.path, selector);
      await page.waitFor(selector);
      await (await page.$(selector)).tap();
      await delay(120);
    };
    const state = async () => (await mini.currentPage()).data();
    const shot = async (name) => {
      await delay(300);
      await mini.screenshot({ path: path.join(out, name + '.png') });
    };
    const waitPage = async (expected) => {
      for (let i = 0; i < 40; i++) {
        const page = await mini.currentPage();
        if (page?.path === expected) {
          return page;
        }
        await delay(100);
      }
      throw new Error('Timed out waiting for ' + expected);
    };
    const open = async () => {
      console.log('Open universe');
      if ((await mini.currentPage())?.path !== 'pages/universe/index') {
        await mini.switchTab('/pages/universe/index');
      }
      await waitPage('pages/universe/index');
      await tap('#cloud-garden');
      await waitPage('garden/index');
    };
    fs.mkdirSync(out, { recursive: true });
    await open();
    assert.equal(
      await mini.evaluate((key) => !wx.getStorageSync(key), guest),
      true,
      'Use a fresh offline simulator',
    );
    assert.equal(await mini.evaluate(() => getCurrentPages().pop()._key), guest);
    assert.equal((await state()).save.welcome, true);
    // Guard cleanup so this runner only removes its own synthetic local fixture.
    await tap('#enter');
    assert.equal(await mini.evaluate((key) => wx.getStorageSync(key)?.welcome, guest), false);
    created = true;
    await require('./room-touch.cjs')(mini, shot);
    await tap('#sky-menu');
    await tap('#sky-dusk');
    assert.equal((await state()).save.scene, 'dusk');
    await tap('#friends');
    for (const [action, result] of [
      ['water', '.care-bloom'],
      ['wind', '.care-gust'],
      ['star', '.care-starlight'],
      ['star', '.care-starlight'],
    ]) {
      const before = (await state()).careTakes[0].id;
      await tap('#' + action);
      assert.equal((await state()).careTakes[0].id, before + 1);
      assert.ok(await (await mini.currentPage()).$(result));
    }
    await delay(1450);
    assert.ok(await (await mini.currentPage()).$('.care-starlight'));
    await tap('#home');
    await tap('#settings');
    await tap('#reduce-motion');
    assert.equal((await state()).save.quiet, true);
    await tap('#home');
    await shot('01-island');
    await tap('#puzzles');
    await tap('#level-sun');
    await tap('#piece-0');
    await tap('#slot-0');
    assert.equal((await state()).save.round.tiles[0], true);
    await mini.navigateBack();
    await open();
    await tap('#resume');
    assert.equal((await state()).save.round.tiles[0], true);
    await shot('02-puzzle');
    const page = await mini.currentPage();
    const center = async (element) => {
      const box = await element.offset();
      const size = await element.size();
      return {
        identifier: 1,
        clientX: box.left + Number(size.width) / 2,
        clientY: box.top + Number(size.height) / 2 - (await page.scrollTop()),
      };
    };
    const piece = await page.$('#piece-1');
    const from = await center(piece);
    const to = await center(await page.$('#slot-1'));
    await piece.touchstart({ touches: [from], changedTouches: [from] });
    await piece.touchmove({ touches: [to], changedTouches: [to] });
    await piece.touchend({ touches: [], changedTouches: [to] });
    await delay(300);
    assert.equal((await state()).save.round.tiles[1], true, 'drag a piece into its slot');
    for (const i of [2, 3]) {
      await tap('#piece-' + i);
      await tap('#slot-' + i);
    }
    assert.equal((await state()).result.reward, 3);
    await tap('#home');
    await tap('#shop');
    await tap('#market');
    await tap('#buy-chime');
    await tap('#spot-0');
    await tap('#commit-prop');
    assert.equal((await state()).save.slots[0], 'chime');
    await tap('#buy-chime');
    await tap('#spot-2');
    await tap('#commit-prop');
    await tap('#home');
    await tap('#winds');
    await tap('#level-wind1');
    await shot('03-wind');
    for (let n = 0; n < 12 && (await state()).screen === 'game'; n++) {
      await tap('#hint');
      await tap('#wind-' + (await state()).hint);
    }
    assert.equal((await state()).result.reward, 3);
    await tap('#home');
    await tap('#codex');
    assert.equal((await state()).book.filter((item) => item.found).length, 2);
    await shot('04-codex');
    await tap('#home');
    await tap('#puzzles');
    await tap('#level-sun');
    for (const i of [0, 1, 2, 3]) {
      await tap('#piece-' + i);
      await tap('#slot-' + i);
    }
    assert.equal((await state()).result.reward, 0);
    assert.equal((await state()).save.dew, 3);
    await tap('#home');
    await mini.navigateBack();
    await waitPage('pages/universe/index');
    assert.equal((await state()).gardenCount, 2);
    await open();
    await require('./studio-simulator.cjs')({ mini, tap, state, shot, open });
    await tap('#settings');
    await tap('#reset-garden');
    await tap('#keep-garden');
    assert.equal((await state()).save.dew, 3);
    await tap('#reset-garden');
    await tap('#confirm-reset');
    for (let i = 0; i < 20 && !(await state()).save.welcome; i++) {
      await delay(150);
    }
    assert.equal(
      (await state()).save.welcome,
      true,
      'reset confirmation: ' + (await state()).busyError,
    );
    assert.equal(await mini.evaluate((key) => wx.getStorageSync(key), guest), '');
    console.log(
      'PASS changing sky, care, reduced motion, dragging, reset cancellation and confirmation;',
      'PASS native entry, first puzzle, persisted resume, purchase, placement, wind route, codex, replay balance',
    );
  } finally {
    if (created) {
      await mini.evaluate((key) => wx.removeStorageSync(key), guest);
      await mini.switchTab('/pages/universe/index');
    }
    await mini.disconnect();
  }
}
run().catch((error) => {
  console.error(error.message);
  process.exitCode = 1;
});
