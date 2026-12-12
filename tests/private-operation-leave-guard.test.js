const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { createRequire } = require('node:module');
const { setImmediate } = require('node:timers');
const { createSessionState } = require('../miniprogram/services/session-state');
const { createRequest } = require('../miniprogram/services/api');
const { createCloudTaskController } = require('../miniprogram/modules/tasks/cloud');
const { AppError } = require('../miniprogram/shared/result');
const { createLocalStorage } = require('./helpers/local-storage');
const { syncLeaveGuard } = require('../miniprogram/modules/system/leave-guard');
const tick = () => new Promise((resolve) => setImmediate(resolve));

test('the same clean state retries native guard cleanup after a failure or a thrown error', () => {
  for (const failFirst of [
    ({ fail }) => fail(),
    () => {
      throw new Error('Synthetic native bridge error');
    },
  ]) {
    const page = {};
    let cleanups = 0;
    const platform = {
      enableAlertBeforeUnload: ({ success }) => success(),
      disableAlertBeforeUnload(callbacks) {
        cleanups += 1;
        if (cleanups === 1) {
          failFirst(callbacks);
        } else {
          callbacks.success();
        }
      },
    };
    syncLeaveGuard(page, platform, '未保存');
    syncLeaveGuard(page, platform, '');
    syncLeaveGuard(page, platform, '');
    assert.equal(cleanups, 2);
    assert.equal(page._leaveGuardCleanupNeeded, false);
    syncLeaveGuard(page, platform, '');
    assert.equal(cleanups, 2);
  }
});

test('an obsolete cleanup failure does not rearm a newer guard', () => {
  const page = {};
  let obsoleteCleanup;
  let enables = 0;
  const platform = {
    enableAlertBeforeUnload({ success }) {
      enables += 1;
      success();
    },
    disableAlertBeforeUnload: ({ fail }) => {
      obsoleteCleanup = fail;
    },
  };
  syncLeaveGuard(page, platform, '未保存');
  syncLeaveGuard(page, platform, '');
  syncLeaveGuard(page, platform, '新草稿');
  obsoleteCleanup();
  syncLeaveGuard(page, platform, '新草稿');
  assert.equal(enables, 2);
  assert.equal(page._leaveGuardReady, true);
});

async function fixture(t, name, older = false) {
  const session = createSessionState();
  const scope = 'scope_' + 'a'.repeat(64);
  session.accept(scope);
  const enabled = [],
    disabled = [],
    sent = [];
  let fail = true,
    taskState = 'available';
  const modals = [];
  const platform = {
    ...createLocalStorage(),
    showModal: (options) => modals.push(options),
    ...(older
      ? {}
      : {
          enableAlertBeforeUnload: (input) => enabled.push(input),
          disableAlertBeforeUnload: (input) => disabled.push(input),
        }),
  };
  async function submit(input) {
    sent.push(input);
    if (fail) {
      throw new AppError('NETWORK_ERROR', '合成未知结果');
    }
    taskState = 'selected';
    return name === 'tasks'
      ? {
          ok: true,
          data: { taskId: 'synthetic_task', state: taskState, date: input.payload.expectedDate },
        }
      : { ok: true, data: { cardTextPreview: true, decorationsEnabled: true } };
  }
  const taskApi = {
    suggestions: async () => ({
      ok: true,
      data: {
        items: [
          {
            taskId: 'synthetic_task',
            title: '合成任务',
            durationMin: 2,
            state: taskState,
          },
        ],
      },
    }),
    quickChoice: async () => ({ ok: true, data: { entries: [] } }),
    createTransitionRequest: (payload) => createRequest('tasks.transition', payload),
    submit,
  };
  const file = path.resolve(__dirname, '../miniprogram/pages', name, 'index.js');
  const local = createRequire(file);
  let definition;
  vm.runInNewContext(fs.readFileSync(file, 'utf8'), {
    Page(value) {
      definition = value;
    },
    wx: platform,
    require(id) {
      if (id.endsWith('/config/environment.local')) {
        return {
          releaseProfile: 'production',
          cloudEnabled: true,
          cloudEnvId: 'synthetic',
          trustedSessionEnabled: true,
        };
      }
      if (id.endsWith('/system/capabilities')) {
        return {
          ...require('../miniprogram/modules/system/capabilities'),
          clientCapabilities: () => ({
            accountData: { state: 'available' },
            tasks: { state: 'available' },
          }),
        };
      }
      if (id.endsWith('/services/session-state')) {
        return { cloudSessionState: session };
      }
      if (id.endsWith('/account/cloud-session')) {
        return {
          ensureCloudSession: async () => true,
          createCloudSession: () => ({
            ...session,
            refresh: async () => true,
            getErrorCode: () => '',
            dispose() {},
          }),
        };
      }
      if (id.endsWith('/services/api')) {
        return {
          createRequest,
          createApiClient: () => ({
            call: async () => ({
              ok: true,
              data: {
                accountStatus: 'disabled',
                cleanup: { jobId: 'synthetic_job', state: 'pending' },
                receipt: 'synthetic_receipt',
              },
            }),
          }),
          call: (input) =>
            input.payload.operation === 'get'
              ? Promise.resolve({
                  ok: true,
                  data: { cardTextPreview: false, decorationsEnabled: true },
                })
              : submit(input),
        };
      }
      if (id.endsWith('/tasks/service')) {
        return { createPrivateTaskService: () => taskApi };
      }
      if (id.endsWith('/tasks/cloud')) {
        return {
          createCloudTaskController: (options) =>
            createCloudTaskController({
              ...options,
              now: () => new Date('2026-11-04T04:00:00.000Z'),
            }),
        };
      }
      return local(id);
    },
  });
  const page = {
    ...definition,
    data: JSON.parse(JSON.stringify(definition.data)),
    setData(patch) {
      Object.assign(this.data, patch);
    },
  };
  t.after(() => page.onUnload());
  page.onLoad();
  page.onShow();
  await tick();
  const write = async () => {
    if (name === 'tasks') {
      await page.onTaskAction({
        currentTarget: { dataset: { taskId: 'synthetic_task', action: 'select' } },
      });
    } else {
      page.onPreference({
        currentTarget: { dataset: { key: 'cardTextPreview' } },
        detail: { value: true },
      });
    }
    await tick();
  };
  return {
    page,
    platform,
    session,
    scope,
    modals,
    enabled,
    disabled,
    sent,
    write,
    recover: () => {
      fail = false;
    },
  };
}

