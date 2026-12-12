const test = require('node:test');
const assert = require('node:assert/strict');
const { databaseFixture } = require('./helpers/w2-database');
const { createProductionEntry } = require('../cloudfunctions/moodsky/production');
const { APP_ID, ENV_ID } = require('../cloudfunctions/moodsky/production/config');
const { createExpansionEntry } = require('../cloudfunctions/moodsky/expansion/entry');
const { API_VERSION } = require('../miniprogram/shared/constants');
const { createExpansionApi } = require('../miniprogram/services/expansion-api');

const clock = () => new Date('2026-12-01T04:00:00.000Z');
const date = '2026-12-01';
const password = 'local synthetic password only';
const fixture = () => databaseFixture();

test('independent accounts and business data survive every fresh production handler', async () => {
  const { db, inspect, put } = fixture();
  const config = {
    cloudFunctionName: 'moodsky-release',
    cloudEnvId: ENV_ID,
    requestTimeoutMs: 5000,
  };
  let dropped = false;
  let droppedPublication = false;
  const reviews = [];
  const diarySaveRequests = [];
  const makeDevice = (openid, overrides = {}) =>
    createExpansionApi(
      {
        cloud: {
          async callFunction({ name, data, config: target }) {
            assert.equal(name, 'moodsky-release');
            assert.equal(target.env, ENV_ID);
            const handle = createProductionEntry({
              readConfig: () => ({
                campusCheckinWritesPaused: false,
                identityKey: 'synthetic identity key for test only',
              }),
              readIdentity: () => ({
                identityFromCurrentInvocation: true,
                APPID: APP_ID,
                ENV: ENV_ID,
                SOURCE: 'wx_client',
                OPENID: openid,
              }),
              openDatabase: () => db,
              now: clock,
              expansionEnabled: true,
              expansionSharingEnabled: true,
              checkExpansionText(input) {
                reviews.push(input);
                return {
                  errCode: 0,
                  result: { suggest: input.content.includes('需复核') ? 'review' : 'pass' },
                };
              },
              ...overrides,
            });
            const result = await handle(data);
            if (data.expansionAction === 'journal.createEntry' && data.payload.cardAudience) {
              diarySaveRequests.push(data.requestId);
              if (!dropped) {
                dropped = true;
                throw new Error('simulate lost reply after commit');
              }
            }
            if (
              data.expansionAction === 'campus.publishPlace' &&
              result.ok &&
              !droppedPublication
            ) {
              droppedPublication = true;
              throw new Error('simulate lost publication acknowledgement');
            }
            return { result };
          },
        },
      },
      config,
    );
  const a = makeDevice('synthetic-wx-A');
  const b = makeDevice('synthetic-wx-B');
  const guest = makeDevice('synthetic-wx-A');
  const secondDevice = makeDevice('different-synthetic-wx');
  const unauthorised = makeDevice('synthetic-wx-A', { expansionEnabled: false });
  await assert.rejects(unauthorised.call('campus.browse'), { code: 'NOT_IMPLEMENTED' });
  await assert.rejects(guest.call('account.me'), { code: 'UNAUTHENTICATED' });

  async function credentials(device, action, username, fields = {}) {
    return device.call(action, { username, password, ...fields }, { credentials: true });
  }
  await assert.rejects(credentials(unauthorised, 'auth.register', 'synthetic_a'), {
    code: 'NOT_IMPLEMENTED',
  });
  const registration = await credentials(a, 'auth.register', 'synthetic_a');
  a.accept(registration);
  b.accept(await credentials(b, 'auth.register', 'synthetic_b'));
  secondDevice.accept(await credentials(secondDevice, 'auth.login', 'SYnThetic_A'));
  const aProfile = await a.call('account.me');
  const bProfile = await b.call('account.me');
  assert.equal(aProfile.username, 'synthetic_a');
  assert.equal((await secondDevice.call('account.me')).id, aProfile.id);
  assert.deepEqual(await a.call('friend.lookup', { code: bProfile.friendCode }), {
    id: bProfile.id,
    name: bProfile.name,
  });
  await a.call('friend.request', { friendId: bProfile.id });
  await b.call('friend.decide', { friendId: aProfile.id, accept: true });
  assert.ok(!('friendCode' in (await a.call('friend.list'))[0]));
  assert.deepEqual(await a.call('friend.results'), [
    { id: bProfile.id, name: bProfile.name, status: 'accepted' },
  ]);
  assert.deepEqual(await b.call('friend.results'), []);
  await a.call('profile.saveTag', { kind: 'campus', name: '课后放松' });
  assert.deepEqual(await b.call('profile.tags'), { journal: [], campus: [] });
  const campusPlace = {
    place: '合成长椅',
    tags: ['阅读', '休息', '课后放松'],
    description: '适合午后翻几页书',
    tip: '下雨时座位会湿',
    duration: 65,
  };
  await assert.rejects(guest.call('campus.publications'), { code: 'UNAUTHENTICATED' });
  await assert.rejects(a.call('campus.publishPlace', { ...campusPlace, tags: ['不存在'] }), {
    code: 'INVALID_INPUT',
  });
  await assert.rejects(a.call('campus.publishPlace', { ...campusPlace, tip: '需复核' }), {
    code: 'INVALID_INPUT',
  });
  assert.deepEqual(await b.call('campus.publications'), { mine: [], recommendations: [] });
  await assert.rejects(a.call('campus.publishPlace', campusPlace), { code: 'INTERNAL_ERROR' });
  const published = await a.retry();
  assert.deepEqual(published, { action: 'campus.publishPlace', payload: campusPlace });
  const [visible] = (await b.call('campus.publications')).recommendations;
  assert.match(visible.id, /^mood-/);
  assert.deepEqual(visible, { id: visible.id, ...campusPlace });
  assert.equal((await a.call('campus.publications')).mine.length, 1);
  assert.deepEqual(
    reviews.slice(-2).map(({ content, scene }) => [content, scene]),
    [
      ['合成长椅\n适合午后翻几页书\n需复核\n课后放松', 3],
      ['合成长椅\n适合午后翻几页书\n下雨时座位会湿\n课后放松', 3],
    ],
  );
  await assert.rejects(b.call('campus.deletePublication', { id: visible.id }), {
    code: 'NOT_FOUND',
  });
  assert.deepEqual((await a.call('account.export')).campusPublications, [visible]);
  assert.deepEqual((await b.call('account.export')).campusPublications, []);
  const secondPlace = await a.call('campus.publishPlace', { ...campusPlace, place: '合成凉亭' });
  await a.call('campus.deletePublication', { id: secondPlace.id });
  assert.deepEqual((await b.call('campus.publications')).recommendations, [visible]);
  const sunshine = {
    _id: 'operator-sunshine',
    placeId: 'fzu-qishan-sunshine-garden',
    enabled: false,
  };
  const start = { templateId: 'route', deadline: clock().getTime() + 60000 };
  const solo = await a.call('activity.start', start);
  await a.call('activity.checkIn', { activityId: solo.id, nodeId: sunshine.placeId });
  put('places', sunshine);
  await assert.rejects(a.call('activity.start', start), { code: 'FORBIDDEN' });
  const personalHistory = (await a.call('activity.list')).find(({ id }) => id === solo.id);
  assert.equal(personalHistory.nodes[0].checkedInDate, date);
  assert.equal(personalHistory.nodes[0].available, false);
  const invitation = await a.call('activity.start', { ...start, friendId: bProfile.id });
  const [task] = await b.call('activity.list');
  assert.equal(task.id, invitation.id);
  assert.equal(task.status, 'pending');
  assert.deepEqual(
    task.nodes.map(({ name, available }) => [name, available]),
    [
      ['阳光园', false],
      ['望舒湖', true],
      ['福友阁', true],
    ],
  );
  const visit = { activityId: task.id, nodeId: task.nodes[0].id };
  await assert.rejects(a.call('activity.checkIn', visit), { code: 'CONFLICT' });
  await b.call('activity.decide', { activityId: task.id, accept: true });
  await assert.rejects(a.call('activity.checkIn', visit), { code: 'FORBIDDEN' });
  put('places', { ...sunshine, enabled: true });
  for (const { id: nodeId } of task.nodes) {
    await a.call('activity.checkIn', { activityId: task.id, nodeId });
  }
  const [partnerView] = await b.call('activity.list');
  assert.equal(partnerView.status, 'active');
  assert.deepEqual(
    partnerView.progress.find(({ self }) => !self).completedNodes,
    task.nodes.map(({ id }) => id),
  );
  assert.ok(partnerView.nodes.every(({ checkedInDate }) => checkedInDate === ''));
  for (const { id: nodeId } of task.nodes) {
    await b.call('activity.checkIn', { activityId: task.id, nodeId });
  }
  const completed = (await a.call('activity.list')).find(({ id }) => id === invitation.id);
  assert.equal(completed.status, 'completed');
  assert.ok(completed.progress.every(({ completedNodes }) => completedNodes.length === 3));

  await a.call('profile.saveTag', { kind: 'journal', name: '本人的合成日记标签' });
  const draft = {
    date,
    weather: 'SUNNY',
    text: '合成正文只供本人读取',
    tags: ['custom:本人的合成日记标签'],
    visit,
    cardAudience: 'FRIENDS_INCLUDE',
    cardFriends: [bProfile.id],
  };
  await assert.rejects(a.call('journal.createEntry', draft), { code: 'INTERNAL_ERROR' });
  const row = await a.call('journal.createEntry', draft);
  assert.equal(diarySaveRequests.length, 2);
  assert.equal(diarySaveRequests[0], diarySaveRequests[1]);
  const quick = await a.call('journal.createEntry', { date, weather: 'RAINY' });
  const [card] = await a.call('weatherCard.list');
  assert.equal(quick.card, undefined);
  assert.equal((await a.call('weatherCard.list')).length, 1);
  assert.equal(card.sourceId, row.id);
  assert.equal(card.version, 1);
  assert.equal((await secondDevice.call('journal.listDay', { date })).length, 2);
  assert.deepEqual(await b.call('journal.listDay', { date }), []);
  const draftCard = {
    sourceId: row.id,
    audience: 'FRIENDS_INCLUDE',
    friends: [bProfile.id],
    includeWeather: true,
  };
  const toB = await b.call('weatherCard.get', { cardId: card.id });
  assert.equal(typeof toB.fields.place, 'string');
  assert.deepEqual(toB.fields, { weather: 'SUNNY', date, place: toB.fields.place });
  assert.doesNotMatch(JSON.stringify(toB), /text|tags|合成正文只供本人读取|本人的合成日记标签/);
  const [visibleEntry] = (await a.call('journal.listDay', { date })).filter(
    ({ id }) => id === row.id,
  );
  assert.equal(visibleEntry.card.id, card.id);
  assert.ok(!('friends' in toB));
  await assert.rejects(guest.call('weatherCard.get', { cardId: card.id }), {
    code: 'UNAUTHENTICATED',
  });
  await a.call('friend.end', { friendId: bProfile.id });
  await assert.rejects(b.call('weatherCard.get', { cardId: card.id }), { code: 'NOT_FOUND' });
  await assert.rejects(
    a.call('weatherCard.save', {
      ...draftCard,
      audience: 'PUBLIC',
      note: '合成公开短句',
    }),
    { code: 'INVALID_INPUT' },
  );

  const state = JSON.parse(inspect()['expansion_pilot_state:workspace_v1'].body);
  assert.ok(!JSON.stringify(state).includes(password));
  assert.ok(!JSON.stringify(state).includes(registration.token));
  assert.ok(!JSON.stringify(state.workspace.receipts).includes(draft.text));
  assert.equal((await a.call('account.export')).entries.length, 2);
  await assert.rejects(guest.call('account.rotateRecovery', { password }), {
    code: 'UNAUTHENTICATED',
  });
  await assert.rejects(
    a.call('account.rotateRecovery', { password: 'incorrect synthetic password' }),
    {
      code: 'FORBIDDEN',
    },
  );
  const rotated = await a.call('account.rotateRecovery', { password });
  assert.notEqual(rotated.recoveryCode, registration.recoveryCode);
  assert.equal((await secondDevice.call('account.me')).id, aProfile.id);
  assert.ok(!JSON.stringify(inspect()).includes(rotated.recoveryCode));
  await assert.rejects(
    credentials(guest, 'auth.recover', 'synthetic_a', { recoveryCode: registration.recoveryCode }),
    { code: 'UNAUTHENTICATED' },
  );
  const replacement = 'replacement synthetic password';
  await credentials(guest, 'auth.recover', 'synthetic_a', {
    recoveryCode: rotated.recoveryCode,
    password: replacement,
  });
  await assert.rejects(secondDevice.call('account.me'), { code: 'UNAUTHENTICATED' });
  a.accept(await credentials(a, 'auth.login', 'synthetic_a', { password: replacement }));
  await a.call('account.close', { confirm: 'CLOSE', password: replacement });
  await assert.rejects(a.call('account.me'), { code: 'UNAUTHENTICATED' });
  await assert.rejects(b.call('weatherCard.get', { cardId: card.id }), { code: 'NOT_FOUND' });
  assert.equal((await b.call('activity.list')).length, 1);
  assert.deepEqual((await b.call('campus.publications')).recommendations, []);
  assert.ok(!JSON.stringify(inspect()).includes(campusPlace.description));
  assert.ok(!JSON.stringify(inspect()).includes('课后放松'));
  assert.ok(!JSON.stringify(inspect()).includes(draft.text));
});

