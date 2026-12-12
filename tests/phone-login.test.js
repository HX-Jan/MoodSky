const test = require('node:test');
const assert = require('node:assert/strict');
const { ENV_ID } = require('../cloudfunctions/moodsky/production/config');
const { createProductionCleanup } = require('../cloudfunctions/moodsky/production/cleanup');
const { createApiClient, createRequest } = require('../miniprogram/services/api');
const { createSessionState } = require('../miniprogram/services/session-state');
const {
  savePhoneSession,
  readPhoneSession,
  forgetLogin,
} = require('../miniprogram/modules/account/login-memory');
const { phoneWorld: world } = require('./helpers/phone-world');

function ok(result) {
  assert.equal(result.ok, true, JSON.stringify(result));
  return result.data;
}
function error(result, code) {
  assert.equal(result.ok, false, JSON.stringify(result));
  assert.equal(result.error.code, code);
}
async function bound(f) {
  const primary = ok(await f.call('account.session'));
  ok(
    await f.call(
      'account.phoneLogin',
      { mode: 'bind', code: 'primary' },
      { sessionScope: primary.scope },
    ),
  );
  return primary;
}
const bind = (f, scope, who) =>
  f.call('account.phoneLogin', { mode: 'bind', code: 'primary' }, { sessionScope: scope }, who);
const registerWechat = async (f, scope, who) =>
  ok(await f.call('account.register', { confirm: 'REGISTER', previousScope: scope }, {}, who));
test('phone login defaults closed and requires explicit legacy association', async () => {
  const closed = world(false);
  error(
    await closed.call('account.phoneLogin', { mode: 'login', code: 'primary' }),
    'NOT_IMPLEMENTED',
  );
  assert.equal(closed.exchanges(), 0);
  const f = world();
  await f.call('account.session');
  const link = ok(await f.call('account.phoneLogin', { mode: 'login', code: 'primary' }));
  assert.equal(link.authenticated, false);
  assert.equal(link.nextStep, 'link');
  assert.ok(link.phoneTicket);
  error(await f.call('account.phoneLogin', { mode: 'bind', code: 'primary' }), 'UNAUTHENTICATED');
  assert.equal(f.exchanges(), 1);
});
test('same verified phone converges, another phone isolates preferences and repeated logins', async () => {
  const f = world();
  const primary = await bound(f);
  const same = ok(await f.call('account.phoneLogin', { mode: 'login', code: 'primary' }));
  assert.equal(same.scope, primary.scope);
  const other = ok(await f.call('account.phoneLogin', { mode: 'login', code: 'other' }));
  assert.notEqual(other.scope, primary.scope);
  const auth = { phoneSession: other.phoneSession, sessionScope: other.scope };
  ok(await f.call('account.preferences', { operation: 'set', cardTextPreview: true }, auth));
  assert.equal(
    ok(await f.call('account.preferences', { operation: 'get' }, { sessionScope: primary.scope }))
      .cardTextPreview,
    false,
  );
  assert.equal(
    ok(await f.call('account.preferences', { operation: 'get' }, auth)).cardTextPreview,
    true,
  );
  assert.equal(
    ok(await f.call('account.session', {}, { phoneSession: other.phoneSession })).scope,
    other.scope,
  );
  assert.equal(ok(await f.call('account.session')).scope, primary.scope);
  const repeat = await Promise.all([
    f.call('account.phoneLogin', { mode: 'login', code: 'other' }),
    f.call('account.phoneLogin', { mode: 'login', code: 'other' }),
  ]);
  repeat.forEach((r) => assert.equal(ok(r).scope, other.scope));
});
test('phone credential cannot forge ownership, cross WeChat, outlive expiry or bypass scope', async () => {
  const f = world();
  await bound(f);
  const other = ok(await f.call('account.phoneLogin', { mode: 'login', code: 'other' }));
  error(
    await f.call('account.session', {}, { phoneSession: other.phoneSession + 'x' }),
    'UNAUTHENTICATED',
  );
  error(
    await f.call('account.session', {}, { phoneSession: other.phoneSession }, 'another_wechat'),
    'UNAUTHENTICATED',
  );
  error(
    await f.call(
      'account.preferences',
      { operation: 'get' },
      { phoneSession: other.phoneSession, sessionScope: 'scope_' + 'a'.repeat(64) },
    ),
    'UNAUTHENTICATED',
  );
  error(
    await f.call('account.phoneLogin', { mode: 'login', code: 'other', ownerId: 'forged' }),
    'INVALID_REQUEST',
  );
  f.expire();
  error(
    await f.call('account.session', {}, { phoneSession: other.phoneSession }),
    'UNAUTHENTICATED',
  );
});

