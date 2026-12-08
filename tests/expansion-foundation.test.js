const { URL } = require('node:url');
const test = require('node:test');
const assert = require('node:assert/strict');
const { setImmediate } = require('node:timers');
const { createExpansionWorkspace } = require('../miniprogram/shared/expansion-workspace');
const { getPreview } = require('../miniprogram/modules/expansion/preview');
const { expansionPreviewReady } = require('../miniprogram/modules/system/capabilities');
const { createExpansionCandidate } = require('../cloudfunctions/moodsky/expansion/candidate');
const { TEMPLATES, filterCampusCatalogue } = require('../miniprogram/shared/expansion-campus');

const NOW = Date.parse('2026-12-01T11:00:00+08:00');
const DATE = '2026-12-01';
const TEMPLATE = {
  id: 'route',
  title: '合成路线',
  nodes: [{ id: 'a', name: '合成点位' }],
};

function fixture({
  allowExternalCard = () => true,
  canCheckIn = () => true,
  templates = [TEMPLATE],
} = {}) {
  let now = NOW;
  let seq = 0;
  const app = createExpansionWorkspace({
    clock: () => now,
    templates,
    allowExternalCard,
    canCheckIn,
  });
  for (const id of ['A', 'B', 'C', 'D']) {
    app.addProfile(id, '合成账号 ' + id);
  }
  const call = (actor, action, payload, requestId = 'request-' + ++seq) =>
    app.dispatch(actor, { action, payload, requestId });
  const befriend = (a, b) => {
    call(a, 'friend.request', { friendId: b });
    call(b, 'friend.decide', { friendId: a, accept: true });
  };
  return {
    call,
    befriend,
    advance(ms) {
      now += ms;
    },
  };
}

test('expansion journal scopes multiple entries by actor, retains stable order and verifies retries', () => {
  const { call } = fixture();
  const first = call('A', 'journal.createEntry', { date: DATE, weather: 'SUNNY' }, 'add-first');
  const second = call('A', 'journal.createEntry', { date: DATE, weather: 'RAINY' });
  assert.deepEqual(
    call('A', 'journal.createEntry', { date: DATE, weather: 'SUNNY' }, 'add-first'),
    first,
  );
  assert.throws(
    () => call('A', 'journal.createEntry', { date: DATE, weather: 'RAINY' }, 'add-first'),
    { code: 'CONFLICT' },
  );
  assert.deepEqual(call('B', 'journal.listDay', { date: DATE }), []);
  assert.equal(first.card, undefined);
  assert.equal(second.card, undefined);
  assert.deepEqual(call('A', 'weatherCard.list'), []);
  assert.deepEqual(call('A', 'journal.days'), [{ date: DATE, weather: 'RAINY', count: 2 }]);
  assert.throws(
    () => call('B', 'journal.deleteEntry', { entryId: second.id, expectedVersion: 1 }),
    { code: 'NOT_FOUND' },
  );
  call('A', 'journal.deleteEntry', { entryId: second.id, expectedVersion: 1 });
  assert.deepEqual(call('A', 'journal.days'), [{ date: DATE, weather: 'SUNNY', count: 1 }]);
});

test('custom tag libraries are private and edits preserve text on existing journal entries', () => {
  const { call } = fixture();
  const custom = 'custom:期末复习';
  const fields = { date: DATE, weather: 'SUNNY', tags: ['STUDY', custom] };
  call('A', 'profile.saveTag', { kind: 'journal', name: ' 期末复习 ' });
  assert.throws(() => call('B', 'journal.createEntry', fields), { code: 'INVALID_INPUT' });
  const original = call('A', 'journal.createEntry', fields);
  call('A', 'profile.saveTag', { kind: 'journal', previous: '期末复习', name: '英语复习' });
  assert.deepEqual(call('A', 'profile.tags'), { journal: ['英语复习'], campus: [] });
  assert.deepEqual(call('B', 'profile.tags'), { journal: [], campus: [] });
  assert.throws(() => call('A', 'journal.createEntry', fields), { code: 'INVALID_INPUT' });
  const edited = call('A', 'journal.updateEntry', {
    ...fields,
    entryId: original.id,
    expectedVersion: original.version,
    text: '保留原标签',
  });
  call('A', 'profile.deleteTag', { kind: 'journal', name: '英语复习' });
  assert.deepEqual(call('A', 'profile.tags'), { journal: [], campus: [] });
  assert.deepEqual(edited.tags, ['STUDY', custom]);
  assert.deepEqual(call('A', 'account.export').entries[0].tags, edited.tags);
});

test('campus search combines route and place keywords with non-overlapping duration filters', () => {
  const routes = [
    { id: 'walk', duration: 15, title: '散步', nodes: [{ name: '望舒湖', description: '有林荫' }] },
    { id: 'read', duration: 30, title: '读书', nodes: [{ name: '图书馆', tag: '阅读' }] },
    { id: 'long', duration: 60, title: '观景', nodes: [] },
  ];
  const publications = [
    { place: '东侧长椅', tags: ['休息'], description: '有林荫', duration: 61 },
    { place: '小广场', tags: ['散步'], description: '有林荫' },
  ];
  assert.deepEqual(filterCampusCatalogue(routes, publications, '望舒湖 林荫', 1).routes, [
    routes[0],
  ]);
  assert.deepEqual(filterCampusCatalogue(routes, publications, '', 2).routes, [routes[1]]);
  assert.deepEqual(filterCampusCatalogue(routes, publications, '', 4).routes, [routes[2]]);
  assert.deepEqual(filterCampusCatalogue(routes, publications, '休息 林荫', 5).publications, [
    publications[0],
  ]);
  assert.deepEqual(filterCampusCatalogue(routes, publications, '广场', 0).publications, [
    publications[1],
  ]);
  assert.deepEqual(filterCampusCatalogue(routes, publications, '广场', 1).publications, []);
});

test('the local demo restores tags per synthetic account without restoring entries', () => {
  const storage = new Map();
  const platform = () => ({
    getStorageSync: (key) => storage.get(key),
    setStorageSync: (key, value) => storage.set(key, value),
  });
  const config = { expansionPreview: true, cloudEnabled: false };
  const first = getPreview(config, platform());
  first.call('demo-a', 'profile.saveTag', { kind: 'journal', name: '新标签' });
  first.call('demo-a', 'journal.createEntry', { date: first.today(), weather: 'SUNNY' });
  const restarted = getPreview(config, platform());
  assert.deepEqual(restarted.call('demo-a', 'profile.tags').journal, ['新标签']);
  assert.deepEqual(restarted.call('demo-b', 'profile.tags').journal, []);
  assert.deepEqual(restarted.call('demo-a', 'journal.listDay', { date: restarted.today() }), []);
});

