const test = require('node:test');
const assert = require('node:assert/strict');
const { databaseFixture } = require('./helpers/w2-database');
const { createProductionEntry } = require('../cloudfunctions/moodsky/production');
const { APP_ID, ENV_ID } = require('../cloudfunctions/moodsky/production/config');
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
  await a.call('account.close', { confirm: 'CLOSE', password });
  await assert.rejects(secondDevice.call('account.me'), { code: 'UNAUTHENTICATED' });
  await assert.rejects(b.call('weatherCard.get', { cardId: card.id }), { code: 'NOT_FOUND' });
  assert.equal((await b.call('activity.list')).length, 1);
  assert.ok(!JSON.stringify(inspect()).includes(draft.text));
});