test('verified existing phone can recover on another WeChat or after the primary account closes', async () => {
  const f = world();
  const primary = await bound(f);
  const other = ok(await f.call('account.phoneLogin', { mode: 'login', code: 'other' }));
  ok(await f.call('account.close', { confirm: 'CLOSE' }, { sessionScope: primary.scope }));
  assert.equal(
    ok(await f.call('account.phoneLogin', { mode: 'login', code: 'other' })).scope,
    other.scope,
  );
  const recovered = ok(
    await f.call(
      'account.phoneLogin',
      { mode: 'login', code: 'other' },
      {},
      'synthetic_new_wechat',
    ),
  );
  assert.equal(recovered.scope, other.scope);
  assert.notEqual(recovered.phoneSession, other.phoneSession);
});
test('failed verification and conflicting binding preserve existing accounts', async () => {
  const f = world();
  const primary = await bound(f);
  error(await f.call('account.phoneLogin', { mode: 'login', code: 'invalid' }), 'UNAUTHENTICATED');
  error(
    await f.call(
      'account.phoneLogin',
      { mode: 'bind', code: 'other' },
      { sessionScope: primary.scope },
    ),
    'CONFLICT',
  );
  assert.equal(
    ok(await f.call('account.phoneLogin', { mode: 'login', code: 'primary' })).scope,
    primary.scope,
  );
});
test('phone account closure blocks old credentials and repeated phone login', async () => {
  const f = world();
  await bound(f);
  const other = ok(await f.call('account.phoneLogin', { mode: 'login', code: 'other' }));
  const auth = { phoneSession: other.phoneSession, sessionScope: other.scope };
  ok(await f.call('account.close', { confirm: 'CLOSE' }, auth));
  ok(await f.call('account.close', { confirm: 'CLOSE' }, auth));
  error(
    await f.call('account.session', {}, { phoneSession: other.phoneSession }),
    'ACCOUNT_DISABLED',
  );
  const registration = ok(await f.call('account.phoneLogin', { mode: 'login', code: 'other' }));
  assert.equal(registration.authenticated, false);
  assert.equal(registration.nextStep, 'register');
  assert.ok(registration.phoneTicket);
});

test('a verified phone can be rebound after its WeChat account is cleaned and re-registered', async () => {
  const f = world();
  const old = await bound(f);
  const oldPhone = ok(await f.call('account.phoneLogin', { mode: 'login', code: 'primary' }));
  const closed = ok(
    await f.call('account.close', { confirm: 'CLOSE' }, { sessionScope: old.scope }),
  );
  const worker = createProductionCleanup({ db: f.db });
  assert.equal((await worker.step(closed.cleanup.jobId)).state, 'completed');
  const next = await registerWechat(f, old.scope);
  const another = 'synthetic_other_wechat';
  const firstForeign = ok(await f.call('account.session', {}, {}, another));
  ok(
    await f.call(
      'account.close',
      { confirm: 'CLOSE' },
      { sessionScope: firstForeign.scope },
      another,
    ),
  );
  const foreign = await registerWechat(f, firstForeign.scope, another);
  const beforeForeign = f.inspect();
  error(await bind(f, foreign.scope, another), 'CONFLICT');
  assert.deepEqual(f.inspect(), beforeForeign);
  error(await bind(f, old.scope), 'UNAUTHENTICATED');
  const replies = await Promise.all([bind(f, next.scope), bind(f, next.scope)]);
  for (const reply of replies) {
    const rebound = ok(reply);
    assert.equal(rebound.scope, next.scope);
    assert.notEqual(rebound.scope, old.scope);
  }
  assert.equal(
    ok(await f.call('account.phoneLogin', { mode: 'login', code: 'primary' })).scope,
    next.scope,
  );
  error(
    await f.call('account.session', {}, { phoneSession: oldPhone.phoneSession }),
    'ACCOUNT_DISABLED',
  );
  const rows = Object.values(f.inspect());
  assert.equal(rows.filter((row) => row.status === 'mapping').length, 1);
  assert.equal(rows.filter((row) => row.status === 'active').length, 2);
});

