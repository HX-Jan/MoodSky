const assert = require('node:assert/strict');
const test = require('node:test');
const { setImmediate: nextTurn } = require('node:timers/promises');
const { businessDate } = require('../miniprogram/shared/date');
const {
  finishWorkspaceRefresh,
  pullWorkspaceRefresh,
} = require('../miniprogram/modules/expansion/workspace-refresh');

const configPath = require.resolve('../miniprogram/config/environment.local');
const workspacePath = require.resolve('../miniprogram/modules/expansion/workspace-client');
const loginPath = require.resolve('../miniprogram/pages/login/index');
const recordPath = require.resolve('../miniprogram/components/mood-workspace/index');
const calendarPath = require.resolve('../miniprogram/pages/universe/index');
const apiPath = require.resolve('../miniprogram/services/api');
const healthPath = require.resolve('../miniprogram/modules/system/health');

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

function fixture(t, config) {
  const paths = [
    configPath,
    workspacePath,
    loginPath,
    recordPath,
    calendarPath,
    apiPath,
    healthPath,
  ];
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
    exports: config ?? {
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
        if (expansionAction === 'workspace.refresh') {
          return {
            result: {
              apiVersion,
              requestId,
              ok: false,
              error: { code: 'ACTION_NOT_FOUND', message: '旧接口' },
            },
          };
        }
        let data = [];
        if (expansionAction === 'auth.login') {
          data = ACCOUNTS[payload.username];
        } else {
          assert.ok(expansionToken, 'private calls require an authenticated session');
          if (expansionAction === 'profile.tags') {
            data = { journal: [], campus: [] };
          }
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
        for (const [path, value] of Object.entries(patch)) {
          const keys = path.split('.');
          const key = keys.pop();
          const target = keys.reduce((parent, name) => parent[name], this.data);
          target[key] = value;
        }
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

test('offline expansion preview shows the account form but cannot submit credentials', async (t) => {
  const { login, pages, events } = fixture(t, { cloudEnabled: false, expansionPreview: true });
  pages.push(login);
  login.onLoad();
  login.onShow();
  assert.equal(login.data.independentLogin, true);
  assert.equal(login.data.passwordPreview, true);
  login.onPasswordMode({ currentTarget: { dataset: { mode: 'register' } } });
  assert.equal(login.data.passwordMode, 'register');
  login.onAgreement({ detail: { value: ['agree'] } });
  await login.onPasswordSubmit({
    detail: {
      value: {
        username: 'synthetic-local',
        password: 'synthetic-password',
        confirmPassword: 'synthetic-password',
        nickname: '演示昵称',
      },
    },
  });
  assert.deepEqual(events.actions, []);
  assert.deepEqual(events.navigation, []);
  assert.equal(login.workspace, undefined);
  login.onBrowse();
  assert.deepEqual(events.navigation, [['switchTab', '/pages/tasks/index']]);
});

test('the classic profile keeps the original login entry', (t) => {
  const { login } = fixture(t, { cloudEnabled: false, expansionPreview: false });
  login.onLoad();
  assert.equal(login.data.independentLogin, false);
  assert.equal(login.data.passwordPreview, false);
});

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
  let readStarted;
  const started = new Promise((resolve) => {
    readStarted = resolve;
  });
  let dayReads = 0;
  globalThis.wx.cloud.callFunction = async (options) => {
    const response = await call(options);
    if (options.data.expansionAction === 'journal.listDay' && ++dayReads === 1) {
      readStarted();
      await hold;
    }
    return response;
  };

  Object.assign(record.data, { scope: 'record', context: { date: DATE, entryId: ENTRY_ID } });
  const attached = record.lifetimes.attached.call(record);
  await started;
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

test('retrying an unconfirmed save keeps a newer draft and reuses the original request', async (t) => {
  const { login, record, authenticate } = fixture(t);
  login.onLoad({ resume: 'today' });
  await authenticate('first');
  const call = globalThis.wx.cloud.callFunction;
  const saves = [];
  let committed;
  globalThis.wx.cloud.callFunction = async (options) => {
    const request = options.data;
    const { apiVersion, requestId, expansionAction, payload } = request;
    if (expansionAction === 'journal.createEntry') {
      saves.push({ requestId, payload });
      if (!committed) {
        committed = { id: 'written-once', ...payload, createdAt: Date.now() };
        throw new Error('simulated lost write response');
      }
      return { result: { apiVersion, requestId, ok: true, data: { id: committed.id } } };
    }
    const response = await call(options);
    if (expansionAction === 'journal.listDay' && committed) {
      response.result.data.push(committed);
    }
    return response;
  };
  Object.assign(record.data, { scope: 'today', context: { date: DATE } });
  await record.lifetimes.attached.call(record);
  record.selectWeather({ currentTarget: { dataset: { id: 'SUNNY' } } });
  await record.saveEntry();
  assert.equal(record.data.retryPending, true);

  record.selectWeather({ currentTarget: { dataset: { id: 'RAINY' } } });
  await record.retryOriginal();
  assert.deepEqual(saves[0], saves[1]);
  assert.equal(record.data.entries.find((entry) => entry.id === committed.id).weather, 'SUNNY');
  assert.equal(record.data.entry.weather, 'RAINY');
  assert.equal(record.data.retryPending, false);
});

test('a recovered last check-in reveals the completed activity and reopens the route', async (t) => {
  const { login, record, authenticate, events } = fixture(t);
  login.onLoad({ resume: 'campus' });
  await authenticate('first');
  const call = globalThis.wx.cloud.callFunction;
  const writtenRequests = [];
  const activityId = 'synthetic-activity';
  const nodeId = 'synthetic-location';
  const templateId = 'synthetic-route';
  globalThis.wx.cloud.callFunction = async (options) => {
    const request = options.data;
    const { apiVersion, requestId, expansionAction } = request;
    if (expansionAction === 'activity.checkIn') {
      writtenRequests.push(requestId);
      if (writtenRequests.length === 1) {
        throw new Error('simulated lost check-in response');
      }
      return { result: { apiVersion, requestId, ok: true, data: { id: activityId } } };
    }
    const response = await call(options);
    if (expansionAction === 'campus.browse') {
      response.result.data = [
        { id: templateId, title: '课间散步', nodes: [{ id: nodeId, name: '演示地点' }] },
      ];
    } else if (expansionAction === 'activity.list') {
      const done = writtenRequests.length > 0;
      response.result.data = [
        {
          id: activityId,
          templateId,
          title: '课间散步',
          status: done ? 'completed' : 'active',
          memberIds: [ACCOUNTS.first.accountId],
          deadline: Date.now() + 60000,
          nodes: [{ id: nodeId, name: '演示地点' }],
          progress: [{ self: true, name: '演示用户', completedNodes: done ? [nodeId] : [] }],
        },
      ];
    }
    return response;
  };
  record.data.scope = 'campus';
  await record.lifetimes.attached.call(record);
  assert.equal(record.data.templates[0].started, true);
  await record.startActivity({ currentTarget: { dataset: { id: templateId } } });
  assert.ok(!events.actions.includes('activity.start'));
  await record.checkIn({ currentTarget: { dataset: { activity: activityId, node: nodeId } } });
  assert.equal(record.data.retryPending, true);
  assert.equal(record.data.activityHistoryOpen, false);

  await record.retryOriginal();
  assert.equal(writtenRequests.length, 2);
  assert.equal(writtenRequests[0], writtenRequests[1]);
  assert.equal(record.data.activityHistoryOpen, true);
  assert.equal(record.data.activities[0].status, 'completed');
  assert.equal(record.data.activeActivities.length, 0);
  assert.equal(record.data.templates[0].started, false);
  assert.equal(record.data.retryPending, false);
});

test('failed reads show a refresh message and do not offer mutation retry', async (t) => {
  const { login, record, authenticate } = fixture(t);
  login.onLoad({ resume: 'today' });
  await authenticate('first');
  const call = globalThis.wx.cloud.callFunction;
  globalThis.wx.cloud.callFunction = async (options) => {
    if (options.data.expansionAction === 'journal.listDay') {
      throw new Error('simulated failed read');
    }
    return call(options);
  };
  Object.assign(record.data, { scope: 'today', context: { date: DATE } });
  await record.lifetimes.attached.call(record);
  assert.equal(record.data.message, '暂时读不到数据，请重试。');
  assert.equal(record.data.retryPending, false);
});

test('pull-down reads coalesce and an old completion cannot stop the next indicator', async () => {
  const reads = [];
  let stopped = 0;
  const platform = { stopPullDownRefresh: () => stopped++ };
  const page = {
    data: { expansionAvailable: true },
    selectComponent: (selector) => ({
      data: { busy: false },
      retryReading: () =>
        new Promise((resolve) => {
          reads.push({ selector, resolve });
        }),
    }),
  };

  const old = pullWorkspaceRefresh(page, platform, '#campus-workspace');
  assert.equal(pullWorkspaceRefresh(page, platform, '#campus-workspace'), old);
  await nextTurn();
  assert.equal(reads.length, 1);
  finishWorkspaceRefresh(page, platform);
  assert.equal(stopped, 1);

  const current = pullWorkspaceRefresh(page, platform, '#partner-workspace');
  await nextTurn();
  assert.equal(reads[1].selector, '#partner-workspace');
  reads[0].resolve(true);
  assert.equal(await old, true);
  assert.equal(stopped, 1);
  reads[1].resolve(true);
  assert.equal(await current, true);
  assert.equal(stopped, 2);

  page.data.expansionAvailable = false;
  assert.equal(await pullWorkspaceRefresh(page, platform, '#campus-workspace'), false);
  assert.equal(reads.length, 2);
  assert.equal(stopped, 3);
});

test('refreshing an open invitation preserves the selected IDs and closes a removed selection', async (t) => {
  const { login, record, authenticate } = fixture(t);
  login.onLoad({ resume: 'tasks' });
  await authenticate('first');
  const call = globalThis.wx.cloud.callFunction;
  const friends = [
    { id: 'friend-a', name: '好友甲', status: 'accepted' },
    { id: 'friend-b', name: '好友乙', status: 'accepted' },
  ];
  const templates = [
    { id: 'route-a', title: '课间散步', nodes: [] },
    { id: 'route-b', title: '安静阅读', nodes: [] },
  ];
  globalThis.wx.cloud.callFunction = async (options) => {
    const response = await call(options);
    if (options.data.expansionAction === 'friend.list') {
      response.result.data = friends.slice();
    } else if (options.data.expansionAction === 'campus.browse') {
      response.result.data = templates.slice();
    }
    return response;
  };
  record.data.scope = 'tasks';
  await record.lifetimes.attached.call(record);
  record.toggleInvite();
  record.chooseTaskOption({
    currentTarget: { dataset: { field: 'friendIndex' } },
    detail: { value: '1' },
  });
  record.chooseTaskOption({
    currentTarget: { dataset: { field: 'templateIndex' } },
    detail: { value: '1' },
  });

  friends.reverse();
  templates.reverse();
  await record.retryReading();
  assert.equal(record.data.inviteOpen, true);
  assert.equal(record.data.friends[record.data.friendIndex].id, 'friend-b');
  assert.equal(record.data.templates[record.data.templateIndex].id, 'route-b');

  friends.shift();
  await record.retryReading();
  assert.equal(record.data.inviteOpen, false);
  assert.equal(record.data.message, '好友或路线有变化，请重新选择。');
});

test('a data copy shows counts first and stays cleared when its old response arrives after return', async (t) => {
  const { login, record, authenticate } = fixture(t);
  login.onLoad({ resume: 'profile' });
  await authenticate('first');
  const data = {
    entries: [{ text: '合成私密内容' }],
    cards: [],
    activities: [{ title: '课间散步' }],
  };
  const call = globalThis.wx.cloud.callFunction;
  let release;
  let reads = 0;
  const hold = new Promise((resolve) => {
    release = resolve;
  });
  globalThis.wx.cloud.callFunction = async (options) => {
    const response = await call(options);
    if (options.data.expansionAction === 'account.export') {
      if (++reads === 1) {
        await hold;
      }
      response.result.data = data;
    }
    return response;
  };
  record.data.scope = 'profile';
  record.data.context = { section: 'settings' };
  await record.lifetimes.attached.call(record);
  record.selectProfileSection({ currentTarget: { dataset: { section: 'account' } } });
  const old = record.toggleExport();
  record.pageLifetimes.hide.call(record);
  await record.pageLifetimes.show.call(record);
  release();
  await old;
  assert.equal(record.data.exportView, null);

  await record.toggleExport();
  assert.equal(record.data.exportView.entries, 1);
  assert.equal(record.data.exportView.cards, 0);
  assert.equal(record.data.exportView.activities, 1);
  assert.deepEqual(JSON.parse(record.data.exportView.json), data);
  assert.equal(record.data.exportRawOpen, false);
  record.toggleExportRaw();
  assert.equal(record.data.exportRawOpen, true);
  record.selectProfileSection({ currentTarget: { dataset: { section: 'account' } } });
  assert.equal(record.data.exportView, null);
  assert.equal(record.data.exportRawOpen, false);
});

test('a month calendar retains multiple records on one day and opens that day as a group', async (t) => {
  const { login, calendar, authenticate, events } = fixture(t);
  login.onLoad({ resume: 'calendar' });
  await authenticate('first');
  const call = globalThis.wx.cloud.callFunction;
  globalThis.wx.cloud.callFunction = async (options) => {
    const response = await call(options);
    if (options.data.expansionAction === 'journal.days') {
      response.result.data[0].count = 3;
    }
    return response;
  };
  calendar.onLoad({ month: DATE.slice(0, 7) });
  await nextTurn();
  const day = calendar.data.weeks.flat().find(({ date }) => date === DATE);
  assert.equal(day.recorded, true);
  assert.equal(day.recordCount, 3);
  assert.equal(calendar.data.monthRecordCount, 3);
  calendar.onDayTap({ currentTarget: { dataset: { date: DATE, id: day.id } } });
  assert.deepEqual(events.navigation.pop(), ['navigateTo', '/pages/record/index?date=' + DATE]);
});

test('offline logout removes local storage and the active profile', async (t) => {
  const { login, record, authenticate } = fixture(t);
  const storage = new Map();
  Object.assign(wx, {
    getStorageSync: (key) => storage.get(key),
    setStorageSync: (key, value) => storage.set(key, value),
    removeStorageSync: (key) => storage.delete(key),
  });
  login.onLoad();
  await authenticate('first');
  record.data.scope = 'profile';
  await record.lifetimes.attached.call(record);
  assert.equal(storage.size, 1);
  const call = wx.cloud.callFunction;
  wx.cloud.callFunction = (request) => {
    if (request.data.expansionAction === 'auth.logout') {
      throw new Error('offline simulation');
    }
    return call(request);
  };
  await record.logout();
  assert.equal(record.preview.currentActor(), '');
  assert.equal(record.data.actor, '');
  assert.equal(storage.size, 0);
});

test('a registration completed while hidden retains its recovery code until confirmation', async (t) => {
  const { login } = fixture(t);
  login.onLoad();
  login.onPasswordMode({ currentTarget: { dataset: { mode: 'register' } } });
  login.onAgreement({ detail: { value: ['agree'] } });
  let finish;
  wx.cloud.callFunction = ({ data }) =>
    new Promise((resolve) => {
      assert.equal(data.expansionAction, 'auth.register');
      assert.deepEqual(data.payload, {
        username: '用户+!@#1',
        password: 'p@ssw0rd',
        nickname: '橘子 Tea#7 ☀',
      });
      finish = () =>
        resolve({
          result: {
            apiVersion: data.apiVersion,
            requestId: data.requestId,
            ok: true,
            data: { ...ACCOUNTS.first, recoveryCode: 'synthetic-code' },
          },
        });
    });
  const pending = login.onPasswordSubmit({
    detail: {
      value: {
        username: '用户+!@#1',
        nickname: ' 橘子 Tea#7 ☀ ',
        password: 'p@ssw0rd',
        confirmPassword: 'p@ssw0rd',
      },
    },
  });
  login.onHide();
  finish();
  await pending;
  login.onShow();
  assert.equal(login.data.recoveryCode, 'synthetic-code');
  login.onPasswordContinue();
  assert.equal(login.data.recoveryCode, '');
});

test('the profile editor allows free-text nicknames and excludes custom weather from avatars', async (t) => {
  const { login, record, authenticate } = fixture(t);
  let name = '晴空旅人';
  let avatarWeather = 'CUSTOM';
  const call = wx.cloud.callFunction;
  wx.cloud.callFunction = async (request) => {
    const { apiVersion, requestId, expansionAction, payload } = request.data;
    if (expansionAction === 'account.me') {
      return {
        result: { apiVersion, requestId, ok: true, data: { name, avatarWeather } },
      };
    }
    if (expansionAction === 'profile.update') {
      assert.deepEqual(payload, { nickname: 'Tea#5 🍵 中文', avatarWeather: 'TYPHOON' });
      name = payload.nickname;
      avatarWeather = payload.avatarWeather;
      return { result: { apiVersion, requestId, ok: true, data: { saved: true } } };
    }
    return call(request);
  };
  login.onLoad();
  await authenticate('first');
  record.data.scope = 'profile';
  await record.lifetimes.attached.call(record);
  assert.equal(record.data.profileAvatarIcon, 'user-active');
  assert.deepEqual(record.data.avatarLabels, [
    '默认头像',
    '晴天',
    '多云',
    '阴天',
    '雨天',
    '雷雨',
    '台风',
  ]);
  assert.ok(record.data.weatherTypes.some(({ code }) => code === 'CUSTOM'));
  record.editProfile();
  assert.equal(record.data.avatarEditor.avatar, 0);
  assert.equal(record.data.avatarEditor.nickname, '晴空旅人');
  record.chooseProfileAvatar({ detail: { value: '6' } });
  record.changeNickname({ detail: { value: ' Tea#5 🍵 中文 ' } });
  await record.saveProfile();
  assert.equal(record.data.profile.name, 'Tea#5 🍵 中文');
  assert.equal(record.data.profileAvatarIcon, 'TYPHOON');
  assert.equal(record.data.avatarEditor, null);
});

test('diary permission edits prefill the saved audience, mark the form dirty, and send the selected friends', async (t) => {
  const { login, record, authenticate } = fixture(t);
  login.onLoad();
  await authenticate('first');
  const call = globalThis.wx.cloud.callFunction;
  const warnings = [];
  const friend = 'synthetic-current-friend';
  const saved = [];
  globalThis.wx.enableAlertBeforeUnload = ({ message, success }) => {
    warnings.push(message);
    success?.();
  };
  globalThis.wx.disableAlertBeforeUnload = ({ success }) => success?.();
  globalThis.wx.cloud.callFunction = async (options) => {
    const { apiVersion, requestId, expansionAction, payload } = options.data;
    if (expansionAction === 'journal.updateEntry') {
      saved.push(payload);
      return { result: { apiVersion, requestId, ok: true, data: { id: ENTRY_ID } } };
    }
    const response = await call(options);
    if (expansionAction === 'journal.listDay') {
      Object.assign(response.result.data[0], {
        version: 2,
        tags: [],
        card: {
          id: 'synthetic-card',
          audience: 'FRIENDS_ALL',
          friends: [],
          published: true,
          version: 1,
        },
      });
    } else if (expansionAction === 'friend.list') {
      response.result.data = [{ id: friend, name: '合成好友', status: 'accepted' }];
    }
    return response;
  };
  Object.assign(record.data, {
    scope: 'record',
    context: { date: DATE, entryId: ENTRY_ID, edit: '1' },
  });
  await record.lifetimes.attached.call(record);
  assert.equal(record.data.editId, ENTRY_ID);
  assert.equal(record.data.entry.cardAudience, 'FRIENDS_ALL');
  assert.deepEqual(warnings, []);
  record.selectAudience({ detail: { value: '2' } });
  assert.equal(record.data.entry.cardAudience, 'FRIENDS_INCLUDE');
  assert.ok(warnings.some((message) => /未保存/.test(message)));
  record.changeAudienceFriends({ detail: { value: [friend] } });
  await record.saveEntry();
  assert.deepEqual(saved[0], {
    date: DATE,
    weather: 'SUNNY',
    text: '合成日记正文',
    tags: [],
    cardAudience: 'FRIENDS_INCLUDE',
    cardFriends: [friend],
    entryId: ENTRY_ID,
    expectedVersion: 2,
  });
});

test('expanded settings compare full cloud build identifiers via the public health action', async (t) => {
  const buildCommit = 'a'.repeat(40);
  const { login, record, authenticate } = fixture(t, {
    cloudEnabled: true,
    cloudEnvId: 'synthetic-only',
    cloudFunctionName: 'moodsky-release',
    trustedSessionEnabled: true,
    releaseProfile: 'production',
    expansionPilot: true,
    buildCommit,
  });
  login.onLoad();
  await authenticate('first');
  const call = globalThis.wx.cloud.callFunction;
  const requests = [];
  let cloudBuild = buildCommit;
  let cloudVersion = '1.0.1';
  let configured = true;
  globalThis.wx.cloud.callFunction = async (options) => {
    if (options.data.action === 'system.health') {
      const { apiVersion, requestId, payload } = options.data;
      assert.deepEqual(payload, {});
      assert.equal(options.name, 'moodsky-release');
      assert.equal('expansionToken' in options.data || 'phoneSession' in options.data, false);
      requests.push(options.data.action);
      return {
        result: {
          apiVersion,
          requestId,
          ok: true,
          data: { releaseVersion: cloudVersion, buildCommit: cloudBuild, configured },
        },
      };
    }
    return call(options);
  };
  Object.assign(record.data, { scope: 'profile', context: {} });
  await record.lifetimes.attached.call(record);
  record.showProfileSection('account');
  assert.equal(record.data.clientVersion, 'MoodSky 1.0.1 (aaaaaaa)');
  await record.checkCloudVersion();
  assert.deepEqual(record.data.cloudHealth, {
    version: '1.0.1 (aaaaaaa)',
    summary: '与客户端同一构建',
  });
  cloudBuild = buildCommit.slice(0, -1) + 'b';
  await record.checkCloudVersion();
  assert.deepEqual(record.data.cloudHealth, {
    version: '1.0.1 (aaaaaaa)',
    summary: '与客户端构建不一致',
  });
  cloudBuild = buildCommit;
  configured = false;
  await record.checkCloudVersion();
  assert.equal(record.data.cloudHealth.summary, '云服务配置尚未确认');
  cloudBuild = '';
  cloudVersion = '0.9.0';
  configured = true;
  await record.checkCloudVersion();
  assert.equal(record.data.cloudHealth.summary, '与客户端版本不一致');
  assert.deepEqual(requests, Array(4).fill('system.health'));
});

test('deleting another entry preserves the new journal draft', async (t) => {
  const { record } = fixture(t);
  wx.showModal = ({ success }) => success({ confirm: true });
  record.data.entry.text = '未保存的合成草稿';
  record.preview = {};
  record.call = async (action, payload) => {
    assert.equal(action, 'journal.deleteEntry');
    assert.equal(payload.entryId, ENTRY_ID);
  };
  record.refresh = async () => true;
  const remove = () =>
    record.deleteEntry({
      currentTarget: { dataset: { id: ENTRY_ID, version: 1 } },
    });
  remove();
  await nextTurn();
  assert.equal(record.data.entry.text, '未保存的合成草稿');
  record.data.editId = ENTRY_ID;
  remove();
  await nextTurn();
  assert.equal(record.data.entry.text, '');
});

test('password continue and task journal save wait for native leave cleanup', async (t) => {
  const { login, record, pages, events } = fixture(t);
  pages.push(record, login);
  const disabled = [];
  wx.enableAlertBeforeUnload = ({ success }) => success();
  wx.disableAlertBeforeUnload = (options) => disabled.push(options);
  login.workspace = { currentActor: () => 'synthetic' };
  login.data.recoveryCode = 'synthetic-recovery-code';
  login.guardRecovery();
  const continued = login.onPasswordContinue();
  assert.deepEqual(events.navigation, []);
  disabled.shift().success();
  await continued;
  assert.deepEqual(events.navigation, [['navigateBack']]);

  record.preview = {};
  record.data.scope = 'record';
  record.data.context = { fromTask: true };
  record.data.entry.weather = 'SUNNY';
  record.updateLeaveGuard();
  record.call = async () => ({ saved: true });
  record.refresh = async () => true;
  const saved = record.saveEntry();
  await nextTurn();
  assert.equal(events.navigation.length, 1);
  disabled.shift().complete();
  await saved;
  assert.equal(events.navigation.length, 2);
});

test('new cloud uses one scoped read; only an unknown action falls back to the legacy profile calls', async (t) => {
  const { login, record, authenticate, events } = fixture(t);
  login.onLoad();
  await authenticate('first');
  const legacy = wx.cloud.callFunction;
  const profile = { id: ACCOUNTS.first.accountId, username: 'first', name: '合成账户' };
  let mode = 'supported';
  wx.cloud.callFunction = async (options) => {
    const { apiVersion, requestId, expansionAction, payload } = options.data;
    if (expansionAction === 'workspace.refresh' && mode !== 'legacy') {
      events.actions.push(expansionAction);
      assert.deepEqual(payload, { scope: 'profile' });
      const data = {
        contacts: [],
        activities: [],
        profile,
        results: [],
        tags: { journal: [], campus: [] },
      };
      return {
        result:
          mode === 'supported'
            ? { apiVersion, requestId, ok: true, data }
            : {
                apiVersion,
                requestId,
                ok: false,
                error: { code: 'FORBIDDEN', message: '合成拒绝' },
              },
      };
    }
    const reply = await legacy(options);
    if (expansionAction === 'account.me') {
      reply.result.data = profile;
    }
    return reply;
  };
  Object.assign(record.data, { scope: 'profile' });
  events.actions.length = 0;
  await record.lifetimes.attached.call(record);
  assert.deepEqual(events.actions, ['workspace.refresh']);
  assert.deepEqual(record.data.profile, profile);
  mode = 'legacy';
  events.actions.length = 0;
  await record.refresh();
  assert.deepEqual(events.actions, [
    'workspace.refresh',
    'friend.list',
    'activity.list',
    'account.me',
    'friend.results',
    'profile.tags',
  ]);
  assert.deepEqual(record.data.profile, profile);
  mode = 'forbidden';
  events.actions.length = 0;
  await assert.rejects(record.refresh(), { code: 'FORBIDDEN' });
  assert.deepEqual(events.actions, ['workspace.refresh']);
});

test('a stale aggregate cannot publish private entries after a different account signs in', async (t) => {
  const { login, record, authenticate } = fixture(t);
  login.onLoad();
  await authenticate('first');
  const legacy = wx.cloud.callFunction;
  let finish;
  wx.cloud.callFunction = (request) => {
    const { apiVersion, requestId, expansionAction, expansionToken, payload } = request.data;
    if (expansionAction === 'workspace.refresh' && expansionToken === ACCOUNTS.first.token) {
      assert.deepEqual(payload, { scope: 'record', date: DATE, includeCards: true });
      return new Promise((resolve) => {
        finish = () =>
          resolve({
            result: {
              apiVersion,
              requestId,
              ok: true,
              data: {
                contacts: [],
                entries: [{ id: ENTRY_ID, date: DATE, weather: 'SUNNY', text: '合成私密日记' }],
                cards: [],
                tags: { journal: [], campus: [] },
              },
            },
          });
      });
    }
    return legacy(request);
  };
  Object.assign(record.data, { scope: 'record', context: { cardId: 'synthetic-card' } });
  const pending = record.lifetimes.attached.call(record);
  assert.ok(finish);
  record.preview.clear();
  await authenticate('second');
  finish();
  await pending;
  await record.syncActor();
  assert.equal(record.data.actor, ACCOUNTS.second.accountId);
  assert.deepEqual(record.data.entries, []);
  assert.deepEqual(record.data.cards, []);
});

test('My Messages keeps pending items and acknowledges application replies only after reading the section', async (t) => {
  const { login, record, authenticate, events } = fixture(t);
  login.onLoad();
  await authenticate('first');
  let results = [{ id: 'synthetic-result', status: 'accepted', name: '示例好友' }];
  const contact = { id: 'synthetic-request', status: 'pending', incoming: true, name: '示例申请' };
  const legacy = wx.cloud.callFunction;
  wx.cloud.callFunction = async (options) => {
    if (options.data.expansionAction !== 'workspace.refresh') {
      return legacy(options);
    }
    const { apiVersion, requestId } = options.data;
    return {
      result: {
        apiVersion,
        requestId,
        ok: true,
        data: {
          contacts: [contact],
          activities: [],
          profile: null,
          results,
          tags: { journal: [], campus: [] },
        },
      },
    };
  };
  record.data.scope = 'profile';
  await record.lifetimes.attached.call(record);
  assert.equal(record.data.incomingFriendRequests.length, 1);
  assert.equal(record.data.unseenFriendReplies, 1);
  record.openProfileSection({ currentTarget: { dataset: { section: 'messages' } } });
  assert.deepEqual(events.navigation.at(-1), [
    'navigateTo',
    '/pages/me/section/index?section=messages',
  ]);
  assert.equal(record.data.unseenFriendReplies, 1);
  record.showProfileSection('messages');
  await record.refresh();
  record.showProfileSection('');
  await record.refresh();
  assert.equal(record.data.unseenFriendReplies, 0);
  assert.equal(record.data.incomingFriendRequests.length, 1);
  results = [...results, { id: 'synthetic-next', status: 'declined', name: '示例回复' }];
  await record.refresh();
  assert.equal(record.data.unseenFriendReplies, 1);
});