test('campus pilot refreshes availability and preserves progress and original receipts', async () => {
  let failCatalogue = false;
  const { db, put, calls } = databaseFixture(
    {},
    {
      fail: ({ collection, operation }) =>
        failCatalogue && collection === 'places' && operation === 'query',
    },
  );
  let time = Date.parse('2026-12-01T23:55:00+08:00');
  const handle = createExpansionEntry({ db, clock: () => time });
  const paused = createExpansionEntry({ db, clock: () => time, writesPaused: true });
  const registration = await handle({
    apiVersion: API_VERSION,
    requestId: 'campus-register',
    expansionAction: 'auth.register',
    payload: { username: 'campus_test', password },
  });
  assert.equal(registration.ok, true);
  const token = registration.data.token;
  let sequence = 0;
  const call = (action, payload, requestId = 'campus-' + ++sequence, run = handle) =>
    run({
      apiVersion: API_VERSION,
      requestId,
      expansionAction: action,
      payload,
      expansionToken: token,
    });
  const browse = async (run) => {
    const response = await call('campus.browse', {}, undefined, run);
    assert.equal(response.ok, true);
    return response.data.find(({ id }) => id === 'route').nodes;
  };
  const [first, second, third] = await browse();
  assert.equal(first.available, true);
  assert.equal(second.available, true);
  assert.ok((await browse(paused)).every(({ available }) => !available));
  const setPlace = (node, enabled, id = 'operator-' + node.id) => {
    put('places', { _id: id, placeId: node.id, enabled });
  };
  const start = { templateId: 'route', deadline: time + 10 * 60000 };
  setPlace(second, false);
  assert.equal((await browse())[1].available, false);
  assert.equal((await call('activity.start', start)).error.code, 'FORBIDDEN');
  setPlace(second, true);
  const started = await call('activity.start', start);
  assert.equal(started.ok, true);
  const { id: activityId } = started.data;
  const firstVisit = { activityId, nodeId: first.id };
  const secondVisit = { activityId, nodeId: second.id };
  const original = await call('activity.checkIn', firstVisit, 'first-visit');
  assert.equal(original.ok, true);
  time += 6 * 60000;
  setPlace(first, false);
  setPlace(second, false);
  const list = async () => (await call('activity.list')).data[0];
  const history = await list();
  assert.deepEqual(
    history.nodes.map(({ available }) => available),
    [false, false, true],
  );
  assert.equal(history.nodes[0].checkedInDate, '2026-12-01');
  assert.equal((await call('activity.checkIn', secondVisit)).error.code, 'FORBIDDEN');
  failCatalogue = true;
  assert.deepEqual(await call('activity.checkIn', firstVisit, 'first-visit'), original);
  assert.equal((await call('activity.checkIn', secondVisit)).error.code, 'FORBIDDEN');
  failCatalogue = false;
  setPlace(second, true, 'duplicate-operator-row');
  assert.equal((await browse())[1].available, false);
  assert.equal((await call('activity.checkIn', secondVisit)).error.code, 'FORBIDDEN');
  await db.collection('places').doc('duplicate-operator-row').remove();
  setPlace(second, true);
  assert.equal((await browse())[1].available, true);
  assert.equal(
    (await call('activity.checkIn', secondVisit, undefined, paused)).error.code,
    'FORBIDDEN',
  );
  assert.equal((await call('activity.checkIn', secondVisit)).ok, true);
  assert.equal((await call('activity.checkIn', { activityId, nodeId: third.id })).ok, true);
  assert.equal((await list()).status, 'completed');
  assert.equal((await list()).nodes[1].checkedInDate, '2026-12-02');
  assert.ok(
    calls.some(
      ({ collection, operation, id, transactional }) =>
        collection === 'places' &&
        operation === 'get' &&
        id === 'operator-' + second.id &&
        transactional,
    ),
  );
});

