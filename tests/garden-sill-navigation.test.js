const test = require('node:test');
const assert = require('node:assert/strict');
const {
  openSillShortcut,
  takeSillCalendarRequest,
} = require('../miniprogram/modules/garden/sill-navigation');
const {
  navigateOnce,
  pausePageNavigation,
  resetPageNavigation,
} = require('../miniprogram/modules/system/page-navigation');

test('sill links and the parent journal button contend for one navigation lock', () => {
  const page = {};
  const calls = [];
  const platform = {
    navigateTo(options) {
      calls.push(options);
    },
    switchTab(options) {
      calls.push(options);
    },
  };
  const write = () => navigateOnce(page, platform, '/pages/record/index?write=1');
  openSillShortcut(page, platform, 'wardrobe', write);
  openSillShortcut(page, platform, 'calendar', write);
  assert.equal(write(), false);
  assert.deepEqual(
    calls.map(({ url }) => url),
    ['/garden/index?from=sill&room=wardrobe'],
  );

  // A failed route unlocks; the existing journal method still handles the draft.
  calls[0].fail();
  openSillShortcut(page, platform, 'journal', write);
  openSillShortcut(page, platform, 'garden', write);
  assert.deepEqual(
    calls.map(({ url }) => url),
    ['/garden/index?from=sill&room=wardrobe', '/pages/record/index?write=1'],
  );
  pausePageNavigation(page);
  openSillShortcut(page, platform, 'calendar', write);
  assert.equal(calls.length, 2);
  resetPageNavigation(page);
  openSillShortcut(page, platform, 'unknown', write);
  openSillShortcut(page, platform, 'calendar', write);
  assert.equal(calls.at(-1).url, '/pages/universe/index');
  assert.equal(takeSillCalendarRequest(), true);
  assert.equal(takeSillCalendarRequest(), false);
  resetPageNavigation(page);
  openSillShortcut(page, platform, 'calendar', write);
  calls.at(-1).fail();
  assert.equal(takeSillCalendarRequest(), false);
  resetPageNavigation(page);
  openSillShortcut(page, platform, 'garden', write);
  assert.equal(calls.at(-1).url, '/garden/index?from=sill');
});
