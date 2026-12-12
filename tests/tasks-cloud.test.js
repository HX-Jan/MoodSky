const test = require('node:test');
const assert = require('node:assert/strict');
const { createCloudTaskController } = require('../miniprogram/modules/tasks/cloud');
const { businessDate } = require('../miniprogram/shared/date');
const ok = (data) => ({ ok: true, data });
const row = (state = null) => ({ taskId: 'tpl_one', title: '合成测试', durationMin: 3, state });
function fixture(overrides = {}, session) {
  const state = {};
  const calls = [];
  const api = {
    suggestions: async () => ok({ items: [row()] }),
    history: async () => ok({ items: [] }),
    quickChoice: async () => ok({ entries: [] }),
    createTransitionRequest: (payload) =>
      Object.freeze({ requestId: 'req_fixed_001', payload: Object.freeze(payload) }),
    submit: async (request) => {
      calls.push(request);
      return ok({ taskId: 'tpl_one', state: 'selected', date: businessDate() });
    },
    ...overrides,
  };
  return {
    state,
    calls,
    controller: createCloudTaskController({
      api,
      session: {
        subscribe: () => () => {},
        ...(session || { capture: () => api, isCurrent: (token) => token === api }),
      },
      publish: (patch) => Object.assign(state, patch),
    }),
  };
}
test('cloud tasks distinguish valid empty, unavailable and malformed suggestions', async () => {
  for (const [reply, expected] of [
    [async () => ok({ items: [] }), '暂无'],
    [
      async () => {
        throw { code: 'NOT_IMPLEMENTED' };
      },
      '任务暂不可用',
    ],
    [async () => ok({ items: Array.from({ length: 4 }, () => row()) }), '读取失败'],
    [async () => ok({ items: [{ ...row(), state: 'unknown' }] }), '读取失败'],
  ]) {
    const f = fixture({ suggestions: reply });
    await f.controller.load();
    assert.equal(f.state.suggestions.length, 0);
    assert.match(f.state.notice, new RegExp(expected));
    assert.equal(f.state.loading, false);
  }
});

test('read-only task capability rejects malformed values and fails closed during reload', async () => {
  for (const readOnly of [null, 'false', 0, {}]) {
    const f = fixture({ suggestions: async () => ok({ items: [row()], readOnly }) });
    await f.controller.load();
    assert.equal(f.state.errorCode, 'INVALID_RESPONSE');
    assert.equal(f.state.writeBlocked, true);
    assert.deepEqual(f.state.suggestions, []);
    await f.controller.transition('tpl_one', 'select');
    assert.equal(f.calls.length, 0);
    f.controller.dispose();
  }
});

