const test = require('node:test');
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { createRequire } = require('node:module');
const { runInNewContext } = require('node:vm');
const game = require('../miniprogram/garden/game');
const { initial, createStore, buy } = require('../miniprogram/garden/store');
const { frame, unlocked } = require('../miniprogram/garden/studio');
const { dailyCheckIn, getGrowthStage, localDateKey, nurtureCloud } = game;

function memory() {
  const rows = new Map();
  const platform = {
    getStorageSync: (key) => rows.get(key),
    setStorageSync: (key, value) => rows.set(key, value),
    removeStorageSync: (key) => rows.delete(key),
  };
  return { rows, platform, store: createStore(platform, 'garden') };
}

const day = '2026-12-03';
const nextDay = '2026-12-04';

for (const version of [1, 2, 3]) {
  test(`v${version} legacy saves retain their items, costume, and dew on migration`, () => {
    const { rows, store } = memory();
    const legacy = {
      version,
      revision: 5,
      welcome: false,
      scene: 'rain',
      sound: true,
      quiet: false,
      dew: 6,
      cleared: ['star'],
      owned: ['pinwheel', 'chime'],
      slots: [null, 'chime', null],
      round: game.start('sun'),
    };
    const wear = { head: 'leaf', neck: 'scarf', side: 'bag' };
    if (version >= 2) {
      if (version === 3) {
        Object.assign(wear, { body: 'denim', face: 'wink' });
      }
      Object.assign(legacy, {
        shape: 'bunny',
        wear,
        hangers: [{ ...wear }, null],
        sprouted: true,
        tune: null,
      });
      legacy.strip = ['sit', 'listen', 'laugh'].map((pose) => frame(legacy, pose, 1));
    }
    rows.set('garden', legacy);
    const save = store.load();
    assert.equal(save.version, 3);
    assert.equal(save.revision, 5);
    assert.deepEqual(save.nurture, {
      exp: 0,
      moodValue: 70,
      careCount: 0,
      lastCheckInDate: '',
      checkInStreak: 0,
      totalCheckIns: 0,
      careLog: { date: '', sun: 0, dew: 0, breeze: 0 },
    });
    assert.equal(save.dew, legacy.dew);
    assert.deepEqual(save.owned, legacy.owned);
    assert.deepEqual(save.slots, legacy.slots);
    assert.deepEqual(save.cleared, legacy.cleared);
    assert.deepEqual(save.round, legacy.round);
    assert.ok(unlocked(save, 'lamp'));
    if (version >= 2) {
      const migratedWear = { body: '', face: 'sit', ...wear };
      assert.deepEqual(save.wear, migratedWear);
      assert.deepEqual(save.hangers[0], migratedWear);
      assert.deepEqual(save.strip[0].wear, migratedWear);
      assert.equal(save.shape, 'bunny');
      assert.ok(unlocked(save, 'boat'));
    }
    assert.equal(rows.get('garden'), legacy);
    assert.equal(legacy.nurture, undefined);
    const first = dailyCheckIn(save, day);
    const updated = store.update(5, (draft) => Object.assign(draft, first.save));
    assert.deepEqual(store.load(), updated);
    assert.equal(updated.revision, 6);
    assert.equal(updated.dew, 9);
    assert.equal(updated.nurture.exp, 18);
  });
}

test('partial nurture fields normalize without losing valid stored values', () => {
  const { rows, store } = memory();
  const save = initial();
  save.nurture = {
    exp: 42,
    moodValue: 104,
    careCount: -3,
    lastCheckInDate: '2026-02-29',
    checkInStreak: 5,
    totalCheckIns: 8,
    careLog: { date: day, sun: 1, dew: '1', breeze: 3 },
  };
  rows.set('garden', save);
  assert.deepEqual(store.load().nurture, {
    exp: 42,
    moodValue: 100,
    careCount: 0,
    lastCheckInDate: '',
    checkInStreak: 0,
    totalCheckIns: 8,
    careLog: { date: day, sun: 1, dew: 0, breeze: 1 },
  });
  assert.equal(rows.get('garden').nurture.moodValue, 104);
});

test('growth stages cover every threshold and expose progress within the current stage', () => {
  const stages = [
    [0, 29, 30, '软萌云团'],
    [30, 79, 80, '棉花糖云'],
    [80, 149, 150, '软陶晴云'],
    [150, 259, 260, '星纱舒云'],
    [260, 900, null, '流霞天云'],
  ];
  for (const [index, [minExp, high, nextExp, name]] of stages.entries()) {
    const level = index + 1;
    assert.deepEqual(getGrowthStage(minExp), {
      level,
      name,
      title: `Lv.${level} · ${name}`,
      minExp,
      nextExp,
      progressPct: nextExp === null ? 100 : 0,
    });
    assert.equal(getGrowthStage(high).level, level);
    assert.equal(
      getGrowthStage(high).progressPct,
      nextExp === null ? 100 : Math.floor(((high - minExp) / (nextExp - minExp)) * 100),
    );
  }
  assert.equal(getGrowthStage(55).progressPct, 50);
  for (const invalid of [-1, undefined, NaN, Infinity, '30']) {
    assert.deepEqual(getGrowthStage(invalid), getGrowthStage(0));
  }
});

