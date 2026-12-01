const { API_VERSION } = require('../shared/constants');
const { AppError } = require('../shared/result');
const { READ_ACTIONS, PASSWORD_CONFIRMATION_ACTIONS } = require('../shared/expansion-contract');
let sequence = 0;

function createExpansionApi(platform, config) {
  let session;
  let pending;
  const capture = () => (session?.expiresAt > Date.now() ? session : undefined);
  function clearSession() {
    session = undefined;
    pending = undefined;
  }

  async function call(action, payload = {}, { credentials = false } = {}) {
    const binding = capture();
    const reading = READ_ACTIONS.includes(action);
    const mutation =
      !credentials &&
      !reading &&
      action !== 'auth.logout' &&
      !PASSWORD_CONFIRMATION_ACTIONS.includes(action);
    const safeFailure = () =>
      new AppError(
        'INTERNAL_ERROR',
        mutation
          ? '操作结果还没确认，请重试。'
          : reading
            ? '暂时读不到数据，请重试。'
            : '网络异常，请稍后重试。',
      );
    const key = mutation ? JSON.stringify([action, payload]) : undefined;
    if (mutation && pending && pending.binding === binding && pending.key !== key) {
      throw new AppError('CONFLICT', '有操作尚未确认，请先重试原操作。');
    }
    const requestId =
      mutation && pending?.binding === binding && pending?.key === key
        ? pending.requestId
        : 'exp_' +
          Date.now().toString(36) +
          '_' +
          (++sequence).toString(36) +
          '_' +
          Math.random().toString(36).slice(2, 10);
    if (mutation) {
      pending = { binding, key, requestId };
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
            payload,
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
    if (!credentials && binding !== capture()) {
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
      if (mutation && pending?.requestId === requestId) {
        pending = undefined;
      }
      if (!credentials && result.error?.code === 'UNAUTHENTICATED' && action !== 'account.close') {
        clearSession();
      }
      throw new AppError(result.error?.code, result.error?.message || '暂时无法完成操作。');
    }
    if (mutation && pending?.requestId === requestId) {
      pending = undefined;
    }
    return result.data;
  }

  return {
    call,
    capture,
    clearSession,
    hasPending: () => Boolean(pending && pending.binding === capture()),
    async retry() {
      if (!pending || pending.binding !== capture()) {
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
        expiresIn > 28800000
      ) {
        throw new AppError('INVALID_RESPONSE', '登录响应格式不兼容。');
      }
      clearSession();
      session = { id: accountId, token, expiresAt: Date.now() + expiresIn };
    },
  };
}
module.exports = { createExpansionApi };
