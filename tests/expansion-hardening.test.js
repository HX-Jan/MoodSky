const test = require('node:test');
const assert = require('node:assert/strict');
const { createHash } = require('node:crypto');
const { databaseFixture } = require('./helpers/w2-database');
const { createExpansionEntry } = require('../cloudfunctions/moodsky/expansion/entry');
const { createProductionEntry } = require('../cloudfunctions/moodsky/production');
const { APP_ID, ENV_ID } = require('../cloudfunctions/moodsky/production/config');
const { API_VERSION } = require('../miniprogram/shared/constants');
const { createExpansionWorkspace } = require('../miniprogram/shared/expansion-workspace');

const NOW = Date.parse('2026-12-01T04:00:00Z');
const DATE = '2026-12-01';
const PASSWORD = 'synthetic local password';
const COLLECTION = 'expansion_pilot_state';
const DOCUMENT = 'workspace_v1';
const MAX_BYTES = 768 * 1024;
const HEADROOM = 32 * 1024;

function pilot(fixture, options = {}) {
  let sequence = 0;
  const handle = createExpansionEntry({ db: fixture.db, clock: () => NOW, ...options });
  return (action, payload = {}, token) =>
    handle({
      apiVersion: API_VERSION,
      requestId: 'hardening-' + ++sequence,
      expansionAction: action,
      payload,
      expansionToken: token,
    });
}

function read(fixture) {
  return JSON.parse(fixture.inspect()[COLLECTION + ':' + DOCUMENT].body);
}

function put(fixture, state, size) {
  if (size) {
    const profile = state.workspace.profiles[0][1];
    profile.fixturePadding = '';
    profile.fixturePadding = 'x'.repeat(size - Buffer.byteLength(JSON.stringify(state)));
  }
  fixture.put(COLLECTION, { _id: DOCUMENT, schema: 1, body: JSON.stringify(state) });
}

test('pilot stores at most five active sessions and retires the oldest first', async () => {
  const fixture = databaseFixture();
  let now = NOW;
  const call = pilot(fixture, { clock: () => now });
  const credentials = { username: 'sample-session-account', password: PASSWORD };
  const { data: first } = await call('auth.register', credentials);
  const state = read(fixture);
  const issued = Array.from({ length: 4 }, (_, index) => (index + 1).toString().repeat(48));
  for (const [index, token] of issued.entries()) {
    state.sessions.push([
      createHash('sha256').update(token).digest('hex'),
      { id: first.accountId, expiresAt: NOW + 8 * 3600000 + index + 1 },
    ]);
  }
  put(fixture, state);
  now += 5000;

  const { data: latest } = await call('auth.login', credentials);
  assert.equal(read(fixture).sessions.length, 5);
  assert.equal((await call('account.me', {}, first.token)).error.code, 'UNAUTHENTICATED');
  for (const token of [...issued, latest.token]) {
    assert.equal((await call('account.me', {}, token)).data.id, first.accountId);
  }
});

test('occupied pilot can issue a first active session and close independently of login failures', async () => {
  const fixture = databaseFixture();
  const call = pilot(fixture, { callerDigest: 'synthetic-caller' });
  const credentials = { username: 'capacity-sample', password: PASSWORD };
  const { data: first } = await call('auth.register', credentials);
  assert.equal((await call('auth.logout', {}, first.token)).ok, true);
  const noSessions = read(fixture);
  assert.deepEqual(noSessions.sessions, []);
  put(fixture, noSessions, MAX_BYTES - 256);

  const { data: active } = await call('auth.login', credentials);
  assert.equal(active.accountId, first.accountId);
  assert.ok(Buffer.byteLength(JSON.stringify(read(fixture))) <= MAX_BYTES);

  const blockedLogin = read(fixture);
  blockedLogin.attempts.push(
    ['global', { count: 240, until: NOW + 60000 }],
    ['caller:synthetic-caller', { count: 30, until: NOW + 60000 }],
    ['username:capacity-sample', { count: 8, until: NOW + 60000 }],
  );
  put(fixture, blockedLogin, MAX_BYTES);
  assert.deepEqual(
    (await call('account.close', { confirm: 'CLOSE', password: PASSWORD }, active.token)).data,
    { closed: true },
  );
});

test('cleanup preserves the authentication reserve and absent custom tags add no receipt', async () => {
  const fixture = databaseFixture();
  const call = pilot(fixture);
  const { data: auth } = await call('auth.register', {
    username: 'tag-sample',
    password: PASSWORD,
  });
  await call('profile.saveTag', { kind: 'journal', name: 'sample' }, auth.token);
  put(fixture, read(fixture), MAX_BYTES - HEADROOM);
  const previous = read(fixture);

  assert.equal(
    (await call('profile.deleteTag', { kind: 'journal', name: 'missing' }, auth.token)).error.code,
    'NOT_FOUND',
  );
  assert.deepEqual(read(fixture), previous);
  assert.equal(
    (await call('profile.deleteTag', { kind: 'journal', name: 'sample' }, auth.token)).error.code,
    'FORBIDDEN',
  );
  assert.deepEqual(read(fixture), previous);
});

