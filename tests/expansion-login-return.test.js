const assert = require('node:assert/strict');
const test = require('node:test');
const { setImmediate: nextTurn } = require('node:timers/promises');
const { businessDate } = require('../miniprogram/shared/date');

const configPath = require.resolve('../miniprogram/config/environment.local');
const workspacePath = require.resolve('../miniprogram/modules/expansion/workspace-client');
const loginPath = require.resolve('../miniprogram/pages/login/index');
const recordPath = require.resolve('../miniprogram/components/mood-workspace/index');
const calendarPath = require.resolve('../miniprogram/pages/universe/index');

const DATE = businessDate();
const ENTRY_ID = 'synthetic-record';
const ACCOUNTS = {
  first: { accountId: 'a'.repeat(48), token: 'b'.repeat(48), expiresIn: 60000 },
  second: { accountId: 'c'.repeat(48), token: 'd'.repeat(48), expiresIn: 60000 },
};
const FLOW = {
  detail: '/pages/login/index?resume=record',
  month: '/pages/login/index?resume=calendar',
};

function fixture(t) {
  const paths = [configPath, workspacePath, loginPath, recordPath, calendarPath];
  const before = new Map(paths.map((path) => [path, require.cache[path]]));
  const globals = { wx: globalThis.wx, Page: globalThis.Page, Component: globalThis.Component };
  const originalPages = globalThis.getCurrentPages;
  const events = { actions: [], navigation: [] };
  const pages = [];
  t.after(() => {
    for (const [path, module] of before) {
      if (module) {
        require.cache[path] = module;
      } else {
        delete require.cache[path];
      }
    }
    Object.assign(globalThis, globals, { getCurrentPages: originalPages });
  });
  for (const path of paths) {
    delete require.cache[path];
  }
  require.cache[configPath] = {
    loaded: true,
    exports: {
      cloudEnabled: true,
      cloudEnvId: 'synthetic-only',
      cloudFunctionName: 'moodsky-release',
      trustedSessionEnabled: true,
      releaseProfile: 'production',
      expansionPilot: true,
    },
  };
  globalThis.getCurrentPages = () => pages;
  globalThis.wx = {
    navigateTo: ({ url }) => events.navigation.push(['navigateTo', url]),
    navigateBack: () => events.navigation.push(['navigateBack']),
    switchTab: ({ url }) => events.navigation.push(['switchTab', url]),
    cloud: {
      async callFunction({ data: request }) {
        const { apiVersion, requestId, expansionAction, expansionToken, payload } = request;
        events.actions.push(expansionAction);
        let data = [];
        if (expansionAction === 'auth.login') {
          data = ACCOUNTS[payload.username];
        } else {
          assert.ok(expansionToken, 'private calls require an authenticated session');
          if (expansionToken === ACCOUNTS.first.token) {
            if (expansionAction === 'journal.listDay') {
              data = [{ id: ENTRY_ID, date: DATE, weather: 'SUNNY', text: '合成日记正文' }];
            } else if (expansionAction === 'journal.days') {
              data = [{ date: DATE, weather: 'SUNNY', count: 1 }];
            }
          }
        }
        return { result: { apiVersion, requestId, ok: true, data } };
      },
    },
  };

  function mount(path, kind) {
    let definition;
    globalThis[kind] = (component) => {
      definition = component;
    };
    require(path);
    return {
      ...(kind === 'Component' ? definition.methods : definition),
      data: globalThis.structuredClone(definition.data),
      lifetimes: definition.lifetimes,
      pageLifetimes: definition.pageLifetimes,
      setData(patch) {
        Object.assign(this.data, patch);
      },
    };
  }

  const login = mount(loginPath, 'Page');
  const record = mount(recordPath, 'Component');
  const calendar = mount(calendarPath, 'Page');
  const authenticate = async (username) => {
    login.onAgreement({ detail: { value: ['agree'] } });
    await login.onPasswordSubmit({
      detail: { value: { username, password: 'synthetic-password' } },
    });
  };
  return { login, record, calendar, authenticate, pages, events };
}

test('a guest can sign in and open the original private record once', async (t) => {
  const { login, record, authenticate, pages, events } = fixture(t);
  Object.assign(record.data, { scope: 'record', context: { date: DATE, entryId: ENTRY_ID } });

  await record.lifetimes.attached.call(record);
  assert.deepEqual(events.actions, []);
  assert.equal(record.data.focusedEntryId, '');
  record.openLogin();
  assert.deepEqual(events.navigation.pop(), ['navigateTo', FLOW.detail]);
  record.pageLifetimes.hide.call(record);
  pages.push({ route: 'pages/record/index' }, { route: 'pages/login/index' });

  login.onLoad({ resume: 'record' });
  await authenticate('first');
  assert.deepEqual(events.navigation.pop(), ['navigateBack']);
  await record.pageLifetimes.show.call(record);
  assert.equal(record.data.focusedEntryId, ENTRY_ID);
  assert.equal(record.data.entries[0].text, '合成日记正文');
  assert.equal(record.data.writing, false);

  record.showDayEntries();
  await record.pageLifetimes.show.call(record);
  assert.equal(record.data.focusedEntryId, '', 'return does not reopen a consumed selection');

  const workspace = login.workspace;
  workspace.accept(await workspace.credentials('auth.login', { username: 'second' }));
  await record.pageLifetimes.show.call(record);
  assert.deepEqual(record.data.entries, []);
  assert.equal(record.data.focusedEntryId, '');
});