const stateId = 'workspace_v1';
const stateCollection = 'expansion_pilot_state';

function localPilot(db, clockMs = () => clock().getTime(), allowExternalCards = true) {
  let sequence = 0;
  return (action, payload, token, callerDigest) =>
    createExpansionEntry({
      db,
      clock: clockMs,
      allowExternalCards,
      callerDigest,
    })({
      apiVersion: API_VERSION,
      requestId: 'regression-' + ++sequence,
      expansionAction: action,
      payload,
      expansionToken: token,
    });
}

test('failed credentials are limited by caller and username without charging successful logins', async () => {
  const { db, inspect } = fixture();
  const call = localPilot(db);
  const credentials = { username: 'test_person', password };
  assert.equal((await call('auth.register', credentials)).ok, true);
  const other = { username: 'another_person', password };
  assert.equal((await call('auth.register', other)).ok, true);
  for (let i = 0; i < 30; i += 1) {
    const wrong = { username: 'local_missing_' + Math.floor(i / 7), password };
    assert.equal(
      (await call('auth.login', wrong, undefined, 'synthetic-caller-one')).error.code,
      'UNAUTHENTICATED',
    );
  }
  assert.equal(
    (await call('auth.login', credentials, undefined, 'synthetic-caller-one')).error.code,
    'FORBIDDEN',
  );
  assert.equal((await call('auth.login', credentials, undefined, 'synthetic-caller-two')).ok, true);
  const bad = { ...credentials, password: 'wrong synthetic password' };
  assert.equal(
    (await call('auth.login', bad, undefined, 'synthetic-caller-two')).error.code,
    'UNAUTHENTICATED',
  );
  assert.equal((await call('auth.login', credentials, undefined, 'synthetic-caller-two')).ok, true);
  for (let i = 0; i < 8; i += 1) {
    assert.equal(
      (
        await call(
          'auth.login',
          { ...bad, username: 'TEST_PERSON' },
          undefined,
          'synthetic-caller-two',
        )
      ).error.code,
      'UNAUTHENTICATED',
    );
  }
  assert.equal(
    (await call('auth.login', credentials, undefined, 'synthetic-caller-three')).error.code,
    'FORBIDDEN',
  );
  assert.equal((await call('auth.login', other, undefined, 'synthetic-caller-three')).ok, true);
  const attempts = new Map(JSON.parse(inspect()[stateCollection + ':' + stateId].body).attempts);
  assert.equal(attempts.get('global').count, 39);
  assert.equal(attempts.get('username:test_person').count, 8);
  assert.equal(attempts.has('username:another_person'), false);
});

