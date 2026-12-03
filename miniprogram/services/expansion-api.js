const { gardenKey } = require('../modules/garden/storage-key');
const { API_VERSION } = require('../shared/constants');
const { AppError } = require('../shared/result');
const { READ_ACTIONS } = require('../shared/expansion-contract');
const { isObject } = require('../shared/validation');
let sequence = 0;
const SESSION_AGE = 8 * 60 * 60 * 1000;
const RECEIPT_AGE = 24 * 60 * 60 * 1000;
const secretPattern = /^[a-f0-9]{48}$/;
const requestIdPattern = /^exp_[a-z0-9]+_[a-z0-9]+_[a-z0-9]*$/;
const isMutation = (action) =>
  /^(journal|weatherCard|friend|activity|profile|campus)\.|^account\.rotateFriendCode$/.test(
    action,
  ) && !READ_ACTIONS.includes(action);

function expansionStoragePrefix(config) {
  return (
    'moodsky:expansion:v1:' +
    [config.releaseProfile, config.cloudEnvId, config.cloudFunctionName]
      .map((part) => encodeURIComponent(part || ''))
      .join(':')
  );
}

function createExpansionApi(platform, config) {
  const prefix = expansionStoragePrefix(config);
  const sessionKey = prefix + ':session';
  const closingKey = prefix + ':closing';
  const pendingKey = (id) => prefix + ':pending:' + id;
  function read(key) {
    try {
      return platform.getStorageSync?.(key);
    } catch {
      return undefined;
    }
  }
  function store(key, value) {
    try {
      if (value === undefined) {
        platform.removeStorageSync?.(key);
      } else {
        platform.setStorageSync?.(key, value);
      }
    } catch {
      // Keep the current login and retry available in memory.
    }
  }
  function restoreSession() {
    const row = read(sessionKey);
    if (
      secretPattern.test(row?.accountId) &&
      secretPattern.test(row?.token) &&
      Number.isSafeInteger(row.expiresAt) &&
      row.expiresAt > Date.now() &&
      row.expiresAt - Date.now() <= SESSION_AGE
    ) {
      return { id: row.accountId, token: row.token, expiresAt: row.expiresAt };
    }
    if (row) {
      store(sessionKey);
    }
  }
  function restorePending(id) {
    if (!id) {
      return;
    }
    const key = pendingKey(id);
    const row = read(key);
    if (!row) {
      return;
    }
    try {
      const input = typeof row.key === 'string' && row.key.length <= 12500 && JSON.parse(row.key);
      if (
        row.id === id &&
        Number.isSafeInteger(row.at) &&
        row.at <= Date.now() &&
        Date.now() - row.at < RECEIPT_AGE &&
        requestIdPattern.test(row.requestId) &&
        Array.isArray(input) &&
        input.length === 2 &&
        isMutation(input[0]) &&
        input[1] &&
        typeof input[1] === 'object' &&
        !Array.isArray(input[1])
      ) {
        return row;
      }
    } catch {
      // Corrupt local data should not hold the editor open.
    }
    store(key);
  }
  let session = restoreSession();
  let pending = restorePending(session?.id);
  let closing = read(closingKey);
  function setClosing(row) {
    closing = row;
    store(closingKey, row);
  }
  function captureClosing() {
    if (
      closing &&
      (!secretPattern.test(closing.id) ||
        !secretPattern.test(closing.token) ||
        !requestIdPattern.test(closing.requestId) ||
        !Number.isSafeInteger(closing.at) ||
        closing.at > Date.now() ||
        Date.now() - closing.at >= RECEIPT_AGE ||
        (session && (session.id !== closing.id || session.token !== closing.token)))
    ) {
      setClosing(undefined);
    }
    return closing;
  }
  captureClosing();
  function clearSession({ forgetPending = true } = {}) {
    if (forgetPending) {
      if (session) {
        store(pendingKey(session.id));
      }
      setClosing(undefined);
    }
    session = undefined;
    pending = undefined;
    store(sessionKey);
  }
  const capture = () => {
    if (session && session.expiresAt <= Date.now()) {
      clearSession({ forgetPending: false });
    }
    return session;
  };
  function setPending(row) {
    pending = row;
    if (session) {
      store(pendingKey(session.id), row);
    }
  }

  async function call(action, payload = {}, { credentials = false } = {}) {
    const active = capture();
    const closeAction = !credentials && action === 'account.close';
    const closeReceipt = closeAction ? captureClosing() : undefined;
    const receiptOnly = closeAction && Boolean(closeReceipt) && (!active || !payload.password);
    const input = receiptOnly ? { confirm: 'CLOSE' } : payload;
    const binding = receiptOnly ? closeReceipt : active;
    const reading = READ_ACTIONS.includes(action);
    const mutation = !credentials && Boolean(binding) && isMutation(action);
    const safeFailure = () =>
      new AppError(
        'INTERNAL_ERROR',
        action === 'account.close'
          ? '注销结果尚未确认，请重试。'
          : mutation
            ? '刚才的操作还没同步，请重试。'
            : reading
              ? '暂时读不到数据，请重试。'
              : '网络异常，请稍后重试。',
      );
    const key = mutation ? JSON.stringify([action, payload]) : undefined;
    if (pending && Date.now() - pending.at >= RECEIPT_AGE) {
      setPending(undefined);
    }
    if (mutation && pending?.id === binding.id && pending.key !== key) {
      throw new AppError('CONFLICT', '有操作尚未确认，请先重试原操作。');
    }
    const requestId =
      closeReceipt?.requestId ||
      (mutation && pending?.id === binding.id && pending?.key === key
        ? pending.requestId
        : 'exp_' +
          Date.now().toString(36) +
          '_' +
          (++sequence).toString(36) +
          '_' +
          Math.random().toString(36).slice(2, 10));
    if (closeAction && active && !receiptOnly && payload.confirm === 'CLOSE' && payload.password) {
      // Keep only the token and retry metadata. The server can confirm a
      // committed closure without the password, even after login expires.
      setClosing({ id: active.id, token: active.token, requestId, at: Date.now() });
    }
    const closingAttempt = closeAction ? closing : undefined;
    if (mutation) {
      setPending({ id: binding.id, key, requestId, at: pending?.at || Date.now() });
    }
    let timer;
    let result;
    try {
      const reply = await Promise.race([
        platform.cloud.callFunction({
          name: config.cloudFunctionName,
          config: { env: config.cloudEnvId },
          data: {
            apiVersion: API_VERSION,
            action: 'expansion.dispatch',
            expansionAction: action,
            requestId,
            payload: input,
            ...(!credentials && binding ? { expansionToken: binding.token } : {}),
          },
        }),
        new Promise((_, reject) => {
          timer = setTimeout(() => reject(safeFailure()), config.requestTimeoutMs || 15000);
        }),
      ]);
      result = reply?.result;
    } catch (_error) {
      throw safeFailure();
    } finally {
      clearTimeout(timer);
    }
    if (
      !credentials &&
      (closingAttempt ? closingAttempt !== captureClosing() : binding !== capture())
    ) {
      throw new AppError('UNAUTHENTICATED', '账号已切换，请重新读取。');
    }
    if (
      result?.apiVersion !== API_VERSION ||
      result.requestId !== requestId ||
      typeof result.ok !== 'boolean'
    ) {
      throw safeFailure();
    }
    if (!result.ok) {
      if (result.error?.code === 'INTERNAL_ERROR') {
        throw safeFailure();
      }
      if (closingAttempt) {
        if (result.error?.code === 'UNAUTHENTICATED') {
          clearSession({ forgetPending: false });
          throw safeFailure();
        }
        if (receiptOnly) {
          throw new AppError('INTERNAL_ERROR', '注销尚未确认。请重新输入密码后重试。');
        }
        // A rejected retry cannot rule out a commit from the earlier attempt.
        if (!closeReceipt) {
          setClosing(undefined);
        }
      }
      if (mutation && pending?.requestId === requestId) {
        setPending(undefined);
      }
      if (!credentials && result.error?.code === 'UNAUTHENTICATED') {
        clearSession({ forgetPending: false });
      }
      throw new AppError(result.error?.code, result.error?.message || '暂时无法完成操作。');
    }
    if (
      (!isObject(result.data) && !(reading && Array.isArray(result.data))) ||
      (mutation && isObject(result.data) && Object.keys(result.data).length === 0) ||
      (closeAction && result.data.closed !== true)
    ) {
      throw safeFailure();
    }
    if (mutation && pending?.requestId === requestId) {
      setPending(undefined);
    }
    if (closeAction) {
      if (binding) {
        store(pendingKey(binding.id));
        store(gardenKey(config, 'workspace', binding.id));
      }
      clearSession();
    }
    return result.data;
  }

  return {
    call,
    capture,
    clearSession,
    hasPending: () =>
      Boolean(
        captureClosing() ||
        (pending && pending.id === capture()?.id && Date.now() - pending.at < RECEIPT_AGE),
      ),
    async retry() {
      if (captureClosing()) {
        const payload = { confirm: 'CLOSE' };
        await call('account.close', payload);
        return { action: 'account.close', payload };
      }
      if (!pending || pending.id !== capture()?.id || Date.now() - pending.at >= RECEIPT_AGE) {
        return null;
      }
      const [action, payload] = JSON.parse(pending.key);
      await call(action, payload);
      return { action, payload };
    },
    accept({ accountId, token, expiresIn }) {
      if (
        !/^[a-f0-9]{48}$/.test(accountId) ||
        !/^[a-f0-9]{48}$/.test(token) ||
        !Number.isSafeInteger(expiresIn) ||
        expiresIn < 1 ||
        expiresIn > SESSION_AGE
      ) {
        throw new AppError('INVALID_RESPONSE', '登录响应格式不兼容。');
      }
      const old = capture();
      if (old && old.id !== accountId) {
        call('auth.logout').catch(() => {});
        clearSession();
      }
      session = { id: accountId, token, expiresAt: Date.now() + expiresIn };
      captureClosing();
      pending = restorePending(accountId) || (pending?.id === accountId ? pending : undefined);
      store(sessionKey, { accountId, token, expiresAt: session.expiresAt });
    },
  };
}
module.exports = { createExpansionApi, expansionStoragePrefix };