test('four weather-card policies apply to detail and list without exposing private fields', () => {
  const { call, befriend } = fixture();
  befriend('A', 'B');
  befriend('A', 'C');
  const source = call('A', 'journal.createEntry', {
    date: DATE,
    weather: 'CUSTOM',
    weatherName: '合成私有名称',
    text: '合成私有日记',
  });
  const cases = [
    ['SELF', [], []],
    ['PUBLIC', [], ['B', 'C', 'D']],
    ['FRIENDS_INCLUDE', ['B'], ['B']],
    ['FRIENDS_EXCLUDE', ['B'], ['C']],
  ];
  for (const [audience, friends, readers] of cases) {
    const draft = call('A', 'weatherCard.save', {
      sourceId: source.id,
      audience,
      friends,
      includeWeather: true,
    });
    const payload = { cardId: draft.id };
    assert.throws(() => call('B', 'weatherCard.get', payload), { code: 'NOT_FOUND' });
    call('A', 'weatherCard.publish', { ...payload, expectedVersion: draft.version });
    for (const self of ['B', 'C', 'D']) {
      if (readers.includes(self)) {
        const result = call(self, 'weatherCard.get', payload);
        assert.deepEqual(result.fields, { weather: 'CUSTOM' });
        assert.equal('sourceId' in result || 'friends' in result, false);
      } else {
        assert.throws(() => call(self, 'weatherCard.get', payload), { code: 'NOT_FOUND' });
        assert.ok(!call(self, 'weatherCard.list').some(({ id }) => id === draft.id));
      }
    }
  }
  const included = call('B', 'weatherCard.list').find(({ id }) => {
    const card = call('A', 'weatherCard.get', { cardId: id });
    return card.audience === 'FRIENDS_INCLUDE';
  });
  call('B', 'friend.end', { friendId: 'A' });
  assert.throws(() => call('B', 'weatherCard.get', { cardId: included.id }), { code: 'NOT_FOUND' });
  call('A', 'journal.deleteEntry', { entryId: source.id, expectedVersion: 1 });
  assert.deepEqual(call('A', 'weatherCard.list'), []);
});

test('an offline service denies external publication until explicitly allowed', () => {
  const { call } = fixture({ allowExternalCard: () => false });
  const entry = call('A', 'journal.createEntry', { date: DATE, weather: 'SUNNY' });
  const card = call('A', 'weatherCard.save', {
    sourceId: entry.id,
    audience: 'PUBLIC',
    includeDate: true,
  });
  assert.throws(() => call('A', 'weatherCard.publish', { cardId: card.id, expectedVersion: 1 }), {
    code: 'FORBIDDEN',
  });
  assert.equal(call('A', 'weatherCard.get', { cardId: card.id }).published, false);
});

test('friend invitations and both participants must complete their own check-in before completion', () => {
  const { call, befriend, advance } = fixture();
  befriend('A', 'B');
  const created = call('A', 'activity.start', {
    templateId: 'route',
    friendId: 'B',
    deadline: NOW + 1000,
  });
  const checkIn = { activityId: created.id, nodeId: 'a' };
  assert.throws(() => call('C', 'activity.checkIn', checkIn), { code: 'NOT_FOUND' });
  assert.throws(() => call('A', 'activity.checkIn', checkIn), { code: 'CONFLICT' });
  call('B', 'activity.decide', { activityId: created.id, accept: true });
  assert.equal(call('A', 'activity.checkIn', checkIn).status, 'active');
  assert.equal(call('B', 'activity.checkIn', checkIn).status, 'completed');
  advance(1000);
  assert.equal(call('B', 'activity.checkIn', checkIn).status, 'completed');
  const entry = call('A', 'journal.createEntry', { date: DATE, weather: 'CLOUDY', visit: checkIn });
  assert.equal(entry.visit, '合成点位');
  assert.throws(
    () => call('C', 'journal.createEntry', { date: DATE, weather: 'SUNNY', visit: checkIn }),
    { code: 'NOT_FOUND' },
  );
  assert.deepEqual(call('C', 'journal.listDay', { date: DATE }), []);
});

test('password candidate verifies independent identity, single-use recovery and revoked sessions', async () => {
  const service = createExpansionCandidate({ clock: () => NOW });
  const password = 'synthetic-only passphrase A';
  const replacement = 'synthetic-only passphrase B';
  const register = await service.dispatch(null, {
    action: 'auth.register',
    payload: { username: 'CASE_USER', password },
  });
  await assert.rejects(
    service.dispatch(null, {
      action: 'auth.register',
      payload: { username: 'case_user', password },
    }),
    { code: 'CONFLICT' },
  );
  const login = await service.dispatch(null, {
    action: 'auth.login',
    payload: { username: 'case_user', password },
  });
  const me = { action: 'account.me' };
  assert.equal(
    (await service.dispatch(register.token, me)).id,
    (await service.dispatch(login.token, me)).id,
  );
  const reset = {
    action: 'auth.recover',
    payload: { username: 'case_user', recoveryCode: register.recoveryCode, password: replacement },
  };
  await service.dispatch(null, reset);
  await assert.rejects(service.dispatch(null, reset), { code: 'UNAUTHENTICATED' });
  await assert.rejects(service.dispatch(register.token, me), { code: 'UNAUTHENTICATED' });
  await assert.rejects(service.dispatch(login.token, me), { code: 'UNAUTHENTICATED' });
  const next = await service.dispatch(null, {
    action: 'auth.login',
    payload: { username: 'case_user', password: replacement },
  });
  assert.ok((await service.dispatch(next.token, me)).id);
  const logout = { action: 'auth.logout' };
  await service.dispatch(next.token, logout);
  await assert.rejects(service.dispatch(next.token, me), { code: 'UNAUTHENTICATED' });
});