for (const first of ['phone', 'wechat']) {
  test(
    'phone and WeChat confirmations converge after closure with ' + first + ' first',
    async () => {
      const f = world();
      const old = await bound(f);
      ok(await f.call('account.close', { confirm: 'CLOSE' }, { sessionScope: old.scope }));
      const login = (who) =>
        f.call('account.phoneLogin', { mode: 'login', code: 'primary' }, {}, who);
      const decision = ok(await login());
      assert.equal(decision.nextStep, 'register');
      assert.equal(ok(await login('synthetic_foreign_wechat')).nextStep, 'register');
      const confirmPhone = async () =>
        ok(
          await f.call('account.phoneLogin', {
            mode: 'register',
            confirm: 'REGISTER',
            ticket: decision.phoneTicket,
          }),
        );
      const confirmWechat = () => registerWechat(f, old.scope);
      const confirmations =
        first === 'phone' ? [confirmPhone, confirmWechat] : [confirmWechat, confirmPhone];
      const [next, converged] = await Promise.all(confirmations.map((confirm) => confirm()));
      assert.equal(next.scope, converged.scope);
      assert.notEqual(next.scope, old.scope);
      assert.equal((await confirmPhone()).scope, next.scope);
      assert.equal(ok(await login()).scope, next.scope);
      assert.equal(ok(await f.call('account.session')).scope, next.scope);
      error(
        await f.call(
          'account.phoneLogin',
          { mode: 'bind', code: 'other' },
          { sessionScope: next.scope },
        ),
        'CONFLICT',
      );
      const rows = Object.values(f.inspect());
      const active = rows.filter((row) => row.status === 'active');
      const mappings = rows.filter((row) => row.status === 'mapping');
      assert.equal(active.length, 1);
      assert.equal(mappings.length, 1);
      assert.equal(mappings[0].ownerId, active[0]._id);
      assert.equal(active[0].phoneKey, mappings[0].openid.slice('phone_'.length));
    },
  );
}

test('a late link confirmation preserves the matching phone registration receipt', async () => {
  const f = world();
  const old = await bound(f);
  ok(await f.call('account.close', { confirm: 'CLOSE' }, { sessionScope: old.scope }));
  const login = async () =>
    ok(await f.call('account.phoneLogin', { mode: 'login', code: 'primary' }));
  const ticket = await login();
  assert.equal(ticket.nextStep, 'register');
  const next = await registerWechat(f, old.scope);
  const link = await login();
  assert.equal(link.nextStep, 'link');
  const confirm = async ({ nextStep, phoneTicket }) =>
    ok(
      await f.call('account.phoneLogin', {
        mode: nextStep,
        confirm: nextStep.toUpperCase(),
        ticket: phoneTicket,
      }),
    );
  assert.equal((await confirm(ticket)).scope, next.scope);
  const saved = f.inspect();
  assert.equal((await confirm(link)).scope, next.scope);
  assert.deepEqual(f.inspect(), saved);
  assert.equal((await confirm(ticket)).scope, next.scope);
});