test('registration consumes its own short-lived caller allowance before review', async () => {
  const fixture = databaseFixture();
  let now = NOW;
  const reviewed = [];
  const reviewNickname = async (name) => {
    reviewed.push(name);
    return 'review';
  };
  const callFor = (callerDigest) =>
    pilot(fixture, { callerDigest, clock: () => now, reviewNickname });
  const caller = callFor('fixture-caller-a');
  const results = await Promise.all(
    Array.from({ length: 4 }, (_, index) =>
      caller('auth.register', {
        username: 'sample-review-' + index,
        nickname: 'fixture ' + index,
        password: PASSWORD,
      }),
    ),
  );
  assert.equal(results.filter(({ error }) => error.code === 'INVALID_INPUT').length, 3);
  assert.equal(results.filter(({ error }) => error.code === 'FORBIDDEN').length, 1);
  assert.equal(reviewed.length, 3);
  assert.deepEqual(read(fixture).accounts, []);
  assert.equal(new Map(read(fixture).attempts).has('global'), false);

  const input = { username: 'next-sample', password: PASSWORD, nickname: 'case after limit' };
  assert.equal(
    (await callFor('fixture-caller-b')('auth.register', input)).error.code,
    'INVALID_INPUT',
  );
  now += 15 * 60000;
  assert.equal((await caller('auth.register', input)).error.code, 'INVALID_INPUT');
  assert.equal(reviewed.length, 5);
});

test('terminal activity history keeps 30 per member while active activities stay available', () => {
  const terminal = ['completed', 'declined', 'ended', 'expired'];
  const row = (id, status, memberIds = ['A'], deadline = NOW + 1000) => [
    id,
    {
      id,
      templateId: 'sample-route',
      title: 'Sample route',
      nodes: [],
      from: memberIds[0],
      status,
      deadline,
      memberIds,
      notes: memberIds.map((member) => [member, []]),
    },
  ];
  const expiredRows = Array.from({ length: 32 }, (_, index) =>
    row('history-' + index, terminal[index % terminal.length]),
  );
  const profiles = ['A', 'B'].map((id) => [id, { id, name: id }]);
  const activities = [
    ...expiredRows,
    row('shared-history', 'ended', ['A', 'B']),
    row('finished-by-clock', 'pending', ['A'], NOW),
    row('still-active', 'active'),
    row('separate-account', 'completed', ['B']),
  ];
  const workspace = createExpansionWorkspace({
    clock: () => NOW,
    state: { profiles, collaboration: { activities } },
  });

  const a = workspace.dispatch('A', { action: 'activity.list' });
  assert.equal(a.length, 31);
  assert.equal(
    a.some(({ id }) => id === 'history-3'),
    false,
  );
  assert.equal(
    a.some(({ id }) => id === 'history-4'),
    true,
  );
  assert.equal(a.find(({ id }) => id === 'finished-by-clock').status, 'expired');
  assert.equal(a.find(({ id }) => id === 'still-active').status, 'active');
  assert.deepEqual(
    workspace.dispatch('B', { action: 'activity.list' }).map(({ id }) => id),
    ['separate-account', 'shared-history'],
  );
  assert.equal(workspace.snapshot().collaboration.activities.length, 32);
});

test('friend sharing in production preserves owner access to legacy PUBLIC cards only', async () => {
  const fixture = databaseFixture();
  let sequence = 0;
  function client(openid) {
    const handler = createProductionEntry({
      readConfig: () => ({ identityKey: 'synthetic identity fixture' }),
      readIdentity: () => ({
        identityFromCurrentInvocation: true,
        APPID: APP_ID,
        ENV: ENV_ID,
        SOURCE: 'wx_client',
        OPENID: openid,
      }),
      openDatabase: () => fixture.db,
      now: () => new Date(NOW),
      expansionEnabled: true,
      expansionSharingEnabled: true,
    });
    return (action, payload = {}, token) =>
      handler({
        action: 'expansion.dispatch',
        apiVersion: API_VERSION,
        requestId: 'public-policy-' + ++sequence,
        expansionAction: action,
        expansionToken: token,
        payload,
      });
  }

  const first = client('synthetic-owner');
  const second = client('synthetic-friend');
  const { data: owner } = await first('auth.register', { username: 'owner', password: PASSWORD });
  const { data: friend } = await second('auth.register', {
    username: 'friend',
    password: PASSWORD,
  });
  await first('friend.request', { friendId: friend.accountId }, owner.token);
  await second('friend.decide', { friendId: owner.accountId, accept: true }, friend.token);
  const { data: entry } = await first(
    'journal.createEntry',
    { date: DATE, weather: 'SUNNY', cardAudience: 'FRIENDS_ALL' },
    owner.token,
  );
  const {
    data: [saved],
  } = await first('journal.listDay', { date: DATE }, owner.token);
  const { id: cardId } = saved.card;
  assert.equal((await second('weatherCard.get', { cardId }, friend.token)).ok, true);
  assert.equal(
    (
      await first(
        'weatherCard.save',
        { sourceId: entry.id, audience: 'PUBLIC', includeDate: true },
        owner.token,
      )
    ).error.code,
    'INVALID_INPUT',
  );

  const state = read(fixture);
  state.workspace.cards[0][1].audience = 'PUBLIC';
  put(fixture, state);
  const ownerView = await first('weatherCard.get', { cardId }, owner.token);
  assert.equal(ownerView.data.audience, 'PUBLIC');
  assert.equal((await second('weatherCard.get', { cardId }, friend.token)).error.code, 'NOT_FOUND');
  assert.deepEqual((await second('weatherCard.list', {}, friend.token)).data, []);
  assert.equal(
    (
      await first(
        'weatherCard.publish',
        { cardId, expectedVersion: ownerView.data.version },
        owner.token,
      )
    ).error.code,
    'FORBIDDEN',
  );
});

