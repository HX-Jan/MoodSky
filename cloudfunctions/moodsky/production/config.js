const { createHmac, timingSafeEqual } = require('node:crypto');
const APP_ID = 'wxf602e991ff44e6c8';
const ENV_ID = 'mood-sky-d5gqy3spkff37566d';
const RELEASE_VERSION = '0.5.6';
const PACKAGED_RELEASE = process.env.MOODSKY_PACKAGED_RELEASE === 'true';
const PACKAGED_CHECKINS_PAUSED =
  PACKAGED_RELEASE && process.env.MOODSKY_PACKAGED_CHECKINS_PAUSED !== 'false';
function readProductionConfig(env = {}) {
  if (env.MOODSKY_PRODUCTION_ENABLED !== 'true') {
    return null;
  }
  const names = ['IDENTITY', 'SESSION', 'RECEIPT'];
  const result = {};
  for (const name of names) {
    const value = env['MOODSKY_' + name + '_KEY_HEX'];
    if (typeof value !== 'string' || !/^[a-f0-9]{64}$/.test(value)) {
      return null;
    }
    result[name.toLowerCase() + 'Key'] = Buffer.from(value, 'hex');
  }
  if (new Set(names.map((name) => env['MOODSKY_' + name + '_KEY_HEX'])).size !== 3) {
    return null;
  }
  const pauseCheckins = env.MOODSKY_CAMPUS_CHECKIN_WRITES_PAUSED;
  result.phoneLoginEnabled = env.MOODSKY_PHONE_LOGIN_ENABLED === 'true';
  result.expansionEnabled = env.MOODSKY_EXPANSION_PILOT === 'true';
  result.expansionSharingEnabled = env.MOODSKY_EXPANSION_STRUCTURED_SHARING === 'true';
  result.expansionRegistrationCode = env.MOODSKY_EXPANSION_REGISTRATION_CODE;
  result.campusCheckinWritesPaused =
    pauseCheckins === undefined ? PACKAGED_CHECKINS_PAUSED : pauseCheckins !== 'false';
  return result;
}
function readServerConfig(env = {}, readLocal) {
  const names = [
    'MOODSKY_PRODUCTION_ENABLED',
    'MOODSKY_IDENTITY_KEY_HEX',
    'MOODSKY_SESSION_KEY_HEX',
    'MOODSKY_RECEIPT_KEY_HEX',
  ];
  // Platform settings take precedence, including an explicit emergency shutdown.
  if (names.some((name) => Object.hasOwn(env, name))) {
    return readProductionConfig(env);
  }
  let local;
  try {
    local = readLocal
      ? readLocal()
      : JSON.parse(
          require('node:fs').readFileSync(
            require('node:path').join(__dirname, 'runtime.local.json'),
            'utf8',
          ),
        );
  } catch {
    return null;
  }
  if (
    !local ||
    local.storage !== 'server-deployment-config-v1' ||
    local.appId !== APP_ID ||
    local.environmentId !== ENV_ID
  ) {
    return null;
  }
  // Explicit platform switches override deployment settings; an absent switch
  // must not erase the reviewed server-only value. Invalid values fail closed.
  const settings = { ...local };
  for (const name of [
    'MOODSKY_CAMPUS_CHECKIN_WRITES_PAUSED',
    'MOODSKY_PHONE_LOGIN_ENABLED',
    'MOODSKY_EXPANSION_PILOT',
    'MOODSKY_EXPANSION_STRUCTURED_SHARING',
    'MOODSKY_EXPANSION_REGISTRATION_CODE',
  ]) {
    if (env[name] !== undefined) {
      settings[name] = env[name];
    }
  }
  return readProductionConfig(settings);
}
function digest(key, kind, value) {
  return createHmac('sha256', key)
    .update(JSON.stringify([kind, APP_ID, value]))
    .digest('hex');
}
const accountId = (config, openid) =>
  'acct_' + digest(config.identityKey, 'wechat-account-v1', openid);
const registrationAccountId = (config, openid, generation) =>
  generation === 0
    ? accountId(config, openid)
    : 'acct_' + digest(config.identityKey, 'wechat-registration-v1', [openid, generation]);
const sessionScope = (config, ownerId) =>
  'scope_' + digest(config.sessionKey, 'session-v1', ownerId);
function same(left, right) {
  if (typeof left !== 'string' || typeof right !== 'string') {
    return false;
  }
  const a = Buffer.from(left);
  const b = Buffer.from(right);
  return a.length === b.length && timingSafeEqual(a, b);
}
module.exports = {
  APP_ID,
  ENV_ID,
  RELEASE_VERSION,
  readProductionConfig,
  readServerConfig,
  accountId,
  registrationAccountId,
  sessionScope,
  digest,
  same,
};