test('bind checks its original WeChat scope again after phone verification completes', async () => {
  let pause = false;
  const started = Promise.withResolvers();
  const finish = Promise.withResolvers();
  const f = world(true, {
    beforeExchange: () => {
      if (pause) {
        started.resolve();
        return finish.promise;
      }
    },
  });
  const old = await bound(f);
  pause = true;
  const pending = bind(f, old.scope);
  await started.promise;
  ok(await f.call('account.close', { confirm: 'CLOSE' }, { sessionScope: old.scope }));
  const next = await registerWechat(f, old.scope);
  const before = f.inspect();
  pause = false;
  finish.resolve();
  error(await pending, 'UNAUTHENTICATED');
  assert.deepEqual(f.inspect(), before);
  assert.equal(ok(await bind(f, next.scope)).scope, next.scope);
});

test('client restores selected phone, explicitly returns to WeChat, and clears it on logout', async () => {
  const memory = new Map();
  const sent = [];
  const platform = {
    getStorageSync: (k) => memory.get(k),
    setStorageSync: (k, v) => memory.set(k, v),
    removeStorageSync: (k) => memory.delete(k),
    cloud: {
      callFunction: async ({ data }) => {
        sent.push(data);
        return { result: { apiVersion: '1', requestId: data.requestId, ok: true, data: {} } };
      },
    },
  };
  savePhoneSession(platform, 'synthetic_signed_credential');
  const state = createSessionState();
  const config = {
    cloudEnabled: true,
    cloudEnvId: ENV_ID,
    cloudFunctionName: 'moodsky-release',
    releaseProfile: 'production',
  };
  await createApiClient(platform, config, { sessionState: state }).call(
    createRequest('account.session'),
  );
  assert.equal(sent.at(-1).phoneSession, 'synthetic_signed_credential');
  await createApiClient(platform, config, { sessionState: state, ignorePhoneSession: true }).call(
    createRequest('account.session'),
  );
  assert.equal(sent.at(-1).phoneSession, undefined);
  forgetLogin(platform);
  assert.equal(readPhoneSession(platform), undefined);
});

test('a rejected stored phone session is cleared before a new account session is opened', async () => {
  const f = world();
  const phone = ok(await f.call('account.phoneLogin', { mode: 'login', code: 'primary' }));
  f.expire();
  const memory = new Map();
  const sent = [];
  const platform = {
    getStorageSync: (k) => memory.get(k),
    setStorageSync: (k, v) => memory.set(k, v),
    removeStorageSync: (k) => memory.delete(k),
    cloud: {
      async callFunction({ data }) {
        sent.push(data.phoneSession);
        const result = await f.call(data.action, data.payload, { phoneSession: data.phoneSession });
        return { result: { ...result, requestId: data.requestId } };
      },
    },
  };
  savePhoneSession(platform, phone.phoneSession);
  const client = createApiClient(
    platform,
    { cloudEnabled: true, cloudEnvId: ENV_ID, releaseProfile: 'production' },
    { sessionState: createSessionState() },
  );
  await assert.rejects(client.call(createRequest('account.session')), { code: 'UNAUTHENTICATED' });
  assert.equal(readPhoneSession(platform), undefined);
  const next = ok(await client.call(createRequest('account.session')));
  assert.equal(next.authenticated, true);
  assert.notEqual(next.scope, phone.scope);
  assert.deepEqual(sent, [phone.phoneSession, undefined]);
});