test('concurrent credentials compare the committed state and close retries clean other profiles references', async () => {
  const { db, inspect } = fixture();
  const call = localPilot(db);
  const credentials = { username: 'change_person', password };
  const [initial, duplicate] = await Promise.all([
    call('auth.register', credentials),
    call('auth.register', credentials),
  ]);
  const first = [initial, duplicate].find(({ ok }) => ok).data;
  assert.equal([initial, duplicate].find(({ ok }) => !ok).error.code, 'CONFLICT');
  const second = (await call('auth.login', credentials)).data;
  const other = (await call('auth.register', { username: 'other_friend', password })).data;
  await call('friend.request', { friendId: other.accountId }, first.token);
  await call('friend.request', { friendId: first.accountId }, other.token);
  const entry = (await call('journal.createEntry', { date, weather: 'SUNNY' }, other.token)).data;
  const card = (
    await call(
      'weatherCard.save',
      {
        sourceId: entry.id,
        audience: 'FRIENDS_INCLUDE',
        friends: [first.accountId],
        includeDate: true,
      },
      other.token,
    )
  ).data;
  await call('weatherCard.publish', { cardId: card.id, expectedVersion: 1 }, other.token);
  const { data: profile } = await call('account.me', {}, first.token);
  await call('account.rotateFriendCode', {}, first.token);
  assert.equal(
    (await call('friend.lookup', { code: profile.friendCode }, other.token)).error.code,
    'NOT_FOUND',
  );
  const replacement = 'a different synthetic password';
  assert.equal(
    (
      await call(
        'account.changePassword',
        { password: replacement, newPassword: replacement },
        first.token,
      )
    ).error.code,
    'FORBIDDEN',
  );
  assert.equal(
    (await call('account.changePassword', { password, newPassword: replacement }, first.token)).ok,
    true,
  );
  assert.equal((await call('account.me', {}, second.token)).error.code, 'UNAUTHENTICATED');
  assert.equal((await call('account.me', {}, first.token)).ok, true);
  const closure = { confirm: 'CLOSE', password: replacement };
  const results = await Promise.all([
    call('account.close', closure, first.token),
    call('account.close', closure, first.token),
  ]);
  for (const outcome of results) {
    assert.deepEqual(outcome.data, { closed: true });
  }
  const exported = (await call('account.export', {}, other.token)).data;
  assert.deepEqual(exported.friends, []);
  assert.deepEqual(
    [exported.cards[0].friends, exported.cards[0].published, exported.cards[0].version],
    [[], false, 3],
  );
  const state = JSON.parse(inspect()[stateCollection + ':' + stateId].body);
  assert.equal(state.closedTokens.length, 1);
  assert.ok(!JSON.stringify(state).includes(first.token));
});