test('all five built-in routes retain solo progress and enforce companion cancellation, refusal and expiry', () => {
  assert.equal(TEMPLATES.length, 5);
  for (const template of TEMPLATES) {
    const { call, befriend, advance } = fixture({ templates: TEMPLATES });
    befriend('A', 'B');
    const deadline = NOW + 7 * 3600000;
    const invite = () =>
      call('A', 'activity.start', { templateId: template.id, deadline, friendId: 'B' });
    const solo = call('A', 'activity.start', { templateId: template.id, deadline });
    for (const { id: nodeId } of template.nodes) {
      call('A', 'activity.checkIn', { activityId: solo.id, nodeId });
    }
    const visit = { activityId: solo.id, nodeId: template.nodes.at(-1).id };
    assert.equal(
      call('A', 'journal.createEntry', { date: DATE, weather: 'SUNNY', visit }).visit,
      template.nodes.at(-1).name,
    );
    assert.equal(call('A', 'activity.list').find(({ id }) => id === solo.id).status, 'completed');
    assert.deepEqual(call('B', 'activity.list'), []);

    const cancelled = invite();
    assert.equal(call('A', 'activity.end', { activityId: cancelled.id }).status, 'ended');
    assert.throws(() => call('B', 'activity.decide', { activityId: cancelled.id, accept: true }), {
      code: 'CONFLICT',
    });
    const refused = invite();
    assert.equal(
      call('B', 'activity.decide', { activityId: refused.id, accept: false }).status,
      'declined',
    );
    const ended = invite();
    call('B', 'activity.decide', { activityId: ended.id, accept: true });
    assert.equal(call('B', 'activity.end', { activityId: ended.id }).status, 'ended');
    const removed = invite();
    call('B', 'activity.decide', { activityId: removed.id, accept: true });
    call('A', 'friend.end', { friendId: 'B' });
    assert.equal(call('B', 'activity.list').find(({ id }) => id === removed.id).status, 'ended');
    befriend('A', 'B');
    const expired = invite();
    advance(7 * 3600000);
    assert.equal(call('B', 'activity.list').find(({ id }) => id === expired.id).status, 'expired');
    assert.throws(() => call('B', 'activity.decide', { activityId: expired.id, accept: true }), {
      code: 'CONFLICT',
    });
  }
});

test('the preview stays closed for production and keeps synthetic actors isolated when enabled', () => {
  assert.equal(expansionPreviewReady({ cloudEnabled: false }), false);
  assert.equal(getPreview({ expansionPreview: true, cloudEnabled: true }), null);
  assert.equal(
    getPreview({ expansionPreview: true, cloudEnabled: false, releaseProfile: 'production' }),
    null,
  );
  const preview = getPreview({ expansionPreview: true, cloudEnabled: false });
  const date = preview.today();
  assert.equal(preview.call(null, 'campus.browse').length, 5);
  const [a, b] = preview.profiles;
  preview.call(a.id, 'journal.createEntry', { date, weather: 'SUNNY' });
  assert.equal(preview.call(a.id, 'journal.listDay', { date }).length, 1);
  assert.deepEqual(preview.call(b.id, 'journal.listDay', { date }), []);
});

