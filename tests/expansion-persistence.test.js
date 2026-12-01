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
const invitationCode = 'synthetic_pilot_registration_code';
const fixture = () => databaseFixture();

test('independent accounts and business data survive every fresh production handler', async () => {
  const { db, inspect } = fixture();
  const config = {
    cloudFunctionName: 'moodsky-release',
    cloudEnvId: ENV_ID,
    requestTimeoutMs: 5000,
  };
  let dropped = false;
  const makeDevice = (openid, overrides = {}) =>
    createExpansionApi(
      {
        cloud: {
          async callFunction({ name, data, config: target }) {
            assert.equal(name, 'moodsky-release');
            assert.equal(target.env, ENV_ID);
            const handle = createProductionEntry({
              readConfig: () => ({ campusCheckinWritesPaused: false }),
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
              expansionRegistrationCode: invitationCode,
              ...overrides,
            });
            const result = await handle(data);
            if (data.expansionAction === 'journal.createEntry' && !dropped) {
              dropped = true;
              throw new Error('simulate lost reply after commit');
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
    return device.call(
      action,
      { username, password, ...(action === 'auth.register' ? { invitationCode } : {}), ...fields },
      { credentials: true },
    );
  }
  await assert.rejects(credentials(a, 'auth.register', 'synthetic_a', { invitationCode: '' }), {
    code: 'FORBIDDEN',
  });
  const registration = await credentials(a, 'auth.register', 'synthetic_a');
  a.accept(registration);
  b.accept(await credentials(b, 'auth.register', 'synthetic_b'));
  secondDevice.accept(await credentials(secondDevice, 'auth.login', 'SYnThetic_A'));
  const aProfile = await a.call('account.me');
  const bProfile = await b.call('account.me');
  assert.equal((await secondDevice.call('account.me')).id, aProfile.id);
  assert.deepEqual(await a.call('friend.lookup', { code: bProfile.friendCode }), {
    id: bProfile.id,
    name: bProfile.name,
  });
  await a.call('friend.request', { friendId: bProfile.id });
  await b.call('friend.decide', { friendId: aProfile.id, accept: true });
  assert.ok(!('friendCode' in (await a.call('friend.list'))[0]));
  await a.call('activity.start', {
    templateId: 'walk',
    friendId: bProfile.id,
    deadline: clock().getTime() + 60000,
  });
  const [task] = await b.call('activity.list');
  await b.call('activity.decide', { activityId: task.id, accept: true });
  const visit = { activityId: task.id, nodeId: task.nodes[0].id };
  await a.call('activity.checkIn', visit);
  assert.equal((await b.call('activity.list'))[0].status, 'active');
  await b.call('activity.checkIn', visit);
  assert.equal((await a.call('activity.list'))[0].status, 'completed');

  const draft = { date, weather: 'SUNNY', text: '合成正文只供本人读取', visit };
  await assert.rejects(a.call('journal.createEntry', draft), { code: 'INTERNAL_ERROR' });
  const row = await a.call('journal.createEntry', draft);
  await a.call('journal.createEntry', { date, weather: 'RAINY' });
  assert.equal((await secondDevice.call('journal.listDay', { date })).length, 2);
  assert.deepEqual(await b.call('journal.listDay', { date }), []);
  const draftCard = {
    sourceId: row.id,
    audience: 'FRIENDS_INCLUDE',
    friends: [bProfile.id],
    includeWeather: true,
  };
  const card = await a.call('weatherCard.save', draftCard);
  await a.call('weatherCard.publish', { cardId: card.id, expectedVersion: card.version });
  const toB = await b.call('weatherCard.get', { cardId: card.id });
  assert.deepEqual(toB.fields, { weather: 'SUNNY' });
  assert.ok(!('friends' in toB));
  await assert.rejects(guest.call('weatherCard.get', { cardId: card.id }), {
    code: 'UNAUTHENTICATED',
  });
  await a.call('friend.end', { friendId: bProfile.id });
  await assert.rejects(b.call('weatherCard.get', { cardId: card.id }), { code: 'NOT_FOUND' });
  const unmoderated = await a.call('weatherCard.save', {
    ...draftCard,
    audience: 'PUBLIC',
    note: '合成公开短句',
  });
  await assert.rejects(
    a.call('weatherCard.publish', {
      cardId: unmoderated.id,
      expectedVersion: unmoderated.version,
    }),
    { code: 'FORBIDDEN' },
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
  const [first, second] = await browse();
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
    [false, false],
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