test('capacity reserves login space and lets shrinking writes through legacy-size documents', async () => {
  const { db, inspect, put } = fixture();
  const call = localPilot(db);
  const credentials = { username: 'capacity_case', password };
  const { data: auth } = await call('auth.register', credentials);
  const { token } = auth;
  const { data: entry } = await call('journal.createEntry', { date, weather: 'SUNNY' }, token);
  const { data: card } = await call(
    'weatherCard.save',
    { sourceId: entry.id, audience: 'SELF', includeDate: true },
    token,
  );
  const setSize = (bytes) => {
    const state = JSON.parse(inspect()[stateCollection + ':' + stateId].body);
    state.workspace.profiles[0][1].fixturePadding = '';
    state.workspace.profiles[0][1].fixturePadding = 'x'.repeat(
      bytes - Buffer.byteLength(JSON.stringify(state)),
    );
    put(stateCollection, { _id: stateId, schema: 1, body: JSON.stringify(state) });
  };
  setSize(768 * 1024 - 1500);
  const refused = await call(
    'journal.createEntry',
    { date, weather: 'SUNNY', cardAudience: 'SELF' },
    token,
  );
  assert.equal(refused.error.code, 'FORBIDDEN');
  assert.equal((await call('journal.listDay', { date }, token)).data.length, 1);
  assert.equal((await call('weatherCard.list', {}, token)).data.length, 1);
  const { data: login } = await call('auth.login', credentials);
  assert.ok(login.token);
  setSize(768 * 1024);
  const { data: atLimit } = await call('auth.login', credentials);
  assert.ok(atLimit.token);
  const cleanupToken = atLimit.token;
  setSize(768 * 1024 + 100);
  assert.equal(
    (await call('weatherCard.delete', { cardId: card.id, expectedVersion: 1 }, cleanupToken)).ok,
    true,
  );
  assert.equal(
    (await call('journal.deleteEntry', { entryId: entry.id, expectedVersion: 1 }, cleanupToken)).ok,
    true,
  );
  assert.equal((await call('auth.logout', {}, login.token)).ok, true);
  assert.equal(
    (await call('account.close', { confirm: 'CLOSE', password }, cleanupToken)).ok,
    true,
  );
});

