const fs = require('node:fs');
const path = require('node:path');

const SOURCE_PACKAGE_BUDGET = 1800 * 1024;
const LOCAL_ENVIRONMENT = 'config/environment.local.js';

function measureSourcePackages(miniprogramRoot, app) {
  const subpackages = (app.subPackages || app.subpackages || [])
    .map(({ root }) => root.replace(/\/+$/, ''))
    .sort((left, right) => right.length - left.length);
  const packages = new Map(
    ['main', ...subpackages].map((name) => [name, { name, bytes: 0, files: [] }]),
  );

  function visit(directory, prefix = '') {
    for (const entry of fs.readdirSync(directory, { withFileTypes: true })) {
      const file = path.join(directory, entry.name);
      const relative = prefix + entry.name;
      if (entry.isDirectory()) {
        visit(file, relative + '/');
      } else if (entry.isFile()) {
        if (relative === LOCAL_ENVIRONMENT) {
          continue;
        }
        const owner = subpackages.find((root) => relative.startsWith(root + '/')) || 'main';
        const bucket = packages.get(owner);
        const bytes = fs.statSync(file).size;
        bucket.bytes += bytes;
        bucket.files.push({ path: relative, bytes });
      } else {
        throw new Error('Unsupported entry in mini-program source: ' + relative);
      }
    }
  }

  visit(miniprogramRoot);
  return [...packages.values()];
}

const kib = (bytes) => (bytes / 1024).toFixed(1) + ' KiB';

function assertSourcePackageBudget(packages, limit = SOURCE_PACKAGE_BUDGET) {
  const overBudget = packages.filter(({ bytes }) => bytes > limit);
  if (overBudget.length) {
    const details = overBudget.map(({ name, bytes, files }) => {
      const largest = files
        .slice()
        .sort((a, b) => b.bytes - a.bytes || a.path.localeCompare(b.path))
        .slice(0, 5)
        .map((file) => '  ' + kib(file.bytes) + '  ' + file.path);
      return [
        name + ' exceeds source budget (' + kib(bytes) + ' > ' + kib(limit) + ')',
        ...largest,
      ].join('\n');
    });
    throw new Error(details.join('\n'));
  }
  return (
    packages.map(({ name, bytes }) => name + ' ' + kib(bytes)).join(', ') +
    ' (limit ' +
    kib(limit) +
    ' per package)'
  );
}

module.exports = { measureSourcePackages, assertSourcePackageBudget, SOURCE_PACKAGE_BUDGET };
