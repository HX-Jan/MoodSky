const test = require('node:test');
const assert = require('node:assert/strict');
const { createExpansionWorkspace } = require('../miniprogram/shared/expansion-workspace');
const { foldFrame } = require('../miniprogram/garden/paper-fold');

const TEMPLATE = {
  id: 'route',
  title: 'Synthetic route',
  nodes: [
    { id: 'a', name: 'Point A' },
    { id: 'b', name: 'Point B' },
  ],
};

test('paper fold frames stay finite and mirror by direction', () => {
  for (const turn of [0, 0.25, 0.5, 0.75, 1]) {
    const right = foldFrame(turn, 1);
    const left = foldFrame(turn, -1);
    assert.equal(right.layerStyle.length, 7);
    assert.equal(right.incoming, left.incoming);
    for (const frame of [right, left]) {
      for (const layer of frame.layerStyle) {
        assert.doesNotMatch(layer.style, /NaN|undefined/);
      }
      assert.doesNotMatch(frame.outer, /NaN|undefined/);
      assert.doesNotMatch(frame.actorStyle, /NaN|undefined/);
      assert.ok(Number(frame.shadow) >= 0.09 && Number(frame.shadow) <= 0.52);
    }
    if (turn > 0 && turn < 1) {
      assert.notEqual(right.outer, left.outer);
    }
  }
});

test('removing a profile ends its running companion activity and clears private rows', () => {
  const workspace = createExpansionWorkspace({
    clock: () => Date.parse('2026-12-01T11:00:00+08:00'),
    templates: [TEMPLATE],
    canCheckIn: () => true,
  });
  workspace.addProfile('A', 'Synthetic A');
  workspace.addProfile('B', 'Synthetic B');
  const call = (actor, action, payload, requestId) =>
    workspace.dispatch(actor, { action, payload, requestId });
  call('A', 'friend.request', { friendId: 'B' }, 'req_friend_1');
  call('B', 'friend.decide', { friendId: 'A', accept: true }, 'req_friend_2');
  const activity = call(
    'A',
    'activity.start',
    { templateId: 'route', friendId: 'B', deadline: Date.parse('2026-12-02T11:00:00+08:00') },
    'req_activity_1',
  );
  assert.equal(activity.status, 'pending');

  workspace.removeProfile('B');

  assert.equal(
    workspace.snapshot().collaboration.activities.find(([id]) => id === activity.id)?.[1].status,
    'ended',
  );
  assert.throws(() => call('B', 'activity.list'), { code: 'UNAUTHENTICATED' });
});
