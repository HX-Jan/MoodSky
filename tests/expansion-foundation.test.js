const test = require('node:test');
const assert = require('node:assert/strict');
const { createExpansionWorkspace } = require('../miniprogram/shared/expansion-workspace');
const { getPreview } = require('../miniprogram/modules/expansion/preview');
const { expansionPreviewReady } = require('../miniprogram/modules/system/capabilities');
const { createExpansionCandidate } = require('../cloudfunctions/moodsky/expansion/candidate');

const NOW = Date.parse('2026-12-01T11:00:00+08:00');
const DATE = '2026-12-01';
const TEMPLATE = {
  id: 'route',
  title: '合成路线',
  nodes: [{ id: 'a', name: '合成点位' }],
};

function fixture({ allowExternalCard = () => true, canCheckIn = () => true } = {}) {
  let now = NOW;
  let seq = 0;
  const app = createExpansionWorkspace({
    clock: () => now,
    templates: [TEMPLATE],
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
  assert.deepEqual(call('A', 'journal.days'), [{ date: DATE, weather: 'RAINY', count: 2 }]);
  assert.throws(
    () => call('B', 'journal.deleteEntry', { entryId: second.id, expectedVersion: 1 }),
    { code: 'NOT_FOUND' },
  );
  call('A', 'journal.deleteEntry', { entryId: second.id, expectedVersion: 1 });
  assert.deepEqual(call('A', 'journal.days'), [{ date: DATE, weather: 'SUNNY', count: 1 }]);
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

test('the preview stays closed for production and keeps synthetic actors isolated when enabled', () => {
  assert.equal(expansionPreviewReady({ cloudEnabled: false }), false);
  assert.equal(getPreview({ expansionPreview: true, cloudEnabled: true }), null);
  assert.equal(
    getPreview({ expansionPreview: true, cloudEnabled: false, releaseProfile: 'production' }),
    null,
  );
  const preview = getPreview({ expansionPreview: true, cloudEnabled: false });
  const date = preview.today();
  assert.equal(preview.call(null, 'campus.browse').length, 4);
  const [a, b] = preview.profiles;
  preview.call(a.id, 'journal.createEntry', { date, weather: 'SUNNY' });
  assert.equal(preview.call(a.id, 'journal.listDay', { date }).length, 1);
  assert.deepEqual(preview.call(b.id, 'journal.listDay', { date }), []);
});

test('the native expansion page can accept an invitation, check in and create a weather-card draft', (t) => {
  const configPath = require.resolve('../miniprogram/config/environment.local');
  const pagePath = require.resolve('../miniprogram/subpackages/expansion/index.js');
  const previousConfig = require.cache[configPath];
  const previousPage = globalThis.Page;
  t.after(() => {
    if (previousConfig) {
      require.cache[configPath] = previousConfig;
    } else {
      delete require.cache[configPath];
    }
    globalThis.Page = previousPage;
    delete require.cache[pagePath];
  });
  require.cache[configPath] = {
    loaded: true,
    exports: { expansionPreview: true, cloudEnabled: false },
  };
  let definition;
  globalThis.Page = (page) => {
    definition = page;
  };
  require(pagePath);
  const page = {
    ...definition,
    data: JSON.parse(JSON.stringify(definition.data)),
    setData(patch) {
      for (const [key, value] of Object.entries(patch)) {
        const parts = key.split('.');
        const field = parts.pop();
        const bucket = parts.reduce((node, part) => node[part], this.data);
        bucket[field] = value;
      }
    },
  };
  const tap = (dataset) => ({ currentTarget: { dataset } });
  page.onLoad({ section: 'friends' });
  assert.equal(page.data.section, 'friends');
  page.selectActor(tap({ id: 'demo-a' }));
  page.sendFriendRequest(tap({ id: 'demo-b' }));
  page.selectActor(tap({ id: 'demo-b' }));
  page.decideFriendRequest(tap({ id: 'demo-a', accept: true }));
  page.selectActor(tap({ id: 'demo-a' }));
  page.startActivity(tap({}));
  const task = page.data.activities.find(({ status }) => status === 'pending');
  assert.ok(task, page.data.message);
  page.selectActor(tap({ id: 'demo-b' }));
  page.decideTask(tap({ id: task.id, accept: true }));
  const accepted = page.data.activities.find(({ id }) => id === task.id);
  const node = accepted.nodes[0].id;
  page.checkIn(tap({ activity: task.id, node }));
  const checked = page.data.activities.find(({ id }) => id === task.id).nodes[0];
  assert.equal(checked.done, true);
  page.noteVisit(tap({ activity: task.id, node, date: checked.checkedInDate }));
  page.selectWeather(tap({ id: 'SUNNY' }));
  page.saveEntry();
  assert.equal(page.data.entry.weather, '');
  const linked = page.data.entries.find(({ visit }) => !!visit);
  assert.ok(linked, page.data.message);
  page.makeCard(tap({ id: linked.id }));
  page.setCardField({ ...tap({ field: 'note' }), detail: { value: '合成短句' } });
  page.makeCard(tap({ id: linked.id }));
  assert.equal(page.data.card.note, '');
  page.previewCard();
  assert.equal(page.data.cardPreview.audienceLabel, '仅自己');
  page.saveCard();
  assert.ok(page.data.cards.some((item) => item.mine && item.audience === 'SELF'));
  page.setEntryText({ detail: { value: '合成未保存日记' } });
  page.selectActor(tap({ id: 'demo-c' }));
  assert.equal(page.data.entry.text, '');
  assert.deepEqual(page.data.entries, []);
  assert.deepEqual(page.data.cards, []);
});