for (const renewed of [true, false]) {
  test(
    'a late rejection after the session changes ' +
      (renewed ? 'preserves a newly saved credential' : 'clears the rejected stored credential'),
    async () => {
      const memory = new Map();
      const pending = Promise.withResolvers();
      const platform = {
        getStorageSync: (k) => memory.get(k),
        setStorageSync: (k, v) => memory.set(k, v),
        removeStorageSync: (k) => memory.delete(k),
        cloud: { callFunction: () => pending.promise },
      };
      const request = createRequest('account.session');
      const sessionState = createSessionState();
      savePhoneSession(platform, 'synthetic_original');
      const result = createApiClient(
        platform,
        { cloudEnabled: true, cloudEnvId: ENV_ID, releaseProfile: 'production' },
        { sessionState },
      ).call(request);
      const token = renewed ? 'synthetic_renewed' : undefined;
      const next = sessionState.accept('scope_' + 'a'.repeat(64), token);
      if (renewed) {
        savePhoneSession(platform, token);
      }
      pending.resolve({
        result: {
          apiVersion: '1',
          requestId: request.requestId,
          ok: false,
          error: { code: 'UNAUTHENTICATED', message: 'Synthetic expired session' },
        },
      });
      await assert.rejects(result, {
        code: 'UNAUTHENTICATED',
        message: '登录范围已变化，请重新读取。',
      });
      assert.equal(readPhoneSession(platform), token);
      assert.equal(sessionState.capture(), next);
    },
  );
}

function loginPageFixture() {
  const fs = require('node:fs');
  const path = require('node:path');
  const vm = require('node:vm');
  const { createRequire } = require('node:module');
  const { createCloudSession } = require('../miniprogram/modules/account/cloud-session');
  const file = path.resolve(__dirname, '../miniprogram/pages/login/index.js');
  const localRequire = createRequire(file);
  const state = createSessionState();
  const sent = [],
    navigations = [];
  let definition;
  let complete, reject;
  const response = new Promise((resolve, fail) => {
    complete = resolve;
    reject = fail;
  });
  const modals = [];
  const platform = {
    setStorageSync() {},
    switchTab: ({ url }) => navigations.push(url),
    showModal: (options) => {
      modals.push(options);
    },
  };
  vm.runInNewContext(fs.readFileSync(file, 'utf8'), {
    Page: (page) => {
      definition = page;
    },
    wx: platform,
    require: (id) => {
      if (id === '../../config/environment.local') {
        return { releaseProfile: 'production', phoneLoginEnabled: true };
      }
      if (id === '../../services/session-state') {
        return { cloudSessionState: state };
      }
      if (id === '../../services/api') {
        return {
          createRequest,
          createApiClient: (_platform, _environment, options) => ({
            call: async (request) => {
              assert.equal(options.ignorePhoneSession, true);
              sent.push(request);
              if (request.action === 'account.phoneLogin' && request.payload.mode === 'login') {
                return response;
              }
              return {
                ok: true,
                data: {
                  authenticated: true,
                  scope: 'scope_' + 'd'.repeat(64),
                  capabilities: ['journal', 'review', 'tasks'],
                  ...(request.action === 'account.phoneLogin'
                    ? { phoneSession: 'synthetic_confirmed_phone', phoneLabel: '138****0001' }
                    : {}),
                },
              };
            },
          }),
          call: (request) => {
            sent.push(request);
            return response;
          },
        };
      }
      if (id === '../../modules/account/cloud-session') {
        return { createCloudSession: (options) => createCloudSession({ state, ...options }) };
      }
      return localRequire(id);
    },
  });
  const page = {
    ...definition,
    data: globalThis.structuredClone(definition.data),
    setData(patch) {
      Object.assign(this.data, patch);
    },
  };
  page.data.agreed = true;
  return {
    page,
    sent,
    navigations,
    state,
    modals,
    challenge: (nextStep = 'link') =>
      complete({
        ok: true,
        data: {
          authenticated: false,
          nextStep,
          phoneTicket: 'synthetic_decision_ticket',
          phoneLabel: '138****0001',
        },
      }),
    fail: () =>
      reject(
        Object.assign(new Error('请先微信登录，在「账号与数据」中绑定本微信使用的手机号。'), {
          code: 'CONFLICT',
        }),
      ),
    complete: () =>
      complete({
        ok: true,
        data: {
          authenticated: true,
          scope: 'scope_' + 'c'.repeat(64),
          capabilities: ['journal', 'review', 'tasks'],
          phoneSession: 'synthetic_credential',
        },
      }),
  };
}
test('actual phone login page handles cancel, agreement, duplicate taps and the selected account', async () => {
  const f = loginPageFixture();
  await f.page.onPhoneLogin({ detail: {} });
  assert.equal(f.sent.length, 0);
  f.page.data.agreed = false;
  await f.page.onPhoneLogin({ detail: { code: 'synthetic_code' } });
  assert.equal(f.sent.length, 0);
  f.page.data.agreed = true;
  const pending = f.page.onPhoneLogin({ detail: { code: 'synthetic_code' } });
  await f.page.onPhoneLogin({ detail: { code: 'synthetic_code' } });
  assert.equal(f.sent.length, 1);
  assert.equal(f.sent[0].action, 'account.phoneLogin');
  assert.equal(f.sent[0].payload.mode, 'login');
  f.complete();
  await pending;
  assert.equal(f.state.capture().phoneSession, 'synthetic_credential');
  assert.equal(f.navigations.length, 1);
});
test('hiding actual phone login page rejects a late authentication result', async () => {
  const f = loginPageFixture();
  const pending = f.page.onPhoneLogin({ detail: { code: 'synthetic_code' } });
  f.page.onHide();
  f.complete();
  await pending;
  assert.equal(f.state.capture(), null);
  assert.equal(f.navigations.length, 0);
});

