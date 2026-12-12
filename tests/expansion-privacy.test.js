const test = require('node:test');
const assert = require('node:assert/strict');
const { createHash } = require('node:crypto');
const { createExpansionCandidate } = require('../cloudfunctions/moodsky/expansion/candidate');
const { createExpansionWorkspace } = require('../miniprogram/shared/expansion-workspace');

const A = 'synthetic-owner';
const B = 'synthetic-partner';
const C = 'synthetic-reader';
const NOW = Date.parse('2026-12-01T04:00:00Z');
const DATE = '2026-12-01';
const DAY = 86400000;
const PLACE = { id: 'fixture-stop', name: '合成地点' };
const ROUTE = { id: 'fixture-route', title: '合成路线', nodes: [PLACE] };

function fixture() {
  let now = NOW;
  let sequence = 0;
  const service = createExpansionWorkspace({
    clock: () => now,
    templates: [ROUTE],
    allowExternalCard: () => true,
    canCheckIn: () => true,
  });
  for (const id of [A, B, C]) {
    service.addProfile(id, id);
  }
  const call = (self, action, payload) =>
    service.dispatch(self, { action, payload, requestId: 'privacy-' + ++sequence });
  const befriend = (from, to) => {
    call(from, 'friend.request', { friendId: to });
    call(to, 'friend.decide', { friendId: from, accept: true });
  };
  const start = (self, friendId) =>
    call(self, 'activity.start', {
      templateId: ROUTE.id,
      deadline: now + 1000,
      ...(friendId ? { friendId } : {}),
    });
  return { call, befriend, start, service, advance: (ms) => (now += ms) };
}

test('friend exclusions survive friendship changes and are cleaned on account closure', () => {
  const { call, befriend, service } = fixture();
  befriend(A, B);
  befriend(A, C);
  const entry = call(A, 'journal.createEntry', {
    date: DATE,
    weather: 'SUNNY',
    cardAudience: 'FRIENDS_EXCLUDE',
    cardFriends: [B],
  });
  const card = { cardId: entry.card.id };
  const assertSameAudience = () => {
    assert.throws(() => call(B, 'weatherCard.get', card), { code: 'NOT_FOUND' });
    assert.equal(call(C, 'weatherCard.get', card).fields.weather, 'SUNNY');
    const ownerView = call(A, 'weatherCard.get', card);
    assert.deepEqual(ownerView.friends, [B]);
    assert.equal(ownerView.version, entry.card.version);
  };
  call(B, 'friend.end', { friendId: A });
  befriend(A, B);
  assertSameAudience();

  call(B, 'friend.block', { friendId: A });
  call(B, 'friend.unblock', { friendId: A });
  befriend(B, A);
  assertSameAudience();

  service.removeProfile(B);
  const ownerView = call(A, 'weatherCard.get', card);
  assert.deepEqual(ownerView.friends, []);
  assert.equal(ownerView.version, entry.card.version + 1);
  assert.equal(JSON.stringify(service.snapshot()).includes(B), false);
});

test('linking a visit updates only cards that opted into a place and unlink removes it', () => {
  const { call, befriend, start } = fixture();
  befriend(A, B);
  const entry = call(A, 'journal.createEntry', { date: DATE, weather: 'SUNNY' });
  function publish(includePlace) {
    const draft = call(A, 'weatherCard.save', {
      sourceId: entry.id,
      audience: 'FRIENDS_ALL',
      includeWeather: true,
      ...(includePlace === undefined ? {} : { includePlace }),
    });
    call(A, 'weatherCard.publish', { cardId: draft.id, expectedVersion: draft.version });
    return { cardId: draft.id };
  }
  const hidden = publish(false);
  const legacy = publish();
  const optedIn = publish(true);
  const activity = start(A);
  const visit = { activityId: activity.id, nodeId: PLACE.id };
  call(A, 'activity.checkIn', visit);
  const linked = call(A, 'journal.linkVisit', {
    ...visit,
    entryId: entry.id,
    expectedVersion: entry.version,
  });
  assert.deepEqual(call(B, 'weatherCard.get', hidden).fields, { weather: 'SUNNY' });
  assert.deepEqual(call(B, 'weatherCard.get', legacy).fields, { weather: 'SUNNY' });
  assert.deepEqual(call(B, 'weatherCard.get', optedIn).fields, {
    weather: 'SUNNY',
    place: PLACE.name,
  });

  call(A, 'journal.unlinkVisit', { entryId: entry.id, expectedVersion: linked.version });
  assert.deepEqual(call(B, 'weatherCard.get', optedIn).fields, { weather: 'SUNNY' });
});

