const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const { createRequire } = require('node:module');
const { createLocalStorage } = require('./helpers/local-storage');
const { createExpansionApi } = require('../miniprogram/services/expansion-api');
const { createExpansionCandidate } = require('../cloudfunctions/moodsky/expansion/candidate');
const { getPreview } = require('../miniprogram/modules/expansion/preview');
const { createSessionState } = require('../miniprogram/services/session-state');
const { createCloudTaskController } = require('../miniprogram/modules/tasks/cloud');
const { businessDate } = require('../miniprogram/shared/date');
const { success, failure } = require('../miniprogram/shared/result');

const config = { cloudEnvId: 'synthetic-v5', cloudFunctionName: 'moodsky-release' };
const account = { accountId: 'a'.repeat(48), token: 'b'.repeat(48), expiresIn: 60000 };
const hour = 60 * 60 * 1000;

function expansionPlatform(reply) {
  return {
    ...createLocalStorage(),
    cloud: {
      async callFunction({ data }) {
        return { result: await reply(data) };
      },
    },
  };
}

function loadWith(relative, overrides, bindings = {}) {
  const filename = require.resolve(relative);
  const localRequire = createRequire(filename);
  const module = { exports: {} };
  vm.runInNewContext(
    fs.readFileSync(filename, 'utf8'),
    {
      module,
      require: (name) => overrides[name] || localRequire(name),
      setTimeout,
      clearTimeout,
      ...bindings,
    },
    { filename },
  );
  return module.exports;
}

test('malformed write acknowledgements keep the original request and the journal editor', async () => {
  const writes = [];
  const malformed = [undefined, null, false, [], {}];
  const platform = expansionPlatform(({ requestId, expansionAction, payload }) => {
    if (expansionAction === 'journal.listDay') {
      return success(requestId, []);
    }
    writes.push({ requestId, payload });
    if (writes.length <= malformed.length) {
      const result = success(requestId, malformed[writes.length - 1]);
      if (writes.length === 1) {
        delete result.data;
      }
      return result;
    }
    return success(requestId, { id: 'entry_v5' });
  });
  const api = createExpansionApi(platform, config);
  api.accept(account);
  const input = { date: businessDate(), weather: 'SUNNY', text: 'synthetic note', tags: [] };
  const toasts = [];
  let methods;
  loadWith(
    '../miniprogram/components/mood-workspace/index',
    { '../../config/environment.local': {} },
    {
      Component: (definition) => {
        methods = definition.methods;
      },
      wx: { showToast: (toast) => toasts.push(toast) },
    },
  );
  const workspace = {
    ...methods,
    data: { actor: account.accountId, scope: 'record', writing: true, entries: [] },
    preview: {
      cloud: true,
      currentActor: () => api.capture()?.id,
      call: (_actor, action, payload) => api.call(action, payload),
      hasPending: api.hasPending,
    },
    setData(patch) {
      Object.assign(this.data, patch);
    },
    entryInput: () => input,
    clearEntry() {
      this.data.writing = false;
    },
    async refresh() {},
  };
  await workspace.saveEntry();
  assert.equal(workspace.data.writing, true);
  assert.equal(workspace.data.retryPending, true);
  assert.equal(
    toasts.some(({ title }) => title === '已保存'),
    false,
  );

  const restarted = createExpansionApi(platform, config);
  for (let attempt = 1; attempt < malformed.length; attempt++) {
    await assert.rejects(restarted.retry(), { code: 'INTERNAL_ERROR' });
    assert.equal(restarted.hasPending(), true);
  }
  assert.deepEqual(await restarted.retry(), { action: 'journal.createEntry', payload: input });
  assert.equal(restarted.hasPending(), false);
  assert.equal(writes.length, malformed.length + 1);
  assert.ok(writes.every(({ requestId }) => requestId === writes[0].requestId));
  assert.deepEqual(await restarted.call('journal.listDay', { date: input.date }), []);
});

test('an ambiguous closure survives restart and login expiry as a password-free receipt check', async (t) => {
  t.mock.timers.enable({ apis: ['Date'], now: Date.UTC(2026, 11, 2, 10) });
  const candidate = createExpansionCandidate({ clock: Date.now });
  const password = 'synthetic v5 test password';
  let closeRequestId;
  let closeChecks = 0;
  const platform = expansionPlatform(async (request) => {
    const { expansionAction: action, expansionToken, payload, requestId } = request;
    if (action === 'account.me') {
      assert.equal(Object.hasOwn(request, 'expansionToken'), false);
    }
    let data;
    try {
      data = await candidate.dispatch(expansionToken, { action, payload, requestId });
    } catch (error) {
      return failure(requestId, error.code, error.message);
    }
    if (action === 'account.close') {
      if (++closeChecks === 1) {
        closeRequestId = requestId;
        assert.deepEqual(data, { closed: true });
        return success(requestId, { closed: 'true' });
      }
      assert.equal(requestId, closeRequestId);
      assert.deepEqual(payload, { confirm: 'CLOSE' });
    }
    return success(requestId, data);
  });
  const api = createExpansionApi(platform, config);
  api.accept(
    await api.call('auth.register', { username: 'synthetic-v5', password }, { credentials: true }),
  );
  await assert.rejects(api.call('account.close', { confirm: 'CLOSE', password }), {
    code: 'INTERNAL_ERROR',
  });
  assert.equal(api.hasPending(), true);
  assert.equal(JSON.stringify([...platform.values]).includes(password), false);

  t.mock.timers.tick(9 * hour);
  const restarted = createExpansionApi(platform, config);
  assert.equal(restarted.capture(), undefined);
  await assert.rejects(restarted.call('account.me'), { code: 'UNAUTHENTICATED' });
  assert.equal(restarted.hasPending(), true);
  assert.deepEqual(await restarted.retry(), {
    action: 'account.close',
    payload: { confirm: 'CLOSE' },
  });
  assert.equal(restarted.hasPending(), false);
  assert.equal(createExpansionApi(platform, config).hasPending(), false);
  assert.equal(closeChecks, 2);
});