test('the signed-out calendar offers login without presenting an empty month', async (t) => {
  const { login, calendar, authenticate, events, pages } = fixture(t);
  calendar.onLoad({ month: DATE.slice(0, 7) });
  assert.equal(calendar.data.expansionNeedsLogin, true);
  assert.equal(calendar.data.calendarBusy, false);
  assert.equal(calendar.data.monthSummary, '');
  assert.deepEqual(events.actions, []);
  calendar.onLoginForCalendar();
  assert.deepEqual(events.navigation.pop(), ['navigateTo', FLOW.month]);

  calendar.onHide();
  pages.push({ route: 'pages/universe/index' }, { route: 'pages/login/index' });
  login.onLoad({ resume: 'calendar' });
  await authenticate('first');
  assert.deepEqual(events.navigation.pop(), ['navigateBack']);
  calendar.onShow();
  await nextTurn();
  assert.equal(calendar.data.expansionNeedsLogin, false);
  assert.equal(calendar.data.month, DATE.slice(0, 7));
  assert.equal(calendar.data.monthRecordCount, 1);
  assert.deepEqual(events.actions, ['auth.login', 'journal.days']);
});

test('a direct trial login uses only the known originating tab as its fallback', async (t) => {
  const { login, authenticate, events, pages } = fixture(t);
  pages.push({ route: 'pages/login/index' });
  for (const [resume, tab] of [
    ['tasks', '/pages/tasks/index'],
    ['cards', '/pages/universe/index'],
    ['profile', '/pages/me/index'],
    ['https://example.invalid/record', '/pages/today/index'],
    ['__proto__', '/pages/today/index'],
  ]) {
    login.onLoad({ resume });
    await authenticate('first');
    assert.deepEqual(events.navigation.pop(), ['switchTab', tab]);
  }
});

test('a return during the first private read refreshes once after the superseded request finishes', async (t) => {
  const { login, record, authenticate, events } = fixture(t);
  login.onLoad({ resume: 'record' });
  await authenticate('first');

  const call = globalThis.wx.cloud.callFunction;
  let release;
  const hold = new Promise((resolve) => {
    release = resolve;
  });
  let dayReads = 0;
  globalThis.wx.cloud.callFunction = async (options) => {
    const response = await call(options);
    if (options.data.expansionAction === 'journal.listDay' && ++dayReads === 1) {
      await hold;
    }
    return response;
  };

  Object.assign(record.data, { scope: 'record', context: { date: DATE, entryId: ENTRY_ID } });
  const attached = record.lifetimes.attached.call(record);
  assert.equal(record.data.busy, true);
  record.pageLifetimes.hide.call(record);
  await record.pageLifetimes.show.call(record);
  assert.equal(record.data.busy, true);
  assert.deepEqual(record.data.entries, []);

  release();
  await attached;
  assert.equal(record.data.busy, false);
  assert.equal(record.data.focusedEntryId, ENTRY_ID);
  assert.equal(events.actions.filter((action) => action === 'journal.listDay').length, 2);
});

test('journal summaries distinguish saved times and backfills without inventing a legacy time', async (t) => {
  const { login, record, authenticate } = fixture(t);
  login.onLoad({ resume: 'today' });
  await authenticate('first');
  const call = globalThis.wx.cloud.callFunction;
  const originalTime = Date.parse(DATE + 'T17:42:00+08:00');
  const nextDay = new Date(Date.parse(DATE + 'T00:00:00Z') + 86400000)
    .toISOString()
    .slice(5, 10)
    .replace('-', '/');
  globalThis.wx.cloud.callFunction = async (options) => {
    const response = await call(options);
    if (options.data.expansionAction === 'journal.listDay') {
      const base = response.result.data[0];
      response.result.data = [
        { ...base, id: 'timed', createdAt: originalTime },
        { ...base, id: 'backfilled', createdAt: originalTime + 86400000 },
        { ...base, id: 'legacy' },
      ];
    }
    return response;
  };
  Object.assign(record.data, { scope: 'today', context: { date: DATE } });
  await record.lifetimes.attached.call(record);
  assert.deepEqual(
    record.data.entries.map(({ createdTime }) => createdTime),
    ['17:42', '补记 ' + nextDay + ' 17:42', undefined],
  );
});
