const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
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
        assert.doesNotMatch(layer.style, /NaN|Infinity|undefined/);
      }
      assert.doesNotMatch(frame.outer, /NaN|Infinity|undefined/);
      assert.doesNotMatch(frame.actorStyle, /NaN|Infinity|undefined/);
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
  call('B', 'activity.decide', { activityId: activity.id, accept: true }, 'req_activity_2');
  call('B', 'activity.checkIn', { activityId: activity.id, nodeId: 'a' }, 'req_activity_3');
  const getActivity = () =>
    workspace.snapshot().collaboration.activities.find(([id]) => id === activity.id)?.[1];
  const getPrivateRows = () => getActivity().notes.find(([member]) => member === 'B')?.[1];
  assert.equal(getActivity().status, 'active');
  assert.equal(getPrivateRows().length, 1);

  workspace.removeProfile('B');

  assert.equal(getActivity().status, 'ended');
  assert.equal(getPrivateRows(), undefined);
  assert.deepEqual(getActivity().memberIds, ['A', null]);
  assert.throws(() => call('B', 'activity.list'), { code: 'UNAUTHENTICATED' });
});

test('the invite button allows a paused route but requires a selected route and deadline', () => {
  const template = fs.readFileSync(
    path.join(__dirname, '../miniprogram/components/mood-workspace/index.wxml'),
    'utf8',
  );
  const binding = /<button\b[^>]*disabled="{{([^"}]+)}}"[^>]*>发送邀请<\/button>/.exec(
    template,
  )?.[1];
  assert.ok(binding, 'the visible invite button has a disabled binding');
  const ready = {
    busy: false,
    templates: [{ available: false }],
    templateIndex: 0,
    taskDeadlines: [{ label: '明天' }],
  };
  assert.equal(vm.runInNewContext(binding, ready), false);
  assert.equal(vm.runInNewContext(binding, { ...ready, busy: true }), true);
  assert.equal(vm.runInNewContext(binding, { ...ready, templates: [] }), true);
  assert.equal(vm.runInNewContext(binding, { ...ready, taskDeadlines: [] }), true);
});