test('cold storage restores an original mutation and keeps account and environment caches isolated', async () => {
  const { db } = fixture();
  const call = localPilot(db);
  const { data: auth } = await call('auth.register', { username: 'client_storage', password });
  const { data: other } = await call('auth.register', { username: 'client_other', password });
  const storage = new Map();
  const loseReplyFor = new Set(['journal.createEntry', 'account.close']);
  const platform = {
    getStorageSync: (key) => storage.get(key),
    setStorageSync: (key, value) => storage.set(key, globalThis.structuredClone(value)),
    removeStorageSync: (key) => storage.delete(key),
    cloud: {
      async callFunction({ data }) {
        const result = await createExpansionEntry({ db, clock: () => clock().getTime() })(data);
        if (loseReplyFor.delete(data.expansionAction)) {
          throw new Error('response lost');
        }
        return { result };
      },
    },
  };
  const config = { cloudFunctionName: 'test-function', cloudEnvId: 'test-a' };
  const first = createExpansionApi(platform, config);
  first.accept(auth);
  await assert.rejects(first.call('journal.createEntry', { date, weather: 'SUNNY' }), {
    code: 'INTERNAL_ERROR',
  });
  const restart = createExpansionApi(platform, config);
  assert.equal(restart.capture().id, auth.accountId);
  assert.equal(restart.hasPending(), true);
  assert.equal(
    createExpansionApi(platform, { ...config, cloudEnvId: 'test-b' }).capture(),
    undefined,
  );
  await restart.retry();
  assert.equal((await restart.call('journal.listDay', { date })).length, 1);
  restart.accept(other);
  assert.equal(restart.hasPending(), false);
  assert.equal((await restart.call('journal.listDay', { date })).length, 0);
  await call('auth.logout', {}, other.token);
  await assert.rejects(restart.call('account.me'), { code: 'UNAUTHENTICATED' });
  assert.equal(createExpansionApi(platform, config).capture(), undefined);
  const { data: fresh } = await call('auth.login', { username: 'client_storage', password });
  restart.accept(fresh);
  const { gardenKey } = require('../miniprogram/modules/garden/storage-key');
  const currentGarden = gardenKey(config, 'workspace', fresh.accountId);
  const otherGarden = gardenKey(config, 'workspace', other.accountId);
  storage.set(currentGarden, { dew: 3 });
  storage.set(otherGarden, { dew: 6 });
  const close = { confirm: 'CLOSE', password };
  await assert.rejects(restart.call('account.close', close), { code: 'INTERNAL_ERROR' });
  assert.equal(restart.capture().id, fresh.accountId);
  assert.ok(storage.has(currentGarden));
  assert.deepEqual(await restart.call('account.close', close), { closed: true });
  assert.equal(storage.has(currentGarden), false);
  assert.deepEqual(storage.get(otherGarden), { dew: 6 });
  assert.equal(createExpansionApi(platform, config).capture(), undefined);
});

function clientWithReplies(reply) {
  const requests = [];
  const storage = new Map();
  const config = { cloudFunctionName: 'test-function', cloudEnvId: 'test-a' };
  const platform = {
    getStorageSync: (key) => storage.get(key),
    setStorageSync: (key, value) => storage.set(key, globalThis.structuredClone(value)),
    removeStorageSync: (key) => storage.delete(key),
    cloud: {
      async callFunction({ data }) {
        requests.push(data);
        return {
          result: { apiVersion: API_VERSION, requestId: data.requestId, ...reply(requests.length) },
        };
      },
    },
  };
  const auth = { accountId: 'a'.repeat(48), token: 'b'.repeat(48), expiresIn: 1000 };
  const client = createExpansionApi(platform, config);
  client.accept(auth);
  return { client, auth, requests, restart: () => createExpansionApi(platform, config) };
}

test('reauthentication restores a pending mutation and retries its original request', async () => {
  const { client, auth, requests, restart } = clientWithReplies((attempt) => {
    if (attempt === 1) {
      throw new Error('response lost');
    }
    if (attempt === 2) {
      return { ok: false, error: { code: 'UNAUTHENTICATED' } };
    }
    return { ok: true, data: { saved: true } };
  });
  const payload = { date, weather: 'SUNNY' };
  await assert.rejects(client.call('journal.createEntry', payload), { code: 'INTERNAL_ERROR' });
  await assert.rejects(client.retry(), { code: 'UNAUTHENTICATED' });
  assert.equal(client.capture(), undefined);

  const signedIn = restart();
  signedIn.accept({ ...auth, token: 'c'.repeat(48) });
  assert.equal(signedIn.hasPending(), true);
  assert.deepEqual(await signedIn.retry(), { action: 'journal.createEntry', payload });
  assert.equal(signedIn.hasPending(), false);
  assert.equal(requests[1].requestId, requests[0].requestId);
  assert.deepEqual(requests[2], { ...requests[0], expansionToken: 'c'.repeat(48) });
});