for (const name of ['account', 'tasks']) {
  test(`${name}: only writes register a native leave warning, and original retry clears it`, async (t) => {
    const f = await fixture(t, name);
    assert.equal(f.enabled.length, 0); // Initial read does not need a discard warning.
    await f.write();
    assert.equal(f.sent.length, 1);
    assert.equal(f.enabled.length, 1);
    assert.match(f.enabled[0].message, /操作.*离开/);
    assert.doesNotMatch(f.enabled[0].message, /scope_|synthetic_task|cardTextPreview/);
    f.enabled[0].success();
    assert.equal(f.page._leaveGuardReady, true);
    f.recover();
    await f.page.onRetry();
    await tick();
    assert.equal(f.sent.length, 2);
    assert.equal(f.sent[1], f.sent[0]);
    assert.equal(f.disabled.length, 1);
    f.disabled[0].success();
    assert.equal(f.page._leaveGuardReady, false);
  });

  test(`${name}: hide suppresses native calls, show resyncs, unload cancels late warning callbacks`, async (t) => {
    const f = await fixture(t, name);
    await f.write();
    assert.equal(f.enabled.length, 1);
    f.page.onHide();
    assert.equal(f.enabled.length, 1);
    assert.equal(f.disabled.length, 0);
    f.page.onShow();
    await tick();
    assert.equal(f.enabled.length, 2);
    f.enabled[0].success();
    assert.equal(f.page._leaveGuardReady, false);
    f.enabled[1].success();
    f.page.onUnload();
    assert.equal(f.disabled.length, 1);
    f.disabled[0].success();
    f.enabled[1].success();
    assert.equal(f.page._leaveGuardReady, false);
    assert.equal(f.sent.length, 1);
  });
}

test('missing native leave APIs retain the existing account retry notice and a working original retry', async (t) => {
  const f = await fixture(t, 'account', true);
  await f.write();
  assert.equal(f.page.data.pendingKind, 'preferences');
  assert.ok(f.page.data.notice);
  assert.equal(f.page._leaveGuardReady, false);
  f.recover();
  await f.page.onRetry();
  await tick();
  assert.equal(f.sent[1], f.sent[0]);
  assert.equal(f.page.data.pendingKind, '');
});

test('account closure serializes confirmation and binding, then removes remembered login and both garden saves', async (t) => {
  const { gardenKey } = require('../miniprogram/modules/garden/storage-key');
  const {
    rememberLogin,
    hasRememberedLogin,
    savePhoneSession,
    readPhoneSession,
  } = require('../miniprogram/modules/account/login-memory');
  const { page, platform, scope, modals, sent } = await fixture(t, 'account');
  const config = { cloudEnvId: 'synthetic' };
  const oldSaves = ['classic', 'workspace'].map((mode) => gardenKey(config, mode, scope));
  const otherSave = gardenKey(config, 'classic', 'another-synthetic-account');
  for (const key of [...oldSaves, otherSave]) {
    platform.setStorageSync(key, { sample: true });
  }
  rememberLogin(platform);
  savePhoneSession(platform, 'synthetic-phone-session');
  page.setData({ phoneBindingBusy: true });
  assert.equal(page.getWorkStatus().pending, true);
  page.onClose();
  page.onExport({});
  assert.equal(modals.length, 0);
  assert.equal(sent.length, 0);
  page.setData({ phoneBindingBusy: false, phoneLoginEnabled: true });
  page.onClose();
  page.onClose();
  await page.onBindPhone({ detail: { code: 'synthetic-code' } });
  assert.equal(modals.length, 1);
  assert.equal(sent.length, 0);
  modals[0].fail();
  page.onClose();
  modals[0].complete();
  page.onClose();
  assert.equal(modals.length, 2);
  modals[1].success({ confirm: true });
  await tick();
  assert.equal(page.data.authenticated, false);
  assert.equal(hasRememberedLogin(platform), false);
  assert.equal(readPhoneSession(platform), '');
  for (const key of oldSaves) {
    assert.equal(platform.getStorageSync(key), '');
  }
  assert.deepEqual(platform.getStorageSync(otherSave), { sample: true });
});

test('cleanup can be joined by navigation and has a bounded wait when the bridge omits callbacks', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const page = {};
  let pendingDisable;
  const platform = {
    enableAlertBeforeUnload: ({ success }) => success(),
    disableAlertBeforeUnload: (options) => {
      pendingDisable = options;
    },
  };
  syncLeaveGuard(page, platform, '合成未保存提示');
  const first = syncLeaveGuard(page, platform, '');
  assert.equal(syncLeaveGuard(page, platform, ''), first);
  let finished = false;
  first.then(() => {
    finished = true;
  });
  await tick();
  assert.equal(finished, false);
  pendingDisable.complete();
  await first;
  assert.equal(finished, true);
  syncLeaveGuard(page, platform, '再次编辑');
  const second = syncLeaveGuard(page, platform, '');
  t.mock.timers.tick(120);
  await second;
  assert.equal(page._leaveGuardCompletion, undefined);
});