test('the existing tabs share one actor through friend invitations, check-ins, journals and weather cards', async (t) => {
  const configPath = require.resolve('../miniprogram/config/environment.local');
  const componentPath = require.resolve('../miniprogram/components/mood-workspace/index.js');
  const previousConfig = require.cache[configPath];
  const previousComponent = globalThis.Component;
  const previousWx = globalThis.wx;
  const links = [];
  t.after(() => {
    if (previousConfig) {
      require.cache[configPath] = previousConfig;
    } else {
      delete require.cache[configPath];
    }
    globalThis.Component = previousComponent;
    globalThis.wx = previousWx;
    delete require.cache[componentPath];
  });
  require.cache[configPath] = {
    loaded: true,
    exports: { expansionPreview: true, cloudEnabled: false },
  };
  let definition;
  globalThis.Component = (component) => {
    definition = component;
  };
  function rememberNavigation({ url }) {
    links.push(new URL(url, 'https://moodsky.test'));
  }
  const copied = [];
  const toasts = [];
  globalThis.wx = {
    showToast: ({ title }) => toasts.push(title),
    navigateTo: rememberNavigation,
    switchTab: rememberNavigation,
    setClipboardData({ data, success }) {
      copied.push(data);
      success();
    },
  };
  require(componentPath);
  async function mount(scope, context = null) {
    const component = {
      ...definition.methods,
      data: { ...JSON.parse(JSON.stringify(definition.data)), scope, context },
      setData(patch) {
        for (const [key, value] of Object.entries(patch)) {
          const parts = key.split('.');
          const field = parts.pop();
          const bucket = parts.reduce((node, part) => node[part], this.data);
          bucket[field] = value;
        }
      },
    };
    await definition.lifetimes.attached.call(component);
    return component;
  }
  const tap = (dataset) => ({ currentTarget: { dataset } });
  const show = (component) => definition.pageLifetimes.show.call(component);
  const select = (profile, index) => profile.selectActor({ detail: { value: String(index) } });
  const profile = await mount('profile');
  const tasks = await mount('tasks');
  const today = await mount('today');
  const campus = await mount('campus');
  const weatherCards = await mount('cards');
  weatherCards.openJournalFromCards();
  const newJournal = links.pop();
  assert.equal(newJournal.pathname, '/pages/record/index');
  assert.equal(newJournal.searchParams.get('write'), '1');
  await profile.copyFriendCode();
  assert.deepEqual(copied, [profile.data.profile.friendCode]);
  globalThis.wx.requirePrivacyAuthorize = ({ fail }) => fail();
  profile.setData({ cloud: true });
  await profile.copyFriendCode();
  assert.equal(copied.length, 1, 'denied privacy authorization does not write to the clipboard');
  assert.match(toasts.at(-1), /隐私指引.*长按/);
  let approve;
  let requests = 0;
  globalThis.wx.getPrivacySetting = ({ success }) => success({ needAuthorization: true });
  globalThis.wx.requirePrivacyAuthorize = ({ success }) => {
    requests++;
    approve = success;
  };
  const originalCode = profile.data.profile.friendCode;
  const authorized = profile.copyFriendCode();
  await Promise.resolve();
  await profile.copyFriendCode();
  definition.pageLifetimes.hide.call(profile);
  approve();
  await authorized;
  assert.equal(requests, 1);
  assert.deepEqual(copied, [originalCode, originalCode]);
  await show(profile);

  globalThis.wx.getPrivacySetting = ({ success }) => success({ needAuthorization: false });
  await profile.copyFriendCode();
  assert.equal(requests, 1);
  assert.equal(copied.length, 3);
  const write = globalThis.wx.setClipboardData;
  globalThis.wx.setClipboardData = ({ fail }) => fail();
  await profile.copyFriendCode();
  assert.match(toasts.at(-1), /未能自动复制.*长按/);
  globalThis.wx.setClipboardData = write;

  globalThis.wx.getPrivacySetting = ({ success }) => success({ needAuthorization: true });
  const changedActor = profile.copyFriendCode();
  await Promise.resolve();
  await select(profile, 1);
  approve();
  await changedActor;
  assert.equal(copied.length, 3, 'a previous actor cannot write after authorization');
  await select(profile, 0);
  const disappearing = await mount('profile');
  disappearing.setData({ cloud: true });
  const detached = disappearing.copyFriendCode();
  await new Promise(setImmediate);
  definition.lifetimes.detached.call(disappearing);
  approve();
  await detached;
  assert.equal(copied.length, 3, 'a detached component cannot write after authorization');
  let clipboardAttempts = 0;
  globalThis.wx.getPrivacySetting = ({ success }) => success({ needAuthorization: false });
  globalThis.wx.requirePrivacyAuthorize = ({ success }) => {
    requests++;
    success();
  };
  globalThis.wx.setClipboardData = ({ data, success, fail }) => {
    if (++clipboardAttempts === 1) {
      fail({ errMsg: 'setClipboardData:fail privacy permission is not authorized' });
    } else {
      assert.equal(data, originalCode);
      success();
    }
  };
  const beforeRetry = requests;
  await profile.copyFriendCode();
  assert.equal(clipboardAttempts, 2);
  assert.equal(requests, beforeRetry + 1);
  assert.equal(profile.data.copyCodeStatus, '好友码已复制');
  assert.equal(profile.data.copyingCode, false);

  globalThis.wx.setClipboardData = ({ fail }) => fail({ errno: 112 });
  await profile.copyFriendCode();
  assert.equal(requests, beforeRetry + 1, 'a missing declaration cannot be repaired by prompting');
  assert.match(profile.data.copyCodeStatus, /微信隐私指引暂不可用.*长按/);

  t.mock.timers.enable({ apis: ['setTimeout'] });
  let lateSuccess;
  globalThis.wx.setClipboardData = ({ success }) => {
    lateSuccess = success;
  };
  const stalled = profile.copyFriendCode();
  await new Promise(setImmediate);
  assert.equal(profile.data.copyingCode, true);
  t.mock.timers.tick(8000);
  await stalled;
  assert.equal(profile.data.copyingCode, false);
  assert.match(profile.data.copyCodeStatus, /未能自动复制/);
  lateSuccess();
  assert.match(
    profile.data.copyCodeStatus,
    /未能自动复制/,
    'a late callback cannot report success',
  );
  t.mock.timers.reset();
  globalThis.wx.setClipboardData = write;
  profile.setData({ cloud: false });
  campus.randomCampusRoute();
  const firstRoute = campus.data.randomRoute.id;
  campus.randomCampusRoute();
  assert.notEqual(campus.data.randomRoute.id, firstRoute);
  assert.equal(campus.data.activities.length, 0, 'picking a route does not start a check-in');
  campus.openCampusDraft();
  campus.changeCampusField({ ...tap({ field: 'place' }), detail: { value: '合成小花园' } });
  campus.changeCampusField({ ...tap({ field: 'description' }), detail: { value: '路边有长椅' } });
  campus.changeCampusField({ ...tap({ field: 'duration' }), detail: { value: '20' } });
  campus.toggleCampusTag(tap({ tag: '休息' }));
  await campus.publishCampusPlace();
  assert.equal(campus.data.campusDraft, null);
  assert.equal(campus.data.campusPublications[0].place, '合成小花园');
  campus.searchCampus({ detail: { value: '小花园 长椅' } });
  campus.selectCampusDuration({ detail: { value: '2' } });
  assert.equal(campus.data.visibleRoutes.length, 0);
  assert.equal(campus.data.visibleCampusPublications[0].duration, 20);
  campus.searchCampus({ detail: { value: '' } });
  campus.selectCampusDuration({ detail: { value: '0' } });
  assert.equal(today.data.actor, 'demo-a');
  tasks.openAddFriend();
  assert.equal(links.pop().pathname, '/pages/me/index');
  await show(profile);
  const friendRoute = links.pop();
  assert.equal(friendRoute.pathname, '/pages/me/section/index');
  assert.equal(friendRoute.searchParams.get('section'), 'friends');
  assert.equal(friendRoute.searchParams.get('add'), '1');
  const friendPage = await mount('profile', { section: 'friends', addFriend: true });
  assert.equal(friendPage.data.profileSection, 'friends');
  assert.equal(friendPage.data.addingFriend, true);
  await show(profile);
  assert.equal(profile.data.profileSection, '');
  assert.equal(links.length, 0, 'returning to the tab does not reopen the friend page');

  await friendPage.sendFriendRequest(tap({ id: 'demo-b' }));
  assert.deepEqual(
    friendPage.data.sentFriendRequests.map(({ id }) => id),
    ['demo-b'],
  );
  await select(profile, 1);
  await show(campus);
  assert.equal(campus.data.campusPublications.length, 0);
  assert.equal(campus.data.campusRecommendations[0].place, '合成小花园');
  profile.openProfileSection(tap({ section: 'messages' }));
  profile.openProfileSection(tap({ section: 'messages' }));
  assert.equal(links.length, 1, 'repeated taps do not push duplicate pages');
  assert.equal(links.pop().searchParams.get('section'), 'messages');
  assert.deepEqual(
    profile.data.incomingFriendRequests.map(({ id }) => id),
    ['demo-a'],
  );
  assert.equal(profile.data.sentFriendRequests.length, 0);
  await profile.decideFriendRequest(tap({ id: 'demo-a', accept: true }));
  assert.equal(profile.data.incomingFriendRequests.length, 0);
  assert.deepEqual(
    profile.data.friends.map(({ id }) => id),
    ['demo-a'],
  );
  await select(profile, 0);
  assert.equal(profile.data.friendResults[0].status, 'accepted');
  await show(tasks);
  const at = (iso) => Date.parse(iso + '+08:00');
  const initialNow = at('2026-12-03T17:30:00');
  const deadlineTable = (...args) => tasks.inviteDeadlineData(...args).taskDeadlines;
  const originalToday = tasks.preview.today;
  tasks.preview.today = () => '2026-12-03';
  try {
    const slots = deadlineTable(false, initialNow);
    assert.equal(slots[0].label, '今天 18:00 前');
    assert.equal(slots[3].label, '今天 24:00 前');
    assert.equal(slots[4].label, '明天 02:00 前');
    assert.equal(slots.at(-1).label, '后天 24:00 前');
    assert.ok(slots.slice(1).every(({ deadline }, i) => deadline - slots[i].deadline === 7200000));
    assert.equal(deadlineTable(false, initialNow + 1)[0].label, '今天 20:00 前');
    assert.equal(deadlineTable(false, at('2026-12-03T23:45:00'))[0].label, '明天 02:00 前');
    tasks.setData({ taskDeadlines: slots, taskDeadlineIndex: 0 });
    assert.equal(tasks.inviteDeadlineData(true, initialNow + 1).taskDeadlines[0].deadline, null);
  } finally {
    tasks.preview.today = originalToday;
  }
  tasks.toggleInvite();
  const routeIndex = tasks.data.templates.findIndex(({ id }) => id === 'route');
  assert.ok(routeIndex >= 0);
  tasks.chooseTaskOption({
    ...tap({ field: 'templateIndex' }),
    detail: { value: String(routeIndex) },
  });
  const usableDeadline = tasks.data.taskDeadlines;
  tasks.setData({ taskDeadlines: [{ deadline: Date.now() - 1 }] });
  await tasks.startActivity(tap({}));
  assert.match(tasks.data.message, /截止时间已过/);
  assert.equal(tasks.data.activities.length, 0);
  assert.equal(tasks.data.taskDeadlines[0].deadline, null);
  tasks.setData({ taskDeadlines: usableDeadline });
  await tasks.startActivity(tap({}));
  const task = tasks.data.activities.find(({ status }) => status === 'pending');
  assert.ok(task, tasks.data.message);
  assert.equal(task.statusLabel, '等对方回复');
  assert.deepEqual(
    tasks.data.activeActivities.map(({ id }) => id),
    [task.id],
  );
  await show(campus);
  assert.equal(campus.data.templates[routeIndex].companionStatus, '等对方回复');
  const emitted = [];
  campus.triggerEvent = (name) => emitted.push(name);
  campus.showPartnerProgress();
  assert.deepEqual(emitted, ['showpartnerprogress']);
  const scrolls = [];
  let rendered;
  globalThis.wx.nextTick = (callback) => {
    rendered = callback;
  };
  globalThis.wx.pageScrollTo = (options) => scrolls.push(options);
  globalThis.wx.createSelectorQuery = () => ({
    selectViewport: () => ({ scrollOffset: (callback) => callback({ scrollTop: 200 }) }),
    exec() {},
  });
  tasks.createSelectorQuery = () => ({
    select: (selector) => {
      assert.equal(selector, '#campus-progress');
      return { boundingClientRect: (callback) => callback({ top: 76 }) };
    },
    exec() {},
  });
  tasks.showCampusProgress();
  assert.deepEqual(scrolls, []);
  rendered();
  assert.deepEqual(scrolls, [{ scrollTop: 276, duration: 160 }]);
  delete globalThis.wx.nextTick;
  await select(profile, 1);
  await show(tasks);
  assert.equal(tasks.data.activeActivities[0].statusLabel, '待你回复');
  assert.equal(profile.data.pendingInvitations[0].id, task.id);
  await profile.decideTask(tap({ id: task.id, accept: 'true' }));
  assert.deepEqual(profile.data.pendingInvitations, []);
  await show(tasks);
  assert.equal(tasks.data.activeActivities[0].status, 'active');
  const accepted = tasks.data.activities.find(({ id }) => id === task.id);
  assert.deepEqual(
    accepted.nodes.map(({ name }) => name),
    ['阳光园', '望舒湖', '福友阁'],
  );
  const node = accepted.nodes[0].id;
  const call = tasks.preview.call.bind(tasks.preview);
  let placeOpen = true;
  tasks.preview.call = async (actor, action, payload) => {
    const result = await call(actor, action, payload);
    if (action === 'campus.browse' || action === 'activity.list') {
      return result.map((item) => ({
        ...item,
        nodes: item.nodes.map((location) => ({
          ...location,
          available: location.id === node ? placeOpen : location.available,
        })),
      }));
    }
    return result;
  };
  t.after(() => {
    tasks.preview.call = call;
  });
  placeOpen = false;
  await show(tasks);
  assert.equal(tasks.data.templates[routeIndex].available, false);
  assert.equal(tasks.data.activities.find(({ id }) => id === task.id).nodes[0].available, false);
  placeOpen = true;
  await tasks.retryReading();
  assert.equal(tasks.data.templates[routeIndex].available, true);
  await tasks.checkIn(tap({ activity: task.id, node }));
  const checked = tasks.data.activities.find(({ id }) => id === task.id).nodes[0];
  assert.equal(checked.done, true);
  tasks.noteVisit(tap({ activity: task.id, node, date: checked.checkedInDate }));
  const recordUrl = links.pop();
  assert.equal(recordUrl.pathname, '/pages/record/index');
  const record = await mount('record', Object.fromEntries(recordUrl.searchParams));
  record.selectWeather(tap({ id: 'SUNNY' }));
  await record.saveEntry();
  assert.equal(record.data.entry.weather, '');
  const linked = record.data.entries.find(({ visit }) => !!visit);
  assert.ok(linked, record.data.message);
  assert.equal(recordUrl.searchParams.get('write'), '1');
  assert.equal(linked.card.audience, 'SELF');
  assert.equal(linked.card.published, false);
  const cards = await mount('cards');
  assert.equal(cards.data.cards.length, 1);
  assert.deepEqual(cards.data.cards[0].fields, {
    weather: 'SUNNY',
    date: linked.date,
    place: linked.visit,
  });
  assert.equal(cards.data.cards[0].audienceLabel, '仅自己可见');
  assert.deepEqual(cards.data.ownCards, cards.data.cards);
  assert.deepEqual(cards.data.friendCards, []);
  cards.selectCardList(tap({ view: 'friends' }));
  assert.equal(cards.data.cardListView, 'friends');
  cards.editCard(tap({ id: linked.card.id }));
  const editUrl = links.pop();
  assert.equal(editUrl.searchParams.get('entryId'), linked.id);
  assert.equal(editUrl.searchParams.get('edit'), '1');
  const editor = await mount('record', Object.fromEntries(editUrl.searchParams));
  assert.equal(editor.data.editId, linked.id);
  assert.equal(editor.data.entry.cardAudience, 'SELF');
  await show(today);
  assert.equal(today.data.entries.length, 1);
  today.selectWeather(tap({ id: 'RAINY' }));
  assert.equal(await today.retryReading(), true);
  assert.equal(today.data.entry.weather, 'RAINY');
  await today.saveEntry();
  assert.equal(today.data.entries.length, 2);
  assert.equal(today.data.entries.find(({ weather }) => weather === 'RAINY').card, undefined);
  await show(cards);
  assert.equal(cards.data.cards.length, 1);
  today.openDay(tap({ id: today.data.entries[0].id }));
  const readUrl = links.pop();
  const reader = await mount('record', Object.fromEntries(readUrl.searchParams));
  assert.equal(reader.data.focusedEntryId, today.data.entries[0].id);
  assert.equal(reader.data.editId, '');
  reader.editEntry(tap({ id: reader.data.focusedEntryId }));
  assert.equal(reader.data.editId, reader.data.focusedEntryId);

  for (const location of accepted.nodes.slice(1)) {
    await tasks.checkIn(tap({ activity: task.id, node: location.id }));
  }
  assert.equal(tasks.data.activeActivities[0].myTotal, 3);
  assert.ok(tasks.data.activeActivities[0].nodes.every(({ partnerDone }) => !partnerDone));
  await select(profile, 0);
  await show(tasks);
  assert.ok(
    tasks.data.activeActivities[0].nodes.every(({ partnerDone, done }) => partnerDone && !done),
  );
  for (const location of accepted.nodes) {
    await tasks.checkIn(tap({ activity: task.id, node: location.id }));
  }
  assert.deepEqual(tasks.data.activeActivities, []);
  assert.equal(tasks.data.activityHistoryOpen, true);
  assert.equal(tasks.data.activities[0].status, 'completed');
  assert.ok(tasks.data.activities[0].nodes.every(({ done, partnerDone }) => done && partnerDone));
  await tasks.startActivity(tap({}));
  const nextInvite = tasks.data.activeActivities[0];
  await select(profile, 1);
  await profile.decideTask(tap({ id: nextInvite.id, accept: 'false' }));
  await show(tasks);
  assert.equal(tasks.data.activities.find(({ id }) => id === nextInvite.id).status, 'declined');
  record.setEntryText({ detail: { value: '合成未保存日记' } });
  await select(profile, 2);
  await show(record);
  await show(today);
  await show(cards);
  assert.equal(record.data.entry.text, '');
  assert.deepEqual(today.data.entries, []);
  assert.deepEqual(cards.data.cards, []);
  assert.deepEqual(cards.data.ownCards, []);
  assert.equal(cards.data.cardListView, 'mine');

  const code = 'synthetic-recovery-code';
  const submit = { detail: { value: { password: 'synthetic local password' } } };
  profile.call = async (action, payload) => {
    assert.equal(action, 'account.rotateRecovery');
    assert.equal(payload.password, submit.detail.value.password);
    return { recoveryCode: code };
  };
  profile.toggleRecoveryRotation();
  await profile.rotateRecovery(submit);
  assert.equal(profile.data.rotatedRecoveryCode, code);
  definition.pageLifetimes.hide.call(profile);
  assert.equal(profile.data.rotatedRecoveryCode, code);
  assert.equal(profile.data.rotationOpen, true);
  profile.confirmRecoverySaved();
  assert.equal(profile.data.rotatedRecoveryCode, '');
});