test('unblocking restores the original declined result through its original expiry', () => {
  const { call, advance } = fixture();
  call(A, 'friend.request', { friendId: B });
  call(B, 'friend.decide', { friendId: A, accept: false });
  call(B, 'friend.block', { friendId: A });
  advance(2 * DAY);
  call(B, 'friend.unblock', { friendId: A });

  assert.deepEqual(call(A, 'friend.results'), [{ id: B, name: B, status: 'declined' }]);
  assert.deepEqual(call(B, 'friend.results'), []);
  assert.throws(() => call(A, 'friend.request', { friendId: B }), { code: 'CONFLICT' });
  assert.throws(() => call(B, 'friend.request', { friendId: A }), { code: 'CONFLICT' });
  advance(5 * DAY);
  assert.deepEqual(call(A, 'friend.results'), []);
  assert.equal(call(A, 'friend.request', { friendId: B })[0].status, 'pending');
});

test('shared activity preserves only the surviving participant history until both close', () => {
  const { call, start, befriend, service } = fixture();
  befriend(A, B);
  const { id } = start(A, B);
  call(B, 'activity.decide', { activityId: id, accept: true });
  call(A, 'activity.checkIn', { activityId: id, nodeId: PLACE.id });
  call(B, 'activity.checkIn', { activityId: id, nodeId: PLACE.id });
  const legacyState = service.snapshot();
  legacyState.profiles = legacyState.profiles.filter(([profile]) => profile !== A);
  const legacy = createExpansionWorkspace({ clock: () => NOW, state: legacyState });
  const [legacyView] = legacy.dispatch(B, { action: 'activity.list' });
  assert.deepEqual(legacyView.memberIds, [null, B]);
  assert.equal(legacyView.from, null);
  assert.equal(JSON.stringify(legacy.snapshot().collaboration.activities).includes(A), false);

  service.removeProfile(A);
  const [remaining] = call(B, 'activity.list');
  assert.deepEqual(remaining.memberIds, [null, B]);
  assert.equal(remaining.status, 'completed');
  assert.deepEqual(remaining.progress, [
    { name: '已停用用户', self: false, completedNodes: [] },
    { name: B, self: true, completedNodes: [PLACE.id] },
  ]);
  assert.equal(JSON.stringify(service.snapshot()).includes(A), false);

  service.removeProfile(B);
  assert.deepEqual(service.snapshot().collaboration.activities, []);
});

test('orphan credential sessions fail account read and password confirmation as unauthenticated', async () => {
  const token = 'c'.repeat(48);
  const candidate = createExpansionCandidate({
    clock: () => NOW,
    state: {
      sessions: [
        [createHash('sha256').update(token).digest('hex'), { id: A, expiresAt: NOW + DAY }],
      ],
      workspace: { profiles: [[A, { id: A, name: A }]] },
    },
  });

  await assert.rejects(candidate.dispatch(token, { action: 'account.me' }), {
    code: 'UNAUTHENTICATED',
  });
  await assert.rejects(
    candidate.dispatch(token, {
      action: 'account.close',
      payload: { confirm: 'CLOSE', password: 'synthetic test password' },
    }),
    { code: 'UNAUTHENTICATED' },
  );
});