test('check-in grants XP, mood and spendable dew once per local day', () => {
  const before = initial();
  const first = dailyCheckIn(before, day);
  assert.equal(first.alreadyCheckedIn, false);
  assert.deepEqual(first.reward, { exp: 18, dew: 3 });
  assert.equal(first.save.dew, 3);
  assert.equal(first.save.nurture.exp, 18);
  assert.equal(first.save.nurture.moodValue, 75);
  assert.equal(first.save.nurture.lastCheckInDate, day);
  assert.equal(first.save.nurture.checkInStreak, 1);
  assert.equal(first.save.nurture.totalCheckIns, 1);
  assert.equal(before.dew, 0);
  assert.equal(before.nurture.exp, 0);

  const again = dailyCheckIn(first.save, day);
  assert.equal(again.alreadyCheckedIn, true);
  assert.equal(again.reward, null);
  assert.equal(again.save, first.save);
  buy(first.save, 'chime');
  assert.equal(first.save.dew, 0);
  assert.ok(first.save.owned.includes('chime'));
  assert.equal(localDateKey(new Date('2026-12-03T15:59:00Z')), day);
});

test('consecutive days cross calendar boundaries and the streak bonus caps at 12 XP', () => {
  let save = initial();
  const dates = ['2028-02-28', '2028-02-29', '2028-03-01', '2028-03-02', '2028-03-03'];
  const rewards = [18, 22, 26, 30, 30];
  for (const [index, date] of dates.entries()) {
    const result = dailyCheckIn(save, date);
    assert.equal(result.save.nurture.checkInStreak, index + 1);
    assert.equal(result.reward.exp, rewards[index]);
    assert.equal(result.leveledUp, index === 1 || index === 3);
    save = result.save;
  }
  assert.equal(game.currentStreak(save.nurture, '2028-03-04'), 5);
  assert.equal(game.currentStreak(save.nurture, '2028-03-05'), 0);
  const resumed = dailyCheckIn(save, '2028-03-05');
  assert.equal(resumed.save.nurture.checkInStreak, 1);
  assert.equal(resumed.save.nurture.totalCheckIns, 6);
  assert.equal(resumed.reward.exp, 18);
  assert.equal(resumed.save.nurture.moodValue, 100);
});

test('invalid and backward dates cannot grant a second daily reward', () => {
  const { save } = dailyCheckIn(initial(), day);
  for (const date of ['', '2026-2-3', '2026-02-30', '2026-12-02']) {
    const response = dailyCheckIn(save, date);
    assert.equal(response.save, save);
    assert.equal(response.alreadyCheckedIn, false);
    assert.equal(response.reward, null);
  }
});

test('each care action raises XP and mood, once per action per day', () => {
  let save = initial();
  for (const [action, exp, mood] of [
    ['sun', 8, 6],
    ['dew', 10, 8],
    ['breeze', 6, 10],
  ]) {
    const before = save;
    const result = nurtureCloud(before, action, day);
    save = result.save;
    assert.equal(result.limited, false);
    assert.equal(result.leveledUp, false);
    assert.equal(save.nurture.exp, before.nurture.exp + exp);
    assert.equal(save.nurture.moodValue, before.nurture.moodValue + mood);
    assert.equal(save.nurture.careCount, before.nurture.careCount + 1);
    assert.equal(save.dew, before.dew);
    assert.equal(before.nurture.careLog[action], 0);
    assert.equal(nurtureCloud(save, action, day).limited, true);
    assert.equal(nurtureCloud(save, action, day).save, save);
  }
  assert.deepEqual(save.nurture.careLog, { date: day, sun: 1, dew: 1, breeze: 1 });
  const next = nurtureCloud(save, 'sun', nextDay);
  assert.deepEqual(next.save.nurture.careLog, { date: nextDay, sun: 1, dew: 0, breeze: 0 });
  assert.equal(next.save.nurture.moodValue, 100);
  assert.equal(next.leveledUp, true);
  assert.equal(next.stage.name, '棉花糖云');
  assert.equal(nurtureCloud(next.save, 'dew', day).save, next.save);
});