test('blocking hides both public cards and does not transfer the right to unblock', () => {
  const { call, befriend } = fixture();
  befriend('A', 'B');
  const publish = (owner) => {
    const entry = call(owner, 'journal.createEntry', { date: DATE, weather: 'SUNNY' });
    const card = call(owner, 'weatherCard.save', {
      sourceId: entry.id,
      audience: 'PUBLIC',
      includeDate: true,
    });
    return call(owner, 'weatherCard.publish', { cardId: card.id, expectedVersion: 1 }).id;
  };
  const aCard = publish('A');
  const bCard = publish('B');
  call('A', 'activity.start', { templateId: 'route', friendId: 'B', deadline: NOW + 1000 });
  call('A', 'friend.block', { friendId: 'B' });
  assert.equal(call('A', 'activity.list')[0].status, 'ended');
  assert.deepEqual(call('B', 'friend.list'), []);
  assert.throws(() => call('B', 'friend.request', { friendId: 'A' }), { code: 'CONFLICT' });
  call('B', 'friend.block', { friendId: 'A' });
  assert.throws(() => call('B', 'friend.unblock', { friendId: 'A' }), { code: 'NOT_FOUND' });
  assert.equal(call('A', 'friend.list')[0].status, 'blocked');
  assert.throws(() => call('A', 'weatherCard.get', { cardId: bCard }), { code: 'NOT_FOUND' });
  assert.throws(() => call('B', 'weatherCard.get', { cardId: aCard }), { code: 'NOT_FOUND' });
  call('A', 'friend.unblock', { friendId: 'B' });
  assert.deepEqual(call('A', 'friend.list'), []);
  assert.deepEqual(call('B', 'friend.list'), []);
});

