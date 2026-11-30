const { createHash, randomBytes, scrypt, timingSafeEqual } = require('node:crypto');
const { promisify } = require('node:util');
const { createExpansionWorkspace } = require('../shared/expansion-workspace');
const {
  AUTH_ACTIONS,
  PUBLIC_ACTIONS,
  conflictUnless,
  invalidUnless,
  requireCondition,
  validateExpansionRequest,
} = require('../shared/expansion-contract');

const deriveKey = promisify(scrypt);
const SESSION_AGE = 8 * 60 * 60 * 1000;
const LIMIT_WINDOW = 15 * 60 * 1000;
const randomSecret = () => randomBytes(24).toString('hex');
const digest = (value) => createHash('sha256').update(value).digest();
const secretPattern = /^[a-f0-9]{48}$/;

function checkedUsername(value) {
  invalidUnless(
    typeof value === 'string' && /^[A-Za-z0-9_]{4,24}$/.test(value),
    '账号需包含 4 至 24 位字母、数字或下划线。',
  );
  return value.toLowerCase();
}

function checkedPassword(value) {
  invalidUnless(
    typeof value === 'string' && Array.from(value).length >= 15 && Array.from(value).length <= 64,
    '请填写 15 至 64 个字符的密码。',
  );
  return value;
}

function passwordKey(password, salt) {
  return deriveKey(password, salt, 64, { N: 32768, r: 8, p: 3, maxmem: 64 * 1024 * 1024 });
}

// Only instantiated by offline callers. A deployment needs persistent identity, session and quota stores.
function createExpansionCandidate({ clock = Date.now, templates, canCheckIn } = {}) {
  const workspace = createExpansionWorkspace({ clock, templates, canCheckIn });
  const accounts = new Map();
  const registering = new Set();
  const sessions = new Map();
  const attempts = new Map();
  const missingSalt = randomBytes(16);
  const missingKey = randomBytes(64);

  function countAttempt(key, limit) {
    const now = clock();
    for (const [id, bucket] of attempts) {
      if (bucket.until <= now) {
        attempts.delete(id);
      }
    }
    const bucket = attempts.get(key) || { count: 0, until: now + LIMIT_WINDOW };
    requireCondition(bucket.count < limit, 'FORBIDDEN', '请稍后再试。');
    bucket.count += 1;
    attempts.set(key, bucket);
  }

  function openSession(account) {
    for (const [key, session] of sessions) {
      if (session.expiresAt <= clock()) {
        sessions.delete(key);
      }
    }
    const token = randomSecret();
    sessions.set(digest(token).toString('hex'), {
      id: account.id,
      expiresAt: clock() + SESSION_AGE,
    });
    return { token, expiresIn: SESSION_AGE };
  }

  function resetRecovery(account) {
    const recoveryCode = randomSecret();
    account.recovery = digest(recoveryCode);
    return recoveryCode;
  }

  async function register(username, { password }) {
    checkedPassword(password);
    conflictUnless(!accounts.has(username) && !registering.has(username), '此账号已被使用。');
    registering.add(username);
    try {
      const salt = randomBytes(16);
      const key = await passwordKey(password, salt);
      const account = { id: randomSecret(), salt, key };
      const recoveryCode = resetRecovery(account);
      accounts.set(username, account);
      workspace.addProfile(account.id, '新同学');
      return { ...openSession(account), recoveryCode };
    } finally {
      registering.delete(username);
    }
  }

  async function login(username, { password }) {
    const account = accounts.get(username);
    const key = await passwordKey(checkedPassword(password), account?.salt || missingSalt);
    requireCondition(
      timingSafeEqual(key, account?.key || missingKey) && !!account,
      'UNAUTHENTICATED',
      '账号或密码有误。',
    );
    return openSession(account);
  }

  async function recover(username, { recoveryCode, password }) {
    checkedPassword(password);
    const account = accounts.get(username);
    const recovery = account?.recovery;
    const correct =
      typeof recoveryCode === 'string' &&
      secretPattern.test(recoveryCode) &&
      recovery &&
      timingSafeEqual(digest(recoveryCode), recovery);
    requireCondition(correct, 'UNAUTHENTICATED', '账号或恢复码有误。');
    const salt = randomBytes(16);
    const key = await passwordKey(password, salt);
    conflictUnless(account.recovery === recovery, '此恢复码已使用。');
    account.salt = salt;
    account.key = key;
    const updatedCode = resetRecovery(account);
    for (const [token, session] of sessions) {
      if (session.id === account.id) {
        sessions.delete(token);
      }
    }
    return { recoveryCode: updatedCode };
  }

  function sessionKey(token) {
    requireCondition(
      typeof token === 'string' && secretPattern.test(token),
      'UNAUTHENTICATED',
      '请先登录 MoodSky。',
    );
    const key = digest(token).toString('hex');
    requireCondition(sessions.get(key)?.expiresAt > clock(), 'UNAUTHENTICATED', '请重新登录。');
    return key;
  }

  const credentialActions = {
    'auth.register': register,
    'auth.login': login,
    'auth.recover': recover,
  };
  return {
    async dispatch(token, request) {
      const payload = validateExpansionRequest(request);
      if (request.action === 'auth.logout') {
        sessions.delete(sessionKey(token));
        return { signedOut: true };
      }
      if (AUTH_ACTIONS.includes(request.action)) {
        countAttempt('credential-requests', 30);
        const username = checkedUsername(payload.username);
        countAttempt(username, 8);
        return credentialActions[request.action](username, payload);
      }
      if (PUBLIC_ACTIONS.includes(request.action)) {
        return workspace.dispatch(null, request);
      }
      return workspace.dispatch(sessions.get(sessionKey(token)).id, request);
    },
  };
}

module.exports = { createExpansionCandidate };