test('invalid care actions and dates leave the save untouched', () => {
  const save = initial();
  for (const action of ['water', 'constructor', '__proto__', undefined]) {
    const result = nurtureCloud(save, action, day);
    assert.equal(result.save, save);
    assert.equal(result.limited, false);
    assert.equal(result.leveledUp, false);
    assert.deepEqual(result.stage, getGrowthStage(0));
    assert.ok(result.feedback);
  }
  assert.equal(nurtureCloud(save, 'sun', '2026-13-01').save, save);
});

test('home actions persist through the garden store, refresh at midnight, and respect write failure', () => {
  const filename = require.resolve('../miniprogram/garden/index');
  const requirePage = createRequire(filename);
  const { rows, platform } = memory();
  const { levels } = require('../miniprogram/garden/catalogue');
  const [clearedPuzzle, clearedWind] = ['puzzle', 'wind'].map(
    (kind) => levels.find((level) => level.kind === kind).id,
  );
  rows.set('garden', { ...initial(), welcome: false, cleared: [clearedPuzzle, clearedWind] });
  let vibrations = 0;
  platform.vibrateShort = ({ type }) => {
    assert.equal(type, 'light');
    vibrations++;
  };
  const timers = new Map();
  const delays = new Map();
  let timerId = 0;
  let today = day;
  let page;
  runInNewContext(readFileSync(filename, 'utf8'), {
    require(id) {
      const overrides = {
        '../config/environment.local': {},
        '../modules/expansion/workspace-client': { getWorkspace: () => ({}) },
        '../services/session-state': { cloudSessionState: { subscribe: () => () => {} } },
        '../modules/garden/storage-key': { activeGardenKey: () => 'garden' },
        '../modules/share/app-share': { isTimelinePreview: () => false },
        './game': { ...game, localDateKey: () => today },
      };
      return overrides[id] ?? requirePage(id);
    },
    Page: (options) => {
      page = options;
      page.setData = (patch) => Object.assign(page.data, patch);
    },
    wx: platform,
    Date: class extends Date {
      constructor() {
        super(today + 'T15:59:59.950Z');
      }
    },
    setTimeout: (fn, delay) => {
      timers.set(++timerId, fn);
      delays.set(timerId, delay);
      return timerId;
    },
    clearTimeout: (id) => timers.delete(id),
  });
  const tap = (action) => page.tendCloud({ currentTarget: { dataset: { action } } });
  page.onShow();
  assert.equal(delays.get(page._gardenDayTimer), 1000);
  for (const kind of ['puzzle', 'wind']) {
    assert.equal(
      page.data.levelProgress[kind].total,
      levels.filter((level) => level.kind === kind).length,
    );
    assert.equal(page.data.levelProgress[kind].cleared, 1);
  }
  let rectReady;
  page.createSelectorQuery = () => ({
    select() {
      return this;
    },
    boundingClientRect(callback) {
      rectReady = callback;
      return this;
    },
    exec() {},
  });
  const touch = (x) => ({ clientX: x, clientY: 10 });
  page.pickUpCloud({ touches: [touch(10)] });
  page.carryCloud({ touches: [touch(40)] });
  assert.equal(page._carried, false);
  rectReady({ width: 200, height: 120 });
  page.carryCloud({ touches: [touch(40)] });
  assert.equal(page._carried, true);
  const first = page.data.petX;
  page.carryCloud({ touches: [touch(60)] });
  assert.equal(page.data.petX, first);
  page.putDownCloud({ type: 'touchcancel' });
  assert.equal(page._grip, null);
  assert.equal(page._carried, false);
  tap('check-in');
  tap('dew');
  assert.equal(page.data.checkedIn, true);
  assert.equal(page.data.carePills[1].done, true);
  assert.equal(rows.get('garden').dew, 3);
  assert.equal(rows.get('garden').nurture.exp, 28);
  assert.equal(rows.get('garden').revision, 2);
  tap('check-in');
  tap('dew');
  assert.equal(rows.get('garden').revision, 2);
  assert.equal(vibrations, 2);

  today = nextDay;
  const midnight = timers.get(page._gardenDayTimer);
  timers.delete(page._gardenDayTimer);
  midnight();
  assert.equal(page.data.checkedIn, false);
  assert.equal(page.data.carePills[1].done, false);
  assert.equal(page.data.streak, 1);
  platform.setStorageSync = () => {
    throw new Error('storage full');
  };
  tap('check-in');
  assert.equal(page.data.checkedIn, false);
  assert.match(page.data.busyError, /storage full/);
  assert.equal(vibrations, 2);
  assert.equal(rows.get('garden').nurture.exp, 28);
  page.onHide();
  assert.equal(timers.size, 0);
});

test('garden care and photos share the UTC+8 day boundary independently of the host timezone', () => {
  const before = new Date('2026-12-03T15:59:59.999Z');
  const after = new Date('2026-12-03T16:00:00.000Z');
  assert.equal(localDateKey(before), '2026-12-03');
  assert.equal(localDateKey(after), '2026-12-04');
});