test('card versions follow source edits, place removal, and audience removals', () => {
  const { call, befriend } = fixture();
  befriend('A', 'B');
  const task = call('A', 'activity.start', { templateId: 'route', deadline: NOW + 1000 });
  const visit = { activityId: task.id, nodeId: 'a' };
  call('A', 'activity.checkIn', visit);
  const source = call('A', 'journal.createEntry', { date: DATE, weather: 'SUNNY', visit });
  const content = {
    sourceId: source.id,
    audience: 'FRIENDS_INCLUDE',
    friends: ['B'],
    includeWeather: true,
    includePlace: true,
  };
  assert.throws(() => call('A', 'weatherCard.save', { ...content, note: '私人短句' }), {
    code: 'INVALID_INPUT',
  });
  const card = call('A', 'weatherCard.save', content);
  const read = () => call('A', 'weatherCard.get', { cardId: card.id });
  const publish = () =>
    call('A', 'weatherCard.publish', { cardId: card.id, expectedVersion: read().version });
  publish();
  call('A', 'journal.updateEntry', {
    entryId: source.id,
    expectedVersion: 1,
    weather: 'RAINY',
    date: DATE,
  });
  assert.deepEqual([read().published, read().version, read().fields.weather], [true, 3, 'RAINY']);
  call('A', 'journal.unlinkVisit', { entryId: source.id, expectedVersion: 2 });
  assert.deepEqual(
    [read().published, read().version, read().fields],
    [true, 4, { weather: 'RAINY' }],
  );
  assert.equal(call('B', 'weatherCard.get', { cardId: card.id }).fields.weather, 'RAINY');
  call('B', 'friend.end', { friendId: 'A' });
  befriend('A', 'B');
  assert.deepEqual([read().published, read().version, read().friends], [false, 5, []]);
  assert.throws(() => call('B', 'weatherCard.get', { cardId: card.id }), { code: 'NOT_FOUND' });
  assert.throws(() => call('B', 'weatherCard.delete', { cardId: card.id, expectedVersion: 5 }), {
    code: 'NOT_FOUND',
  });
  assert.throws(() => call('A', 'weatherCard.delete', { cardId: card.id, expectedVersion: 4 }), {
    code: 'CONFLICT',
  });
  call('A', 'weatherCard.delete', { cardId: card.id, expectedVersion: 5 });
  assert.equal(call('A', 'journal.listDay', { date: DATE }).length, 1);
});