for (const reenterPassword of [false, true]) {
  test(`expired closure clears its pending marker after ${reenterPassword ? 'password retry' : 'receipt check'}`, async (t) => {
    t.mock.timers.enable({ apis: ['Date'], now: clock() });
    const { client, auth, requests, restart } = clientWithReplies((attempt) => {
      if (attempt === 1) {
        throw new Error('closure did not complete in time');
      }
      if (attempt === 2) {
        return { ok: false, error: { code: 'UNAUTHENTICATED' } };
      }
      return { ok: true, data: { closed: true } };
    });
    const close = { confirm: 'CLOSE', password };
    await assert.rejects(client.call('account.close', close), { code: 'INTERNAL_ERROR' });
    t.mock.timers.tick(auth.expiresIn);
    const expired = restart();
    assert.equal(expired.capture(), undefined);
    assert.equal(expired.hasPending(), true);
    const retry = reenterPassword ? expired.call('account.close', close) : expired.retry();
    await assert.rejects(retry, { code: 'UNAUTHENTICATED' });
    assert.equal(requests[1].requestId, requests[0].requestId);
    assert.equal(requests[1].expansionToken, auth.token);
    assert.deepEqual(requests[1].payload, reenterPassword ? close : { confirm: 'CLOSE' });
    assert.equal(restart().hasPending(), false);
    assert.equal(await expired.retry(), null);

    expired.accept({ ...auth, token: 'c'.repeat(48) });
    assert.deepEqual(await expired.call('account.close', close), { closed: true });
    assert.notEqual(requests[2].requestId, requests[0].requestId);
  });
}

test('flexible account names and eight-character passwords work through the credential lifecycle', async () => {
  const { db, inspect } = fixture();
  const call = localPilot(db);
  const username = '测'.repeat(30) + '+A#! 👋';
  const shortPassword = 'a1!?字😊z';
  const password = shortPassword + '#';
  const credentials = { username, password };

  assert.equal(
    (await call('auth.register', { ...credentials, username: '  ' })).error.code,
    'INVALID_INPUT',
  );
  assert.equal(
    (await call('auth.register', { ...credentials, password: shortPassword })).error.code,
    'INVALID_INPUT',
  );
  assert.equal((await call('auth.register', { username: '!', password })).ok, true);

  const registered = await call('auth.register', credentials);
  assert.equal(registered.ok, true);
  const normalized = { username: ' ' + username.toLowerCase() + ' ', password };
  const login = await call('auth.login', normalized);
  assert.equal(login.data.accountId, registered.data.accountId);
  assert.equal((await call('auth.register', normalized)).error.code, 'CONFLICT');

  assert.equal(
    (await call('auth.login', { ...credentials, password: 'wrong567' })).error.code,
    'UNAUTHENTICATED',
  );
  const state = JSON.parse(inspect()[stateCollection + ':' + stateId].body);
  assert.ok(state.attempts.some(([key]) => /^username-sha256:[a-f0-9]{64}$/.test(key)));
  assert.ok(!state.attempts.some(([key]) => key.includes('👋')));

  const auth = { username, recoveryCode: registered.data.recoveryCode };
  assert.equal(
    (await call('auth.recover', { ...auth, password: shortPassword })).error.code,
    'INVALID_INPUT',
  );
  const longPassword = '长🪁!'.repeat(60);
  assert.equal((await call('auth.recover', { ...auth, password: longPassword })).ok, true);
  const recovered = await call('auth.login', { username, password: longPassword });
  assert.equal(recovered.data.accountId, registered.data.accountId);

  const update = (newPassword) =>
    call('account.changePassword', { password: longPassword, newPassword }, recovered.data.token);
  assert.equal((await update(shortPassword)).error.code, 'INVALID_INPUT');
  assert.equal((await update('12345678')).ok, true);
  assert.equal((await call('auth.login', { username, password: '12345678' })).ok, true);
});