test('native phone failures distinguish cancellation from permission, privacy and missing code', async () => {
  const cases = [
    [{ errMsg: 'getPhoneNumber:fail user deny' }, /你取消了手机号授权/],
    [{ errMsg: 'getPhoneNumber:fail user cancel' }, /你取消了手机号授权/],
    [
      { errMsg: 'getPhoneNumber:fail operateWXData:fail jsapi has no permission', errno: 102 },
      /主体认证.*微信错误码：102/,
    ],
    [{ errMsg: 'getPhoneNumber:fail privacy permission denied' }, /隐私授权未完成/],
    [{ errMsg: 'getPhoneNumber:fail quota limit exceeded' }, /额度暂不可用/],
    [{ errMsg: 'getPhoneNumber:fail network timeout' }, /检查网络/],
    [{ errMsg: 'getPhoneNumber:fail not supported' }, /更新微信/],
    [
      {
        errMsg: 'getPhoneNumber:ok',
        encryptedData: 'synthetic_private_data',
        iv: 'synthetic_private_iv',
      },
      /更新微信/,
    ],
    [{}, /未返回手机号授权码/],
    [null, /未返回手机号授权码/],
    [
      { errMsg: 'getPhoneNumber:fail synthetic_private_message', errno: 'synthetic_private_errno' },
      /未返回手机号授权码/,
    ],
  ];
  for (const [detail, expected] of cases) {
    const f = loginPageFixture();
    await f.page.onPhoneLogin({ detail });
    assert.match(f.page.data.wechatLoginNotice, expected);
    if (!/user deny|user cancel/.test(detail?.errMsg || '')) {
      assert.doesNotMatch(f.page.data.wechatLoginNotice, /你取消了/);
    }
    assert.doesNotMatch(f.page.data.wechatLoginNotice, /synthetic_private/);
    assert.equal(f.page.data.wechatLoginBusy, false);
    assert.equal(f.sent.length, 0);
    assert.equal(f.state.capture(), null);
    assert.equal(f.navigations.length, 0);
  }
});

test('primary phone tap waits for native authorization and a separate WeChat fallback remains usable', async () => {
  const f = loginPageFixture();
  f.page.onPhoneLoginTap();
  assert.equal(f.sent.length, 0);
  assert.equal(f.state.capture(), null);
  f.page.data.agreed = false;
  f.page.onPhoneLoginTap();
  assert.match(f.page.data.wechatLoginNotice, /阅读并同意/);
  f.page.data.agreed = true;
  await f.page.onWechatLogin();
  assert.equal(f.sent[0].action, 'account.session');
  assert.equal(f.state.capture().phoneSession, undefined);
  assert.equal(f.navigations.length, 1);
});