test('read-only task capability can change only after a successful current suggestion response', async () => {
  let finish;
  let reads = 0;
  const f = fixture({
    suggestions: async () =>
      ++reads === 1
        ? ok({ items: [row()], readOnly: true })
        : new Promise((resolve) => {
            finish = resolve;
          }),
  });
  await f.controller.load();
  assert.equal(f.state.tasksReadOnly, true);
  const reload = f.controller.load();
  assert.equal(f.state.writeBlocked, true);
  await f.controller.transition('tpl_one', 'select');
  assert.equal(f.calls.length, 0);
  finish(ok({ items: [row()], readOnly: false }));
  await reload;
  assert.equal(f.state.tasksReadOnly, false);
  assert.equal(f.state.writeBlocked, false);
  await f.controller.transition('tpl_one', 'select');
  assert.equal(f.calls.length, 1);
  assert.equal(f.state.suggestions[0].state, 'selected');
  f.controller.dispose();
});
test('unknown write outcome preserves selection, blocks new writes and retries exact original request', async () => {
  let fail = true;
  const sent = [];
  const f = fixture({
    submit: async (request) => {
      sent.push(request);
      if (fail) {
        throw { code: 'NETWORK_ERROR' };
      }
      return ok({ taskId: 'tpl_one', state: 'selected', date: businessDate() });
    },
  });
  await f.controller.load();
  await f.controller.transition('tpl_one', 'select');
  assert.equal(f.state.suggestions[0].state, 'available');
  assert.equal(f.state.retryPending, true);
  await f.controller.transition('tpl_one', 'complete');
  assert.equal(sent.length, 1);
  fail = false;
  await f.controller.retry();
  assert.equal(sent[0], sent[1]);
  assert.equal(f.state.retryPending, false);
  assert.equal(f.state.suggestions[0].state, 'selected');
});
test('writes update only after matching task and state response, illegal local operation is not dispatched', async () => {
  const f = fixture({ submit: async () => ok({ taskId: 'someone_else', state: 'selected' }) });
  await f.controller.load();
  await f.controller.transition('tpl_one', 'complete');
  assert.equal(f.state.busy, undefined);
  await f.controller.transition('tpl_one', 'select');
  assert.equal(f.state.errorCode, 'INVALID_RESPONSE');
  assert.equal(f.state.suggestions[0].state, 'available');
});
test('failure codes preserve selected task without claiming success', async () => {
  for (const code of [
    'FORBIDDEN',
    'ACCOUNT_DISABLED',
    'UNAUTHENTICATED',
    'INVALID_INPUT',
    'NOT_IMPLEMENTED',
  ]) {
    const f = fixture({
      suggestions: async () => ok({ items: [row('selected')] }),
      submit: async () => {
        throw { code };
      },
    });
    await f.controller.load();
    await f.controller.transition('tpl_one', 'complete');
    assert.equal(f.state.suggestions[0].state, 'selected');
    assert.equal(f.state.noticeType, 'warning');
    assert.equal(f.state.retryPending, false);
  }
});
test('duplicate click cannot dispatch a second write while first is pending', async () => {
  let resolve;
  const f = fixture({
    submit: (request) => {
      f.calls.push(request);
      return new Promise((done) => {
        resolve = done;
      });
    },
  });
  await f.controller.load();
  const pending = f.controller.transition('tpl_one', 'select');
  await f.controller.transition('tpl_one', 'select');
  assert.equal(f.calls.length, 1);
  resolve(ok({ taskId: 'tpl_one', state: 'selected', date: businessDate() }));
  await pending;
});
test('late reads and writes cannot publish after unload or superseding history read', async () => {
  let resolve;
  const f = fixture({
    suggestions: () =>
      new Promise((done) => {
        resolve = done;
      }),
  });
  const first = f.controller.load();
  await f.controller.load('history');
  resolve(ok({ items: [row()] }));
  await first;
  assert.deepEqual(f.state.suggestions, []);
  let finish;
  const g = fixture({
    submit: () =>
      new Promise((done) => {
        finish = done;
      }),
  });
  await g.controller.load();
  const write = g.controller.transition('tpl_one', 'select');
  g.controller.dispose();
  const before = JSON.stringify(g.state);
  finish(ok({ taskId: 'tpl_one', state: 'selected', date: businessDate() }));
  await write;
  assert.equal(JSON.stringify(g.state), before);
});
test('history reads use no client owner and preserve cross-day dates; auth failure clears stale history', async () => {
  let fail = false;
  const f = fixture({
    history: async (...args) => {
      assert.equal(args.length, 1);
      assert.deepEqual(Object.keys(args[0]).sort(), ['from', 'to']);
      if (fail) {
        throw { code: 'UNAUTHENTICATED' };
      }
      return ok({
        items: ['2026-10-20', '2026-10-19'].map((date) => ({ ...row('completed'), date })),
      });
    },
  });
  await f.controller.load('history');
  assert.equal(f.state.history.length, 2);
  assert.equal(f.state.history[1].date, '2026-10-19');
  fail = true;
  await f.controller.load('history');
  assert.deepEqual(f.state.history, []);
});
test('quickChoice uses public empty payload adapter and only known entry kinds', async () => {
  const f = fixture({
    quickChoice: async (...args) => {
      assert.equal(args.length, 0);
      return ok({ entries: [{ kind: 'places', label: '校园', enabled: true }] });
    },
  });
  await f.controller.loadChoices();
  assert.equal(f.state.quickEntries[0].kind, 'places');
  const g = fixture({
    quickChoice: async () =>
      ok({ entries: [{ kind: 'private-record', label: '不允许', enabled: true }] }),
  });
  await g.controller.loadChoices();
  assert.deepEqual(g.state.quickEntries, []);
});

test('all selected task actions require matching server confirmation before changing state', async () => {
  for (const [action, target] of [
    ['complete', 'completed'],
    ['replace', 'replaced'],
    ['skip', 'skipped'],
  ]) {
    let resolve;
    const f = fixture({
      suggestions: async () => ok({ items: [row('selected')] }),
      submit: () =>
        new Promise((done) => {
          resolve = done;
        }),
    });
    await f.controller.load();
    const operation = f.controller.transition('tpl_one', action);
    assert.equal(f.state.suggestions[0].state, 'selected');
    resolve(ok({ taskId: 'tpl_one', state: target, date: businessDate() }));
    await operation;
    assert.equal(f.state.suggestions[0].state, target);
    assert.equal(f.state.retryPending, false);
  }
});