test('custom nicknames are reviewed with trusted caller identity and update existing friend views', async () => {
  const { db } = fixture();
  const checks = [];
  let verdict = 'pass';
  const reviewer = async (payload) => {
    checks.push(payload);
    if (verdict === 'offline') {
      throw new Error('synthetic checker unavailable');
    }
    return { errCode: 0, result: { suggest: verdict } };
  };
  const production = (openid) =>
    createProductionEntry({
      readConfig: () => ({ identityKey: 'synthetic test key' }),
      readIdentity: () => ({
        identityFromCurrentInvocation: true,
        APPID: APP_ID,
        ENV: ENV_ID,
        SOURCE: 'wx_client',
        OPENID: openid,
      }),
      openDatabase: () => db,
      now: clock,
      expansionEnabled: true,
      checkExpansionText: reviewer,
    });
  let sequence = 0;
  const call = (handler, action, payload, token, requestId = 'nickname-' + ++sequence) =>
    handler({
      apiVersion: API_VERSION,
      requestId,
      expansionAction: action,
      action: 'expansion.dispatch',
      expansionToken: token,
      payload,
    });
  const a = production('synthetic-nickname-a');
  const b = production('synthetic-nickname-b');
  const first = await call(a, 'auth.register', {
    username: 'nick-a',
    password,
    nickname: ' 雨天 Tea#7! 🍊 ',
  });
  const second = await call(b, 'auth.register', { username: 'nick-b', password });
  assert.equal(first.ok, true);
  assert.equal(second.ok, true);
  assert.deepEqual(checks, [
    { content: '雨天 Tea#7! 🍊', openid: 'synthetic-nickname-a', scene: 1, version: 2 },
  ]);
  const firstToken = first.data.token;
  const secondToken = second.data.token;
  assert.equal((await call(a, 'account.me', {}, firstToken)).data.name, '雨天 Tea#7! 🍊');
  assert.equal(
    (await call(b, 'friend.request', { friendId: first.data.accountId }, secondToken)).ok,
    true,
  );
  assert.equal(
    (await call(a, 'friend.decide', { friendId: second.data.accountId, accept: true }, firstToken))
      .ok,
    true,
  );
  const nameSeenByFriend = async () => (await call(b, 'friend.list', {}, secondToken)).data[0].name;
  assert.equal(await nameSeenByFriend(), '雨天 Tea#7! 🍊');

  const next = { nickname: '新昵称 A+42! 🧩', avatarWeather: 'SUNNY' };
  assert.equal((await call(a, 'profile.update', next)).error.code, 'UNAUTHENTICATED');
  assert.equal(
    (await call(a, 'profile.update', { nickname: '🌟'.repeat(25) }, firstToken)).error.code,
    'INVALID_INPUT',
  );
  verdict = 'review';
  assert.equal(
    (await call(a, 'profile.update', { nickname: '待核查的昵称' }, firstToken)).error.code,
    'INVALID_INPUT',
  );
  verdict = 'offline';
  assert.equal((await call(a, 'profile.update', next, firstToken)).error.code, 'NETWORK_ERROR');
  assert.equal(await nameSeenByFriend(), '雨天 Tea#7! 🍊');
  verdict = 'pass';
  const update = await call(a, 'profile.update', next, firstToken, 'nickname-save-1');
  assert.equal(update.ok, true);
  assert.equal(await nameSeenByFriend(), '新昵称 A+42! 🧩');
  assert.equal(
    (await call(a, 'account.export', {}, firstToken)).data.profile.name,
    '新昵称 A+42! 🧩',
  );
  const checked = checks.length;
  verdict = 'offline';
  assert.deepEqual(await call(a, 'profile.update', next, firstToken, 'nickname-save-1'), update);
  assert.equal(
    (await call(a, 'profile.update', { nickname: '新昵称B' }, firstToken, 'nickname-save-1')).error
      .code,
    'CONFLICT',
  );
  assert.equal(checks.length, checked);
});

test('a disabled sharing gate rejects diary creation and editing without changing the stored workspace', async () => {
  const { db, inspect } = fixture();
  const closed = localPilot(db, undefined, false);
  const { data: auth } = await closed('auth.register', { username: 'private_gate_test', password });
  const { token } = auth;
  const input = { date, weather: 'SUNNY', text: '仅自己能看到的合成内容' };
  const { data: entry } = await closed(
    'journal.createEntry',
    { ...input, cardAudience: 'SELF' },
    token,
  );
  const key = stateCollection + ':' + stateId;
  const original = inspect()[key].body;
  const [originalCard] = (await closed('weatherCard.list', {}, token)).data;
  const creation = await closed(
    'journal.createEntry',
    { ...input, cardAudience: 'FRIENDS_ALL' },
    token,
  );
  assert.equal(creation.error.code, 'FORBIDDEN');
  assert.match(creation.error.message, /未开放好友可见/);
  assert.equal(inspect()[key].body, original);
  const editing = await closed(
    'journal.updateEntry',
    {
      ...input,
      weather: 'RAINY',
      expectedVersion: entry.version,
      entryId: entry.id,
      cardAudience: 'FRIENDS_ALL',
    },
    token,
  );
  assert.equal(editing.error.code, 'FORBIDDEN');
  assert.equal(inspect()[key].body, original);
  assert.equal((await closed('journal.listDay', { date }, token)).data[0].weather, 'SUNNY');
  const [card] = (await closed('weatherCard.list', {}, token)).data;
  assert.equal(card.id, originalCard.id);
  assert.equal(card.published, false);
});