for (const nextStep of ['link', 'register']) {
  test(`actual login page confirms ${nextStep} with one native code and a signed ticket`, async () => {
    const f = loginPageFixture();
    const pending = f.page.onPhoneLogin({ detail: { code: 'one_native_code' } });
    f.challenge(nextStep);
    for (let i = 0; i < 10 && !f.modals.length; i++) {
      await Promise.resolve();
    }
    assert.equal(f.modals.length, 1);
    assert.match(f.modals[0].content, /138\*{4}0001/);
    assert.equal(f.state.capture(), null);
    f.modals[0].success({ confirm: true });
    await pending;
    assert.equal(f.sent.length, 2);
    assert.deepEqual(JSON.parse(JSON.stringify(f.sent[1].payload)), {
      mode: nextStep,
      ticket: 'synthetic_decision_ticket',
      confirm: nextStep === 'link' ? 'LINK' : 'REGISTER',
    });
    assert.equal(f.sent.filter((r) => r.payload.code).length, 1);
    assert.equal(f.state.capture().phoneLabel, '138****0001');
    assert.equal(f.navigations.length, 1);
  });

  test(`cancelling ${nextStep} on the actual login page leaves the account unchanged`, async () => {
    const f = loginPageFixture();
    const pending = f.page.onPhoneLogin({ detail: { code: 'one_native_code' } });
    f.challenge(nextStep);
    for (let i = 0; i < 10 && !f.modals.length; i++) {
      await Promise.resolve();
    }
    assert.equal(f.modals.length, 1);
    f.modals[0].success({ confirm: false });
    await pending;
    assert.equal(f.sent.length, 1);
    assert.equal(f.state.capture(), null);
    assert.equal(f.navigations.length, 0);
    assert.equal(f.page.data.wechatLoginBusy, false);
    assert.match(f.page.data.wechatLoginNotice, /取消登录.*未更改账号/);
  });
}

test('leaving while the association confirmation is open prevents a late account mutation', async () => {
  const f = loginPageFixture();
  const pending = f.page.onPhoneLogin({ detail: { code: 'one_native_code' } });
  f.challenge();
  for (let i = 0; i < 10 && !f.modals.length; i++) {
    await Promise.resolve();
  }
  f.page.onHide();
  f.modals[0].success({ confirm: true });
  await pending;
  assert.equal(f.sent.length, 1);
  assert.equal(f.state.capture(), null);
  assert.equal(f.navigations.length, 0);
});

test('phone identity indexes stay separate from login accounts and survive owner closure', async () => {
  const f = world();
  await bound(f);
  const other = ok(await f.call('account.phoneLogin', { mode: 'login', code: 'other' }));
  const indexes = Object.values(f.inspect()).filter(
    (x) => x.identityKind === 'verified-phone-index-v1',
  );
  assert.equal(indexes.length, 2);
  indexes.forEach((row) => {
    assert.match(row._id, /^phone_[a-f0-9]{64}$/);
    assert.equal(row.openid, row._id);
    assert.equal(row.status, 'mapping');
    assert.match(row.ownerId, /^acct_[a-f0-9]{64}$/);
  });
  assert.equal(
    f.calls.some((x) => x.collection === 'phone_identities'),
    false,
  );
  ok(
    await f.call(
      'account.close',
      { confirm: 'CLOSE' },
      { phoneSession: other.phoneSession, sessionScope: other.scope },
    ),
  );
  assert.deepEqual(
    Object.values(f.inspect()).filter((x) => x.identityKind === 'verified-phone-index-v1'),
    indexes,
  );
  const registration = ok(await f.call('account.phoneLogin', { mode: 'login', code: 'other' }));
  assert.equal(registration.authenticated, false);
  assert.equal(registration.nextStep, 'register');
  assert.ok(registration.phoneTicket);
});
