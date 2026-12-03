const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const {
  measureSourcePackages,
  assertSourcePackageBudget,
  SOURCE_PACKAGE_BUDGET,
} = require('../scripts/mini-program-package-budget');

function fixture(t, files) {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'moodsky-package-budget-'));
  t.after(() => fs.rmSync(directory, { recursive: true, force: true }));
  for (const [relative, bytes] of Object.entries(files)) {
    const file = path.join(directory, relative);
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, Buffer.alloc(bytes));
  }
  return directory;
}

test('source size follows app.json and counts each file once', (t) => {
  const root = fixture(t, {
    'app.json': 5,
    'garden/index.js': 9,
    'extra/ui/index.wxml': 10,
    'garden-preview/cover.png': 12,
    'config/environment.local.js': 25,
  });
  const config = { subpackages: [{ root: 'garden' }, { root: 'extra/ui/' }] };
  const sizes = new Map(
    measureSourcePackages(root, config).map(({ name, bytes }) => [name, bytes]),
  );
  assert.deepEqual(
    sizes,
    new Map([
      ['main', 17],
      ['extra/ui', 10],
      ['garden', 9],
    ]),
  );
});

test('the budget reports every overflowing package and its largest files in order', (t) => {
  const root = fixture(t, {
    'app.js': SOURCE_PACKAGE_BUDGET + 1,
    'garden/code.js': SOURCE_PACKAGE_BUDGET,
    'garden/scene.png': 200,
  });
  const config = { subPackages: [{ root: 'garden' }] };
  assert.throws(() => assertSourcePackageBudget(measureSourcePackages(root, config)), {
    message:
      /main exceeds source budget[\s\S]*app\.js[\s\S]*garden exceeds source budget[\s\S]*garden\/code\.js[\s\S]*garden\/scene\.png/,
  });
});

test('source at the safety threshold passes', (t) => {
  const root = fixture(t, { 'main.js': SOURCE_PACKAGE_BUDGET });
  const packages = measureSourcePackages(root, {});
  assert.match(assertSourcePackageBudget(packages), /main 1800\.0 KiB/);
});
