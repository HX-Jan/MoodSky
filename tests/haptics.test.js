const assert = require('node:assert/strict');
const test = require('node:test');
const { vibrateLight } = require('../miniprogram/modules/system/haptics');

test('light haptics are optional and respect reduced motion', (t) => {
  const vibrateShort = t.mock.fn(({ type, fail }) => {
    assert.equal(type, 'light');
    fail();
  });
  vibrateLight({ vibrateShort });
  vibrateLight({ vibrateShort }, { quiet: true });
  assert.equal(vibrateShort.mock.callCount(), 1);
  assert.doesNotThrow(() => vibrateLight());
  assert.doesNotThrow(() => vibrateLight({}));
  assert.doesNotThrow(() =>
    vibrateLight({
      vibrateShort() {
        throw new Error('unsupported');
      },
    }),
  );
});
