const { createHash, randomBytes, scrypt, timingSafeEqual } = require('node:crypto');
const { promisify } = require('node:util');
const { createExpansionWorkspace } = require('../shared/expansion-workspace');
const { AppError } = require('../shared/result');
const {
  NICKNAMES,
  checkedNickname,
  CAMPUS_PUBLICATION_TAGS,
  PUBLIC_ACTIONS,
  PASSWORD_CONFIRMATION_ACTIONS,
  conflictUnless,
  invalidUnless,
  requireCondition,
  validateExpansionRequest,
} = require('../shared/expansion-contract');

const deriveKey = promisify(scrypt);
const SESSION_AGE = 8 * 60 * 60 * 1000;
const LIMIT_WINDOW = 15 * 60 * 1000;
const CLOSE_AGE = 24 * 60 * 60 * 1000;
const randomSecret = () => randomBytes(24).toString('hex');
const digest = (value) => createHash('sha256').update(value).digest();
const secretPattern = /^[a-f0-9]{48}$/;
const missingSalt = randomBytes(16);
const missingKey = randomBytes(64);

class CredentialFailure extends AppError {}

const isCredentialAction = (action) =>
  ['auth.register', 'auth.login', 'auth.recover'].includes(action) ||
  PASSWORD_CONFIRMATION_ACTIONS.includes(action);
const isNicknameUpdate = (action, payload) =>
  action === 'profile.update' && payload?.nickname !== undefined;
const isCampusPublication = (action) => action === 'campus.publishPlace';
const needsPreparation = (action, payload) =>
  isCredentialAction(action) || isNicknameUpdate(action, payload) || isCampusPublication(action);

function checkedUsername(value) {
  const username = typeof value === 'string' ? value.trim() : '';
  invalidUnless(username.length > 0, '请输入账号。');
  return username.toLowerCase();
}

function checkedPassword(value) {
  invalidUnless(
    typeof value === 'string' && Array.from(value).length >= 8,
    '密码至少需要 8 个字符。',
  );
  return value;
}

function passwordKey(password, salt) {
  return deriveKey(password, salt, 64, { N: 32768, r: 8, p: 3, maxmem: 64 * 1024 * 1024 });
}

async function newPassword(password) {
  const salt = randomBytes(16);
  return { salt, key: await passwordKey(checkedPassword(password), salt) };
}