test('single-account quotas enforce each ceiling and expired activities release slots', () => {
  let now = NOW;
  const service = createExpansionWorkspace({
    clock: () => now,
    canCheckIn: () => true,
    templates: [TEMPLATE],
  });
  for (let i = 0; i < 22; i += 1) {
    service.addProfile('actor-' + i, '测试资料');
  }
  let sequence = 0;
  const call = (action, payload, self = 'actor-0') =>
    service.dispatch(self, { action, payload, requestId: 'test-quota-' + ++sequence });
  const journal = { date: DATE, weather: 'SUNNY', cardAudience: 'SELF' };
  const entry = call('journal.createEntry', journal);
  for (let i = 1; i < 20; i += 1) {
    call('journal.createEntry', journal);
  }
  assert.throws(() => call('journal.createEntry', journal), { code: 'FORBIDDEN' });
  for (let offset = 1; offset < 15; offset += 1) {
    const date = new Date(NOW - offset * 86400000).toISOString().slice(0, 10);
    for (let i = 0; i < 20; i += 1) {
      call('journal.createEntry', { ...journal, date });
    }
  }
  assert.throws(() => call('journal.createEntry', { ...journal, date: '2026-11-08' }), {
    code: 'FORBIDDEN',
  });
  call('journal.createEntry', journal, 'actor-1');
  assert.equal(call('weatherCard.list').length, 300);
  const updated = call('journal.updateEntry', {
    ...journal,
    weather: 'RAINY',
    entryId: entry.id,
    expectedVersion: 1,
  });
  assert.equal(updated.card.id, entry.card.id);
  assert.equal(call('weatherCard.list').length, 300);
  const card = { sourceId: entry.id, audience: 'SELF', includeDate: true };
  assert.throws(() => call('weatherCard.save', card), { code: 'FORBIDDEN' });
  const activity = { templateId: TEMPLATE.id, deadline: NOW + 10000 };
  for (let i = 0; i < 10; i += 1) {
    assert.ok(call('activity.start', activity).deadline - NOW >= 21600000);
  }
  assert.throws(() => call('activity.start', activity), { code: 'FORBIDDEN' });
  now += 21600000;
  assert.ok(
    service.snapshot().collaboration.activities.every(([, row]) => row.status === 'expired'),
  );
  assert.ok(call('activity.start', { ...activity, deadline: now + 10000 }));
  for (let i = 1; i <= 20; i += 1) {
    call('friend.request', { friendId: 'actor-' + i });
  }
  assert.throws(() => call('friend.request', { friendId: 'actor-21' }), { code: 'FORBIDDEN' });
});

test('calendar uses saved time, with day counts, month filtering, and deletion fallback', () => {
  const { call, advance } = fixture();
  call('A', 'journal.createEntry', { date: DATE, weather: 'SUNNY' });
  call('A', 'journal.createEntry', { date: '2026-11-30', weather: 'CUSTOM', weatherName: '晨雾' });
  advance(1000);
  const newest = call('A', 'journal.createEntry', { date: DATE, weather: 'RAINY' });
  assert.deepEqual(call('A', 'journal.days', { month: '2026-12' }), [
    { date: DATE, weather: 'RAINY', count: 2, distribution: { SUNNY: 1, RAINY: 1 } },
  ]);
  assert.equal(call('A', 'journal.days', { month: '2026-11' })[0].weatherName, '晨雾');
  call('A', 'journal.deleteEntry', { entryId: newest.id, expectedVersion: 1 });
  assert.equal(call('A', 'journal.days', { month: '2026-12' })[0].weather, 'SUNNY');
});

test('declined requests cool down, reciprocal requests connect, and profiles use preset values', () => {
  const { call, advance } = fixture();
  call('A', 'friend.request', { friendId: 'B' });
  call('B', 'friend.decide', { friendId: 'A', accept: false });
  assert.deepEqual(call('A', 'friend.results'), [
    { id: 'B', name: '合成账号 B', status: 'declined' },
  ]);
  assert.deepEqual(call('B', 'friend.results'), []);
  assert.deepEqual(call('C', 'friend.results'), []);
  assert.throws(() => call('A', 'friend.request', { friendId: 'B' }), { code: 'CONFLICT' });
  advance(7 * 86400000);
  assert.deepEqual(call('A', 'friend.results'), []);
  call('A', 'friend.request', { friendId: 'B' });
  assert.equal(call('B', 'friend.request', { friendId: 'A' })[0].status, 'accepted');
  assert.throws(() => call('A', 'profile.update', { nicknameKey: '自填昵称' }), {
    code: 'INVALID_INPUT',
  });
  assert.throws(() => call('A', 'profile.update', { avatarWeather: 'not-an-icon' }), {
    code: 'INVALID_INPUT',
  });
  call('A', 'profile.update', { nicknameKey: '晴空旅人', avatarWeather: 'SUNNY' });
  const exported = call('B', 'account.export');
  assert.deepEqual(exported.friends, [{ name: '晴空旅人', status: 'accepted', incoming: true }]);
  assert.equal(call('A', 'account.export').profile.avatarWeather, 'SUNNY');
});