test('quick choice ignores late success or failure from an older refresh', async () => {
  for (const fail of [false, true]) {
    let finish;
    let reject;
    let calls = 0;
    const f = fixture({
      quickChoice: () =>
        ++calls === 1
          ? new Promise((resolve, rejectPromise) => {
              finish = resolve;
              reject = rejectPromise;
            })
          : Promise.resolve(ok({ entries: [{ kind: 'tasks', label: '最新入口', enabled: true }] })),
    });
    const old = f.controller.loadChoices();
    await f.controller.loadChoices();
    if (fail) {
      reject(new Error('late failure'));
    } else {
      finish(ok({ entries: [{ kind: 'places', label: '旧入口', enabled: true }] }));
    }
    await old;
    assert.equal(f.state.quickEntries[0].label, '最新入口');
  }
});

test('task candidates reject prototype states, invalid dates and malformed rows', async () => {
  for (const item of [null, { ...row(), state: 'constructor' }, { ...row(), durationMin: -1 }]) {
    const f = fixture({ suggestions: async () => ok({ items: [item] }) });
    await f.controller.load();
    assert.deepEqual(f.state.suggestions, []);
    assert.equal(f.state.errorCode, 'INVALID_RESPONSE');
  }
  const f = fixture({
    history: async () => ok({ items: [{ ...row('completed'), date: '2026-02-30' }] }),
  });
  await f.controller.load('history');
  assert.equal(f.state.errorCode, 'INVALID_RESPONSE');
  await f.controller.load();
  assert.equal(f.state.errorCode, '');
  await f.controller.transition('tpl_one', 'constructor');
  assert.equal(f.calls.length, 0);
});

test('hiding tasks clears private output and rejects delayed history and quick choices', async () => {
  let historyReply;
  let historyCalls = 0;
  let choiceReply;
  let choiceCalls = 0;
  const f = fixture({
    history: () =>
      ++historyCalls === 1
        ? new Promise((resolve) => {
            historyReply = resolve;
          })
        : Promise.resolve(ok({ items: [] })),
    quickChoice: () =>
      ++choiceCalls === 1
        ? new Promise((resolve) => {
            choiceReply = resolve;
          })
        : Promise.resolve(ok({ entries: [] })),
  });
  const history = f.controller.load('history');
  const choices = f.controller.loadChoices();
  f.state.history = [{ title: 'SYNTHETIC OLD' }];
  f.controller.suspend();
  assert.deepEqual(f.state.history, []);
  const hidden = JSON.stringify(f.state);
  historyReply(ok({ items: [{ ...row('completed'), date: '2026-10-21' }] }));
  choiceReply(ok({ entries: [{ kind: 'places', label: 'old', enabled: true }] }));
  await Promise.all([history, choices]);
  assert.equal(JSON.stringify(f.state), hidden);
  await f.controller.resume('history');
  // Resume starts a new read, not the cancelled result.
});

test('tasks without a session adapter keep private services closed', async () => {
  for (const session of [undefined, { capture: () => ({}), isCurrent: () => true }]) {
    let calls = 0;
    const state = {};
    const controller = createCloudTaskController({
      session,
      api: {
        history: async () => {
          calls++;
          return ok({ items: [] });
        },
        createTransitionRequest: () => {
          calls++;
        },
      },
      publish: (patch) => Object.assign(state, patch),
    });
    await controller.load('history');
    await controller.transition('tpl_one', 'select');
    assert.equal(calls, 0);
    assert.equal(state.errorCode, 'NOT_IMPLEMENTED');
  }
});

test('pending task write survives hide and resumes the exact request only in its original session', async () => {
  const sent = [];
  let sessionToken = {};
  const f = fixture(
    {
      submit: async (request) => {
        sent.push(request);
        throw { code: 'NETWORK_ERROR' };
      },
    },
    { capture: () => sessionToken, isCurrent: (token) => token === sessionToken },
  );
  await f.controller.load();
  await f.controller.transition('tpl_one', 'select');
  f.controller.suspend();
  await f.controller.resume();
  await f.controller.retry();
  assert.equal(sent[0], sent[1]);
  f.controller.suspend();
  sessionToken = {};
  await f.controller.resume();
  await f.controller.retry();
  assert.equal(sent.length, 2);
  assert.equal(f.state.writeBlocked, true);
  assert.equal(f.state.retryPending, false);
});

test('session changes reject late history responses', async () => {
  let token = {};
  let finish;
  const f = fixture(
    {
      history: () =>
        new Promise((resolve) => {
          finish = resolve;
        }),
    },
    {
      capture: () => token,
      isCurrent: (value) => value === token,
    },
  );
  const history = f.controller.load('history');
  token = {};
  finish(ok({ items: [{ ...row('completed'), date: '2026-10-21' }] }));
  await history;
  assert.deepEqual(f.state.history, []);
  assert.equal(f.state.loading, false);
  await f.controller.load();
  f.controller.suspend();
  await f.controller.transition('tpl_one', 'select');
  assert.equal(f.calls.length, 0);
});