test('receipt-only closure attempts cannot start a closure and expire after the receipt window', async (t) => {
  t.mock.timers.enable({ apis: ['Date'], now: Date.UTC(2026, 11, 2, 10) });
  const calls = [];
  const platform = expansionPlatform((request) => {
    calls.push(request);
    if (request.payload.password === 'synthetic wrong password') {
      return failure(request.requestId, 'FORBIDDEN', 'Password rejected');
    }
    if (request.payload.password) {
      throw new Error('request never reached the server');
    }
    return failure(request.requestId, 'INVALID_INPUT', 'Password required');
  });
  const api = createExpansionApi(platform, config);
  api.accept(account);
  await assert.rejects(
    api.call('account.close', { confirm: 'CLOSE', password: 'synthetic password' }),
  );
  await assert.rejects(api.retry(), { code: 'INTERNAL_ERROR' });
  assert.deepEqual(calls[1].payload, { confirm: 'CLOSE' });
  assert.ok(api.capture());
  await assert.rejects(
    api.call('account.close', { confirm: 'CLOSE', password: 'synthetic wrong password' }),
    { code: 'FORBIDDEN' },
  );
  assert.equal(api.hasPending(), true);

  t.mock.timers.tick(24 * hour);
  const expired = createExpansionApi(platform, config);
  assert.equal(expired.capture(), undefined);
  assert.equal(expired.hasPending(), false);
  assert.equal(await expired.retry(), null);
  assert.equal(calls.length, 3);
});

test('failed local tag save and delete leave both preview state and stored tags intact', () => {
  const storage = createLocalStorage();
  let writable = true;
  const platform = {
    ...storage,
    setStorageSync(key, value) {
      if (!writable) {
        throw new Error('synthetic storage failure');
      }
      storage.setStorageSync(key, value);
    },
  };
  const previewConfig = { expansionPreview: true, cloudEnabled: false };
  const preview = getPreview(previewConfig, platform);
  const actor = preview.currentActor();
  const tag = { kind: 'journal', name: 'synthetic' };
  const savedTag = () => preview.call(actor, 'profile.tags').journal;
  const storedTag = () =>
    getPreview(previewConfig, { ...storage }).call(actor, 'profile.tags').journal;
  const action = (name) => preview.call(actor, name, tag);
  const entry = preview.call(actor, 'journal.createEntry', {
    date: preview.today(),
    weather: 'SUNNY',
  });
  writable = false;
  assert.throws(() => action('profile.saveTag'), /synthetic storage failure/);
  assert.deepEqual(savedTag(), []);
  assert.deepEqual(storedTag(), []);

  writable = true;
  assert.deepEqual(action('profile.saveTag'), { saved: true });
  assert.deepEqual(storedTag(), [tag.name]);
  writable = false;
  assert.throws(() => action('profile.deleteTag'), /synthetic storage failure/);
  assert.deepEqual(savedTag(), [tag.name]);
  assert.deepEqual(storedTag(), [tag.name]);
  assert.deepEqual(preview.call(actor, 'journal.listDay', { date: entry.date }), [entry]);

  writable = true;
  assert.deepEqual(action('profile.deleteTag'), { deleted: true });
  assert.deepEqual(storedTag(), []);
});

test('task write denial reaches the controller without clearing login, while auth errors revoke it', async () => {
  const session = createSessionState();
  const scope = 'scope_' + 'a'.repeat(64);
  const binding = session.accept(scope);
  let code = 'FORBIDDEN';
  const cloud = {
    async callFunction({ data }) {
      assert.equal(data.sessionScope, scope);
      const result =
        data.action === 'tasks.mine'
          ? success(data.requestId, {
              items: [{ taskId: 'tpl_v5', title: 'Synthetic walk', durationMin: 3 }],
            })
          : failure(data.requestId, code, 'Synthetic write denial');
      return { result };
    },
  };
  const api = loadWith(
    '../miniprogram/services/api',
    {
      '../config/environment.local': {
        ...config,
        cloudEnabled: true,
        trustedSessionEnabled: true,
        releaseProfile: 'production',
      },
      './session-state': { cloudSessionState: session },
      '../modules/account/cloud-session': {
        ensureCloudSession: async () => Boolean(session.capture()),
      },
    },
    { wx: { cloud } },
  );
  const service = loadWith('../miniprogram/modules/tasks/service', { '../../services/api': api });
  const state = {};
  const controller = createCloudTaskController({
    api: service.createPrivateTaskService(),
    session,
    publish: (patch) => Object.assign(state, patch),
  });
  await controller.load();
  await controller.transition('tpl_v5', 'select');
  assert.equal(state.errorCode, 'FORBIDDEN');
  assert.equal(state.suggestions[0].state, 'available');
  assert.equal(state.retryPending, false);
  assert.equal(session.capture(), binding);
  controller.dispose();

  for (code of ['UNAUTHENTICATED', 'ACCOUNT_DISABLED']) {
    session.accept(scope);
    const request = service.createTransitionRequest({
      taskId: 'tpl_v5',
      transition: 'select',
      expectedDate: businessDate(),
    });
    await assert.rejects(service.submit(request), { code });
    assert.equal(session.capture(), null);
  }
});