test('writing a diary applies all four audiences and shares structured fields only', () => {
  const { call, befriend } = fixture();
  befriend('A', 'B');
  befriend('A', 'C');
  call('A', 'profile.saveTag', { kind: 'journal', name: '本人的自定义标签' });
  const input = {
    date: DATE,
    weather: 'SUNNY',
    text: '只能本人读取的合成日记',
    tags: ['custom:本人的自定义标签'],
  };
  for (const [audience, friends, viewers] of [
    ['SELF', [], []],
    ['FRIENDS_ALL', [], ['B', 'C']],
    ['FRIENDS_INCLUDE', ['B'], ['B']],
    ['FRIENDS_EXCLUDE', ['B'], ['C']],
  ]) {
    const saved = call('A', 'journal.createEntry', {
      ...input,
      cardAudience: audience,
      cardFriends: friends,
    });
    assert.deepEqual(saved.card, {
      id: saved.card.id,
      audience,
      friends,
      published: audience !== 'SELF',
      version: 1,
    });
    assert.deepEqual(call('A', 'journal.listDay', { date: DATE }).at(-1).card, saved.card);
    const cardId = saved.card.id;
    assert.deepEqual(call('A', 'weatherCard.get', { cardId }).fields, {
      weather: 'SUNNY',
      date: DATE,
    });
    for (const viewer of ['B', 'C', 'D']) {
      if (viewers.includes(viewer)) {
        const card = call(viewer, 'weatherCard.get', { cardId });
        assert.deepEqual(card.fields, { weather: 'SUNNY', date: DATE });
        assert.doesNotMatch(JSON.stringify(card), /text|tags|只能本人读取|本人的自定义标签/);
        assert.ok(call(viewer, 'weatherCard.list').some(({ id }) => id === cardId));
      } else {
        assert.throws(() => call(viewer, 'weatherCard.get', { cardId }), { code: 'NOT_FOUND' });
      }
    }
  }
  for (const invalid of [
    { cardAudience: 'PUBLIC' },
    { cardAudience: 'FRIENDS_INCLUDE', cardFriends: [] },
    { cardAudience: 'FRIENDS_EXCLUDE', cardFriends: ['D'] },
    { cardFriends: ['B'] },
  ]) {
    assert.throws(() => call('A', 'journal.createEntry', { ...input, ...invalid }), {
      code: 'INVALID_INPUT',
    });
  }
  assert.equal(call('A', 'journal.listDay', { date: DATE }).length, 4);
  assert.equal(call('A', 'weatherCard.list').length, 4);
});

test('editing a quick note can attach a card, sync a visit and withdraw it by changing visibility', () => {
  const { call, befriend } = fixture();
  befriend('A', 'B');
  const input = { date: DATE, weather: 'SUNNY' };
  let entry = call('A', 'journal.createEntry', input);
  const edit = (fields) =>
    call('A', 'journal.updateEntry', {
      ...input,
      entryId: entry.id,
      expectedVersion: entry.version,
      ...fields,
    });
  assert.equal(entry.card, undefined);
  entry = edit({ cardAudience: 'SELF', text: '编辑后的私密正文' });
  let { id: cardId } = entry.card;
  entry = edit({ cardAudience: 'FRIENDS_ALL', weather: 'RAINY' });
  assert.equal(entry.card.id, cardId);
  assert.equal(entry.card.version, 2);
  assert.equal(call('B', 'weatherCard.get', { cardId }).fields.weather, 'RAINY');
  const task = call('A', 'activity.start', { templateId: 'route', deadline: NOW + 1000 });
  const visit = { activityId: task.id, nodeId: 'a' };
  call('A', 'activity.checkIn', visit);
  entry = call('A', 'journal.linkVisit', {
    ...visit,
    entryId: entry.id,
    expectedVersion: entry.version,
  });
  assert.equal(entry.card.version, 3);
  assert.deepEqual(call('B', 'weatherCard.get', { cardId }).fields, {
    weather: 'RAINY',
    date: DATE,
    place: '合成点位',
  });
  entry = call('A', 'journal.unlinkVisit', { entryId: entry.id, expectedVersion: entry.version });
  assert.equal(entry.card.version, 4);
  assert.deepEqual(call('B', 'weatherCard.get', { cardId }).fields, {
    weather: 'RAINY',
    date: DATE,
  });
  entry = edit({ cardAudience: 'SELF' });
  assert.equal(entry.card.id, cardId);
  assert.equal(entry.card.version, 5);
  assert.equal(entry.card.published, false);
  assert.throws(() => call('B', 'weatherCard.get', { cardId }), { code: 'NOT_FOUND' });
  call('A', 'weatherCard.delete', { cardId, expectedVersion: entry.card.version });
  assert.equal(call('A', 'journal.listDay', { date: DATE })[0].card, undefined);
  entry = edit({ cardAudience: 'SELF' });
  assert.notEqual(entry.card.id, cardId);
  cardId = entry.card.id;
  call('A', 'journal.deleteEntry', { entryId: entry.id, expectedVersion: entry.version });
  assert.throws(() => call('A', 'weatherCard.get', { cardId }), { code: 'NOT_FOUND' });
});

test('synchronizing a legacy journal keeps card IDs and private notes while withdrawing duplicate shares', () => {
  const { call, befriend } = fixture();
  befriend('A', 'B');
  const source = call('A', 'journal.createEntry', { date: DATE, weather: 'SUNNY' });
  const first = call('A', 'weatherCard.save', {
    sourceId: source.id,
    audience: 'PUBLIC',
    includeDate: true,
  });
  call('A', 'weatherCard.publish', { cardId: first.id, expectedVersion: first.version });
  const latest = call('A', 'weatherCard.save', {
    sourceId: source.id,
    audience: 'SELF',
    includeDate: true,
    note: '历史私人短句',
  });
  assert.equal(call('B', 'weatherCard.get', { cardId: first.id }).fields.date, DATE);
  const edited = call('A', 'journal.updateEntry', {
    date: DATE,
    weather: 'RAINY',
    entryId: source.id,
    expectedVersion: source.version,
    cardAudience: 'FRIENDS_ALL',
  });
  assert.equal(edited.card.id, latest.id);
  assert.equal(call('A', 'weatherCard.get', { cardId: first.id }).withdrawn, true);
  assert.throws(() => call('B', 'weatherCard.get', { cardId: first.id }), { code: 'NOT_FOUND' });
  assert.deepEqual(call('B', 'weatherCard.get', { cardId: latest.id }).fields, {
    weather: 'RAINY',
    date: DATE,
  });
  assert.equal(
    call('A', 'account.export').cards.find(({ id }) => id === latest.id).fields.note,
    '历史私人短句',
  );
});