test('a write finishing while hidden cannot refill output, and resume reloads current data', async () => {
  let finish;
  let selected = false;
  const f = fixture({
    suggestions: async () => ok({ items: [row(selected ? 'selected' : null)] }),
    submit: () =>
      new Promise((resolve) => {
        finish = resolve;
      }),
  });
  await f.controller.load();
  const write = f.controller.transition('tpl_one', 'select');
  f.controller.suspend();
  const hidden = JSON.stringify(f.state);
  selected = true;
  finish(ok({ taskId: 'tpl_one', state: 'selected', date: businessDate() }));
  await write;
  assert.equal(JSON.stringify(f.state), hidden);
  await f.controller.resume();
  assert.equal(f.state.suggestions[0].state, 'selected');
  assert.equal(f.state.busy, false);
  assert.equal(f.state.retryPending, false);
});

test('returning during a write waits for it without resubmitting or leaving the page busy', async () => {
  let finish;
  let calls = 0;
  const f = fixture({
    submit: () => {
      calls++;
      return new Promise((resolve) => {
        finish = resolve;
      });
    },
  });
  await f.controller.load();
  const write = f.controller.transition('tpl_one', 'select');
  f.controller.suspend();
  await f.controller.resume();
  assert.equal(f.state.busy, true);
  await f.controller.retry();
  assert.equal(calls, 1);
  finish(ok({ taskId: 'tpl_one', state: 'selected', date: businessDate() }));
  await write;
  assert.equal(f.state.busy, false);
  assert.equal(f.state.retryPending, false);
});

test('a changed session cannot consume a late write acknowledgement or replay it', async () => {
  let token = {};
  let finish;
  let calls = 0;
  const f = fixture(
    {
      submit: () => {
        calls++;
        return new Promise((resolve) => {
          finish = resolve;
        });
      },
    },
    {
      capture: () => token,
      isCurrent: (scope) => scope === token,
    },
  );
  await f.controller.load();
  const write = f.controller.transition('tpl_one', 'select');
  token = {};
  finish(ok({ taskId: 'tpl_one', state: 'selected', date: businessDate() }));
  await write;
  assert.deepEqual(f.state.suggestions, []);
  assert.equal(f.state.errorCode, 'UNAUTHENTICATED');
  await f.controller.retry();
  assert.equal(calls, 1);
});

test('a session event clears already loaded private history and unload releases its listener', async () => {
  let token = {};
  let notify;
  let released = false;
  const f = fixture(
    { history: async () => ok({ items: [{ ...row('completed'), date: '2026-10-21' }] }) },
    {
      capture: () => token,
      isCurrent: (scope) => scope === token,
      subscribe: (listener) => {
        notify = listener;
        return () => {
          released = true;
        };
      },
    },
  );
  await f.controller.load('history');
  assert.equal(f.state.history.length, 1);
  token = {};
  notify();
  assert.deepEqual(f.state.history, []);
  assert.equal(f.state.writeBlocked, true);
  f.controller.dispose();
  assert.equal(released, true);
  const disposed = JSON.stringify(f.state);
  notify();
  assert.equal(JSON.stringify(f.state), disposed);
});

test('a missing or mismatched business-date acknowledgement retains the exact pending operation', async () => {
  for (const date of [undefined, '2000-01-01', '2026-02-30']) {
    const f = fixture({ submit: async () => ok({ taskId: 'tpl_one', state: 'selected', date }) });
    await f.controller.load();
    await f.controller.transition('tpl_one', 'select');
    assert.equal(f.state.errorCode, 'INVALID_RESPONSE');
    assert.equal(f.state.retryPending, true);
    assert.equal(f.state.suggestions[0].state, 'available');
    f.controller.dispose();
  }
});

test('first session acquisition leaves the in-flight cold-start read intact; logout still retires it', async () => {
  const { createSessionState } = require('../miniprogram/services/session-state');
  const session = createSessionState();
  let finish;
  const f = fixture(
    {
      suggestions: () =>
        new Promise((resolve) => {
          finish = resolve;
        }),
    },
    session,
  );
  const load = f.controller.load();
  session.accept('scope_' + 'a'.repeat(64));
  assert.doesNotMatch(f.state.notice || '', /登录状态已变化/);
  finish(ok({ items: [row()] }));
  await load;
  assert.equal(f.state.suggestions.length, 1);
  session.clear();
  assert.deepEqual(f.state.suggestions, []);
  assert.match(f.state.notice, /登录状态已变化/);
  f.controller.dispose();
});
