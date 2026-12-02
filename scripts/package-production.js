// Explicit local packaging only: does not upload, provision, change rules, or enable services.
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const { execFileSync } = require('node:child_process');
const esbuild = require('esbuild');
const { assertSharedContracts } = require('./shared-contracts');
const { assertReleaseVersions } = require('./release-versions');
function buildProduction({
  outputRoot,
  sourceRoot = path.resolve(__dirname, '..'),
  functionName = 'moodsky-release',
  workerName = 'moodsky-release-maintenance',
  taskMode = 'closed',
  requireClean = false,
  phoneLoginEnabled = false,
  campusCheckinWritesPaused = true,
  expansionPilot = false,
} = {}) {
  if (
    typeof expansionPilot !== 'boolean' ||
    (expansionPilot && functionName !== 'moodsky-release')
  ) {
    throw new TypeError('Invalid expansion pilot configuration.');
  }
  if (typeof phoneLoginEnabled !== 'boolean') {
    throw new TypeError('phoneLoginEnabled must be a boolean.');
  }
  if (typeof campusCheckinWritesPaused !== 'boolean') {
    throw new TypeError('campusCheckinWritesPaused must be a boolean.');
  }
  if (!['closed', 'readOnly', 'enabled'].includes(taskMode)) {
    throw new TypeError('Choose a reviewed taskMode: closed, readOnly or enabled.');
  }
  if (
    !['moodsky', 'moodsky-release'].includes(functionName) ||
    !['moodsky-cleanup-worker', 'moodsky-release-maintenance'].includes(workerName)
  ) {
    throw new TypeError('Unknown release destination.');
  }
  if (!outputRoot || !path.isAbsolute(outputRoot) || fs.existsSync(outputRoot)) {
    throw new TypeError('Choose a new absolute output folder.');
  }
  const relative = path.relative(sourceRoot, outputRoot);
  if (!(relative === '..' || relative.startsWith('..' + path.sep) || path.isAbsolute(relative))) {
    throw new TypeError('Keep deployment output outside the checkout.');
  }
  assertSharedContracts(sourceRoot);
  const { APP_ID, ENV_ID, APP_VERSION, RELEASE_VERSION } = assertReleaseVersions(sourceRoot);
  const sourceCommit = execFileSync('git', ['rev-parse', 'HEAD'], {
    cwd: sourceRoot,
    encoding: 'utf8',
  }).trim();
  const sourceWorktreeDirty = Boolean(
    execFileSync('git', ['status', '--porcelain'], { cwd: sourceRoot, encoding: 'utf8' }).trim(),
  );
  if (requireClean && sourceWorktreeDirty) {
    throw new Error('Package releases from a clean checkout of the intended commit.');
  }
  const tracked = execFileSync(
    'git',
    ['ls-files', '-z', '--', 'miniprogram', 'project.config.json'],
    { cwd: sourceRoot, encoding: 'utf8' },
  )
    .split('\0')
    .filter(Boolean);
  const client = path.join(outputRoot, 'client');
  const hash = (file) => crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex');
  const hashes = {};
  for (const name of tracked) {
    if (
      name === 'miniprogram/config/environment.local.js' ||
      /(?:^|\/)(?:node_modules|\.env)(?:\/|$)/.test(name)
    ) {
      throw new Error('Private local file must not be tracked.');
    }
    const source = path.join(sourceRoot, name);
    if (!fs.lstatSync(source).isFile()) {
      throw new Error('Only regular tracked files can be packaged.');
    }
    const real = path.relative(sourceRoot, fs.realpathSync(source));
    if (real.startsWith('..') || path.isAbsolute(real)) {
      throw new Error('Source escaped checkout.');
    }
    const target = path.join(client, name);
    fs.mkdirSync(path.dirname(target), { recursive: true });
    fs.copyFileSync(source, target);
  }
  if (!fs.existsSync(path.join(client, 'miniprogram/pages/account/index.js'))) {
    throw new Error('Commit the production account page before packaging.');
  }
  const projectFile = path.join(client, 'project.config.json');
  const project = JSON.parse(fs.readFileSync(projectFile));
  if (project.appid !== APP_ID) {
    throw new Error('Wrong AppID.');
  }
  project.description = 'MoodSky ' + APP_VERSION + ' production package';
  project.cloudfunctionRoot = 'cloud/';
  project.setting.urlCheck = true;
  project.setting.uploadWithSourceMap = false;
  fs.writeFileSync(projectFile, JSON.stringify(project, null, 2) + '\n');
  // The IDE normalizes cloud roots outside an imported project. Import the package
  // root to keep both client and function folders inside the same real project.
  const rootProject = { ...project, miniprogramRoot: 'client/miniprogram/' };
  fs.writeFileSync(
    path.join(outputRoot, 'project.config.json'),
    JSON.stringify(rootProject, null, 2) + '\n',
  );
  const appFile = path.join(client, 'miniprogram/app.json');
  const app = JSON.parse(fs.readFileSync(appFile));
  delete app.permission;
  delete app.requiredPrivateInfos;
  fs.writeFileSync(appFile, JSON.stringify(app, null, 2) + '\n');
  fs.writeFileSync(
    path.join(client, 'miniprogram/config/environment.local.js'),
    'module.exports = ' +
      JSON.stringify(
        {
          cloudEnabled: true,
          cloudEnvId: ENV_ID,
          cloudFunctionName: functionName,
          journalDemo: false,
          trustedSessionEnabled: true,
          releaseProfile: 'production',
          buildCommit: sourceWorktreeDirty ? '' : sourceCommit,
          taskMode,
          explicitWechatLogin: !expansionPilot,
          phoneLoginEnabled,
          ...(expansionPilot ? { expansionPilot: true } : {}),
          requestTimeoutMs: 25000,
        },
        null,
        2,
      ) +
      ';\n',
  );
  const cloud = {};
  for (const [name, entry] of [
    [functionName, 'index.js'],
    [workerName, 'worker.js'],
  ]) {
    const target = path.join(outputRoot, 'cloud', name);
    fs.mkdirSync(target, { recursive: true });
    esbuild.buildSync({
      entryPoints: [path.join(sourceRoot, 'cloudfunctions/moodsky/production', entry)],
      outfile: path.join(target, 'index.js'),
      bundle: true,
      platform: 'node',
      format: 'cjs',
      target: 'node16',
      define: {
        'process.env.MOODSKY_PACKAGED_RELEASE': '"true"',
        'process.env.MOODSKY_PACKAGED_CHECKINS_PAUSED': JSON.stringify(
          String(campusCheckinWritesPaused),
        ),
        'process.env.MOODSKY_BUILD_COMMIT': JSON.stringify(sourceWorktreeDirty ? '' : sourceCommit),
      },
      external: ['wx-server-sdk', '@cloudbase/node-sdk'],
    });
    for (const file of ['package.json', 'package-lock.json']) {
      fs.copyFileSync(
        path.join(sourceRoot, 'cloudfunctions/moodsky', file),
        path.join(target, file),
      );
    }
    const serverFiles = ['index.js', 'package.json', 'package-lock.json'];
    if (name === functionName && (phoneLoginEnabled || expansionPilot)) {
      const openapi = [
        ...(phoneLoginEnabled ? ['phonenumber.getPhoneNumber'] : []),
        ...(expansionPilot ? ['security.msgSecCheck'] : []),
      ];
      fs.writeFileSync(
        path.join(target, 'config.json'),
        JSON.stringify({ permissions: { openapi } }, null, 2) + '\n',
      );
      serverFiles.push('config.json');
    }
    if (name === workerName) {
      fs.copyFileSync(
        path.join(sourceRoot, 'cloudfunctions/moodsky/production/timer.config.json'),
        path.join(target, 'config.json'),
      );
      serverFiles.push('config.json');
    }
    cloud[name] = Object.fromEntries(
      serverFiles.map((file) => [file, hash(path.join(target, file))]),
    );
  }
  const clientFiles = [...tracked, 'miniprogram/config/environment.local.js'];
  for (const name of clientFiles) {
    hashes[name] = hash(path.join(client, name));
  }
  const manifest = {
    status: 'local-candidate-not-deployed',
    expansionPilot,
    phoneLoginEnabled,
    taskMode,
    campusCheckinWritesPausedByDefault: campusCheckinWritesPaused,
    uploadVersion: APP_VERSION,
    serverBuildVersion: RELEASE_VERSION,
    sourceCommit,
    sourceWorktreeDirty,
    appId: APP_ID,
    environmentId: ENV_ID,
    functionName,
    workerName,
    filing: 'not-checked-by-packager',
    wechatCertification: 'not-checked-by-packager',
    clientHashes: hashes,
    rootProjectHash: hash(path.join(outputRoot, 'project.config.json')),
    cloudHashes: cloud,
    sourcePersonalConfigIncluded: false,
    serverSecretsIncluded: false,
    locationApiEnabled: false,
    uploaded: false,
    deployed: false,
    cloudLifecycleVerified: false,
    phoneVerified: false,
    submittedForReview: false,
    publicRelease: false,
  };
  fs.writeFileSync(
    path.join(outputRoot, 'manifest.json'),
    JSON.stringify(manifest, null, 2) + '\n',
  );
  fs.writeFileSync(
    path.join(outputRoot, 'server.env.example'),
    '# Server-only values. Keep the identity key stable; retain all keys in a secure backup.\n' +
      'MOODSKY_PRODUCTION_ENABLED=false\nMOODSKY_IDENTITY_KEY_HEX=\nMOODSKY_SESSION_KEY_HEX=\nMOODSKY_RECEIPT_KEY_HEX=\n' +
      'MOODSKY_CAMPUS_CHECKIN_WRITES_PAUSED=' +
      campusCheckinWritesPaused +
      '\nMOODSKY_PHONE_LOGIN_ENABLED=false\n' +
      'MOODSKY_EXPANSION_PILOT=false\nMOODSKY_EXPANSION_STRUCTURED_SHARING=false\n',
  );
  return { outputRoot, clientFiles: clientFiles.length, version: APP_VERSION, manifest };
}
if (require.main === module) {
  const taskMode = process.argv[3];
  const checkins = process.argv[4] || '--campus-checkins=paused';
  if (
    !['--campus-checkins=paused', '--campus-checkins=enabled'].includes(checkins) ||
    (process.argv[5] !== undefined && process.argv[5] !== '--expansion-pilot') ||
    process.argv.length > 6
  ) {
    throw new TypeError('Choose --campus-checkins=paused or --campus-checkins=enabled.');
  }
  const result = buildProduction({
    outputRoot: process.argv[2],
    taskMode: taskMode === 'isolated' ? undefined : taskMode,
    requireClean: true,
    expansionPilot: process.argv[5] === '--expansion-pilot',
    campusCheckinWritesPaused: checkins !== '--campus-checkins=enabled',
  });
  console.log(
    JSON.stringify({
      outputRoot: result.outputRoot,
      clientFiles: result.clientFiles,
      version: result.version,
      taskMode: result.manifest.taskMode,
      campusCheckinWritesPausedByDefault: result.manifest.campusCheckinWritesPausedByDefault,
    }),
  );
}
module.exports = { buildProduction };