function createExpansionCandidate({
  clock = Date.now,
  templates,
  canCheckIn,
  allowExternalCard,
  state = {},
  maxAccounts = Infinity,
  generateId,
  receiptMaxAge,
  receiptInput,
  writeProjection,
  callerDigest,
  replaceLoginSession = false,
  reviewNickname,
  reviewCampusPublication,
} = {}) {
  const workspace = createExpansionWorkspace({
    clock,
    templates,
    canCheckIn,
    allowExternalCard,
    generateId,
    generateFriendCode: () => randomBytes(8).toString('hex'),
    receiptMaxAge,
    receiptInput,
    writeProjection,
    state: state.workspace,
  });
  const accounts = new Map(
    (state.accounts || []).map(([username, account]) => [
      username,
      {
        ...account,
        salt: Buffer.from(account.salt, 'hex'),
        key: Buffer.from(account.key, 'hex'),
        recovery: Buffer.from(account.recovery, 'hex'),
      },
    ]),
  );
  const sessions = new Map((state.sessions || []).filter(([, row]) => row.expiresAt > clock()));
  const closedTokens = new Map((state.closedTokens || []).filter(([, until]) => until > clock()));
  const attempts = new Map((state.attempts || []).filter(([, bucket]) => bucket.until > clock()));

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

  function openSession(account) {
    const token = randomSecret();
    sessions.set(digest(token).toString('hex'), {
      id: account.id,
      expiresAt: clock() + SESSION_AGE,
    });
    return { token, accountId: account.id, expiresIn: SESSION_AGE };
  }

  function revokeSessions(id, keep) {
    for (const [key, session] of sessions) {
      if (session.id === id && key !== keep) {
        sessions.delete(key);
      }
    }
  }

  function resetRecovery(account) {
    const recoveryCode = randomSecret();
    account.recovery = digest(recoveryCode);
    return recoveryCode;
  }

  // Keep the existing short-name counters and bound the size of new counter keys.
  const usernameBudgetKey = (username) =>
    username.length <= 24
      ? 'username:' + username
      : 'username-sha256:' + digest(JSON.stringify(username)).toString('hex');

  function budgets(username) {
    return [
      ['global', 240],
      ...(callerDigest ? [['caller:' + callerDigest, 30]] : []),
      [usernameBudgetKey(username), 8],
    ];
  }

  function checkBudget(username) {
    for (const [key, limit] of budgets(username)) {
      const bucket = attempts.get(key);
      requireCondition(
        !bucket || bucket.until <= clock() || bucket.count < limit,
        'FORBIDDEN',
        '请稍后再试。',
      );
    }
  }

  function failed(username, code, message) {
    const now = clock();
    for (const [key] of budgets(username)) {
      const bucket = attempts.get(key);
      attempts.set(
        key,
        bucket?.until > now
          ? { ...bucket, count: bucket.count + 1 }
          : { count: 1, until: now + LIMIT_WINDOW },
      );
    }
    throw new CredentialFailure(code, message);
  }

  function closedBefore(token) {
    return (
      typeof token === 'string' &&
      secretPattern.test(token) &&
      closedTokens.get(digest(token).toString('hex')) > clock()
    );
  }

  function subject(token, action, payload) {
    if (PASSWORD_CONFIRMATION_ACTIONS.includes(action)) {
      if (action === 'account.close') {
        invalidUnless(payload.confirm === 'CLOSE', '请确认注销操作。');
      }
      const key = sessionKey(token);
      const id = sessions.get(key).id;
      const [username, account] = [...accounts].find(([, value]) => value.id === id);
      return { username, account, key };
    }
    const username = checkedUsername(payload.username);
    return { username, account: accounts.get(username) };
  }

  function fingerprint(account) {
    return (
      account &&
      [
        account.id,
        account.salt.toString('hex'),
        account.key.toString('hex'),
        account.recovery.toString('hex'),
      ].join(':')
    );
  }

  function checkRegistration(username) {
    conflictUnless(!accounts.has(username), '此账号已被使用。');
    requireCondition(accounts.size < maxAccounts, 'FORBIDDEN', '本次试用账号名额已满。');
  }

  async function approvedNickname(input) {
    const nickname = checkedNickname(input);
    const suggestion = await reviewNickname?.(nickname);
    invalidUnless(
      suggestion !== 'review' && suggestion !== 'risky',
      '这个昵称暂不能使用，请换一个。',
    );
    requireCondition(suggestion === 'pass', 'NETWORK_ERROR', '暂时无法检查昵称，请稍后再试。');
    return nickname;
  }

  async function prepare(token, request) {
    const payload = validateExpansionRequest(request);
    const { action } = request;
    if (isNicknameUpdate(action, payload)) {
      const self = sessions.get(sessionKey(token)).id;
      if (workspace.hasReceipt(self, request)) {
        return {};
      }
      return { self, nickname: await approvedNickname(payload.nickname) };
    }
    if (isCampusPublication(action)) {
      const self = sessions.get(sessionKey(token)).id;
      if (workspace.hasReceipt(self, request)) {
        return {};
      }
      const publication = workspace.campusPublicationInput(self, payload);
      const suggestion = await reviewCampusPublication?.(
        [
          publication.place,
          publication.description,
          publication.tip,
          ...publication.tags.filter((tag) => !CAMPUS_PUBLICATION_TAGS.includes(tag)),
        ]
          .filter(Boolean)
          .join('\n'),
      );
      invalidUnless(
        suggestion !== 'review' && suggestion !== 'risky',
        '内容暂不能发布，请修改后再试。',
      );
      requireCondition(
        suggestion === 'pass',
        'NETWORK_ERROR',
        '暂时无法检查发布内容，请稍后重试。',
      );
      return { self, publication };
    }
    if (action === 'account.close' && closedBefore(token)) {
      return {};
    }
    const { username, account } = subject(token, action, payload);
    if (action === 'auth.register') {
      checkRegistration(username);
      checkedPassword(payload.password);
      const nickname =
        payload.nickname === undefined ? undefined : await approvedNickname(payload.nickname);
      return { nickname, next: await newPassword(payload.password) };
    }
    checkBudget(username);
    const current = fingerprint(account);
    if (action === 'auth.recover') {
      checkedPassword(payload.password);
      const correct =
        typeof payload.recoveryCode === 'string' &&
        secretPattern.test(payload.recoveryCode) &&
        !!account &&
        timingSafeEqual(digest(payload.recoveryCode), account.recovery);
      return {
        current,
        correct,
        ...(correct ? { next: await newPassword(payload.password) } : {}),
      };
    }
    if (action === 'account.changePassword') {
      checkedPassword(payload.newPassword);
    }
    const key = await passwordKey(checkedPassword(payload.password), account?.salt || missingSalt);
    const correct = timingSafeEqual(key, account?.key || missingKey) && !!account;
    const next =
      correct && action === 'account.changePassword'
        ? await newPassword(payload.newPassword)
        : undefined;
    return { current, correct, next };
  }

  function applyCredential(token, action, payload, prepared) {
    if (action === 'account.close' && closedBefore(token)) {
      return { closed: true };
    }
    const { username, account, key } = subject(token, action, payload);
    if (action === 'auth.register') {
      checkRegistration(username);
      const created = { id: randomSecret(), ...prepared.next };
      const recoveryCode = resetRecovery(created);
      accounts.set(username, created);
      const name = prepared.nickname ?? NICKNAMES[randomBytes(1)[0] % NICKNAMES.length];
      workspace.addProfile(created.id, name, randomBytes(8).toString('hex'));
      return { ...openSession(created), recoveryCode };
    }
    checkBudget(username);
    conflictUnless(fingerprint(account) === prepared.current, '账号资料已更新，请重新操作。');
    if (!prepared.correct) {
      if (action === 'auth.recover') {
        failed(username, 'UNAUTHENTICATED', '账号或恢复码有误。');
      }
      if (action === 'auth.login') {
        failed(username, 'UNAUTHENTICATED', '账号或密码有误。');
      }
      failed(username, 'FORBIDDEN', '当前密码有误。');
    }

    switch (action) {
      case 'auth.login': {
        attempts.delete(usernameBudgetKey(username));
        if (replaceLoginSession) {
          const oldest = [...sessions].find(([, session]) => session.id === account.id);
          if (oldest) {
            sessions.delete(oldest[0]);
          }
        }
        return openSession(account);
      }
      case 'auth.recover':
        Object.assign(account, prepared.next);
        revokeSessions(account.id);
        return { recoveryCode: resetRecovery(account) };
      case 'account.rotateRecovery':
        return { recoveryCode: resetRecovery(account) };
      case 'account.changePassword':
        Object.assign(account, prepared.next);
        revokeSessions(account.id, key);
        return { saved: true };
      case 'account.close':
        accounts.delete(username);
        revokeSessions(account.id);
        workspace.removeProfile(account.id);
        closedTokens.set(key, clock() + CLOSE_AGE);
        return { closed: true };
    }
  }

  return {
    prepare,
    snapshot() {
      return {
        accounts: [...accounts].map(([username, account]) => [
          username,
          {
            ...account,
            salt: account.salt.toString('hex'),
            key: account.key.toString('hex'),
            recovery: account.recovery.toString('hex'),
          },
        ]),
        sessions: [...sessions],
        attempts: [...attempts],
        closedTokens: [...closedTokens],
        workspace: workspace.snapshot(),
      };
    },
    async dispatch(token, request, prepared) {
      const payload = validateExpansionRequest(request);
      const { action } = request;
      if (isCredentialAction(action)) {
        return applyCredential(token, action, payload, prepared || (await prepare(token, request)));
      }
      if (action === 'auth.logout') {
        sessions.delete(sessionKey(token));
        return { signedOut: true };
      }
      if (PUBLIC_ACTIONS.includes(action)) {
        return workspace.dispatch(null, request);
      }
      const self = sessions.get(sessionKey(token)).id;
      if (action === 'account.me') {
        const [username] = [...accounts].find(([, account]) => account.id === self);
        return { ...workspace.dispatch(self, request), username };
      }
      if (isNicknameUpdate(action, payload) && !workspace.hasReceipt(self, request)) {
        const approval = prepared || (await prepare(token, request));
        conflictUnless(
          approval.self === self && approval.nickname === checkedNickname(payload.nickname),
          '请重新保存昵称。',
        );
      }
      if (isCampusPublication(action) && !workspace.hasReceipt(self, request)) {
        const approval = prepared || (await prepare(token, request));
        conflictUnless(
          approval.self === self &&
            JSON.stringify(approval.publication) ===
              JSON.stringify(workspace.campusPublicationInput(self, payload)),
          '请重新提交发布内容。',
        );
      }
      return workspace.dispatch(self, request);
    },
  };
}

module.exports = { createExpansionCandidate, CredentialFailure, needsPreparation };