test('workspace aggregation matches the legacy reads of each scope from one read-only account snapshot', async () => {
  const fixture = databaseFixture();
  const call = pilot(fixture);
  const { data: a } = await call('auth.register', {
    username: 'synthetic-aggregate-a',
    password: PASSWORD,
  });
  const { data: b } = await call('auth.register', {
    username: 'synthetic-aggregate-b',
    password: PASSWORD,
  });
  await call(
    'journal.createEntry',
    { date: DATE, weather: 'SUNNY', tags: [], text: '合成私密日记' },
    a.token,
  );
  await call('profile.saveTag', { kind: 'journal', name: '合成标签' }, a.token);
  const plans = [
    [{ scope: 'today', date: DATE }, { entries: 'journal.listDay' }],
    [
      { scope: 'record', date: DATE },
      { contacts: 'friend.list', entries: 'journal.listDay', tags: 'profile.tags' },
    ],
    [
      { scope: 'record', date: DATE, includeCards: true },
      {
        contacts: 'friend.list',
        entries: 'journal.listDay',
        cards: 'weatherCard.list',
        tags: 'profile.tags',
      },
    ],
    [{ scope: 'cards' }, { cards: 'weatherCard.list' }],
    [
      { scope: 'tasks' },
      { templates: 'campus.browse', contacts: 'friend.list', activities: 'activity.list' },
    ],
    [
      { scope: 'campus' },
      {
        templates: 'campus.browse',
        activities: 'activity.list',
        publications: 'campus.publications',
        tags: 'profile.tags',
      },
    ],
    [
      { scope: 'profile' },
      {
        contacts: 'friend.list',
        activities: 'activity.list',
        profile: 'account.me',
        results: 'friend.results',
        tags: 'profile.tags',
      },
    ],
  ];
  const before = fixture.inspect();
  for (const [payload, expected] of plans) {
    const start = fixture.calls.length;
    const response = await call('workspace.refresh', payload, a.token);
    assert.equal(response.ok, true);
    const calls = fixture.calls.slice(start);
    assert.equal(calls.filter(({ collection }) => collection === COLLECTION).length, 1);
    assert.ok(
      calls.every(
        ({ operation, transactional }) => !transactional && ['get', 'query'].includes(operation),
      ),
    );
    assert.deepEqual(Object.keys(response.data).sort(), Object.keys(expected).sort());
    for (const [key, action] of Object.entries(expected)) {
      const individual = await call(action, key === 'entries' ? { date: DATE } : {}, a.token);
      assert.equal(individual.ok, true);
      assert.deepEqual(response.data[key], individual.data);
    }
  }
  const own = await call('workspace.refresh', { scope: 'today', date: DATE }, a.token);
  assert.equal(own.data.entries[0].text, '合成私密日记');
  const other = await call('workspace.refresh', { scope: 'today', date: DATE }, b.token);
  assert.deepEqual(other.data.entries, []);
  assert.deepEqual(fixture.inspect(), before);
  assert.equal(
    (await call('workspace.refresh', { scope: 'campus' })).error.code,
    'UNAUTHENTICATED',
  );
  for (const invalid of [
    { scope: 'constructor' },
    { scope: 'profile', ownerId: b.accountId },
    { scope: 'profile', includeCards: true },
    { scope: 'record', date: '2026-02-31' },
  ]) {
    const start = fixture.calls.length;
    assert.equal((await call('workspace.refresh', invalid, a.token)).error.code, 'INVALID_INPUT');
    assert.equal(fixture.calls.length, start);
  }
});
