const { businessDate } = require('./date');
const {
  invalidUnless,
  notFoundUnless,
  conflictUnless,
  requireCondition,
} = require('./expansion-contract');

function createCollaboration({
  clock,
  nextId,
  readProfile,
  templates = [],
  canCheckIn,
  state = {},
}) {
  const catalog = new Map(
    templates.map((item) => [item.id, { ...item, nodes: item.nodes.map((node) => ({ ...node })) }]),
  );
  const relationships = new Map(state.relationships);
  const activities = new Map(
    (state.activities || []).map(([id, activity]) => [
      id,
      {
        ...activity,
        notes: new Map(activity.notes.map(([member, notes]) => [member, new Map(notes)])),
      },
    ]),
  );

  const pair = (a, b) => JSON.stringify([a, b].sort());
  const isFriend = (a, b) =>
    a !== b && relationships.get(pair(a, b))?.status === 'accepted' && !!readProfile(b);
  const targetProfile = (self, id) => {
    const profile = readProfile(id);
    notFoundUnless(profile);
    invalidUnless(self !== id, '请选择另一位用户。');
    return profile;
  };
  const listFriends = (self) =>
    Array.from(relationships.values())
      .filter((item) => item.from === self || item.to === self)
      .flatMap((item) => {
        const other = readProfile(item.from === self ? item.to : item.from);
        return other
          ? [{ id: other.id, name: other.name, status: item.status, incoming: item.to === self }]
          : [];
      });

  function sendFriendRequest(self, { friendId }) {
    targetProfile(self, friendId);
    const key = pair(self, friendId);
    const relation = relationships.get(key);
    conflictUnless(relation?.status !== 'blocked', '当前无法申请好友。');
    if (!relation || !['pending', 'accepted'].includes(relation.status)) {
      relationships.set(key, { from: self, to: friendId, status: 'pending' });
    }
    return listFriends(self);
  }

  function decideFriendRequest(self, { friendId, accept }) {
    targetProfile(self, friendId);
    invalidUnless(typeof accept === 'boolean', '请选择接受或拒绝。');
    const key = pair(self, friendId);
    const relation = relationships.get(key);
    conflictUnless(
      relation?.to === self && relation.status === 'pending',
      '这条申请已经处理或不属于你。',
    );
    if (accept) {
      relation.status = 'accepted';
    } else {
      relationships.delete(key);
    }
    return listFriends(self);
  }

  function endFriendship(self, { friendId, block = false }) {
    targetProfile(self, friendId);
    const key = pair(self, friendId);
    const relation = relationships.get(key);
    if (block) {
      relationships.set(key, { from: self, to: friendId, status: 'blocked' });
    } else {
      conflictUnless(relation?.status !== 'blocked', '这段关系已屏蔽。');
      relationships.delete(key);
    }
    for (const activity of activities.values()) {
      if (
        activity.memberIds.length === 2 &&
        pair(...activity.memberIds) === key &&
        ['pending', 'active'].includes(activity.status)
      ) {
        activity.status = 'ended';
      }
    }
    return listFriends(self);
  }

  function viewActivity(activity, self) {
    const { notes, ...rest } = activity;
    return {
      ...rest,
      nodes: activity.nodes.map((node) => ({
        ...node,
        checkedInDate: notes.get(self).get(node.id)?.date || '',
      })),
      memberIds: activity.memberIds.slice(),
      status:
        ['pending', 'active'].includes(activity.status) && activity.deadline <= clock()
          ? 'expired'
          : activity.status,
      progress: activity.memberIds.map((id) => ({
        name: readProfile(id)?.name || '已停用用户',
        self: id === self,
        completedNodes: [...notes.get(id).keys()],
      })),
    };
  }

  function getActivity(self, id) {
    const activity = activities.get(id);
    notFoundUnless(activity?.memberIds.includes(self));
    return activity;
  }

  function start(self, { templateId, friendId, deadline }) {
    const template = catalog.get(templateId);
    notFoundUnless(template);
    const now = clock();
    invalidUnless(
      Number.isSafeInteger(deadline) && deadline > now && deadline - now <= 7 * 86400000,
      '请选择未来七天内的截止时间。',
    );
    if (friendId !== undefined) {
      conflictUnless(isFriend(self, friendId), '只有当前好友可以一起参加。');
    }
    requireCondition(
      template.nodes.every(({ id }) => canCheckIn(id)),
      'FORBIDDEN',
      '这项行动有地点暂停打卡，请重新选择。',
    );
    const memberIds = friendId === undefined ? [self] : [self, friendId];
    const activity = {
      id: nextId(),
      templateId,
      title: template.title,
      nodes: template.nodes.map((node) => ({ ...node })),
      memberIds,
      from: self,
      deadline,
      status: friendId === undefined ? 'active' : 'pending',
      notes: new Map(memberIds.map((id) => [id, new Map()])),
    };
    activities.set(activity.id, activity);
    return viewActivity(activity, self);
  }

  function decide(self, { activityId, accept }) {
    const activity = getActivity(self, activityId);
    invalidUnless(typeof accept === 'boolean', '请选择接受或拒绝。');
    conflictUnless(
      activity.memberIds.length === 2 &&
        activity.from !== self &&
        viewActivity(activity, self).status === 'pending' &&
        isFriend(self, activity.from),
      '这条邀请目前无法处理。',
    );
    activity.status = accept ? 'active' : 'declined';
    return viewActivity(activity, self);
  }

  function end(self, { activityId }) {
    const activity = getActivity(self, activityId);
    const view = viewActivity(activity, self);
    conflictUnless(
      view.status === 'active' || (view.status === 'pending' && activity.from === self),
      '该任务目前无法结束。',
    );
    activity.status = 'ended';
    return viewActivity(activity, self);
  }

  function checkIn(self, { activityId, nodeId }) {
    const activity = getActivity(self, activityId);
    const node = activity.nodes.find(({ id }) => id === nodeId);
    notFoundUnless(node);
    const notes = activity.notes.get(self);
    if (notes.has(nodeId)) {
      return viewActivity(activity, self);
    }
    conflictUnless(viewActivity(activity, self).status === 'active', '任务当前无法打卡。');
    requireCondition(canCheckIn(node.id), 'FORBIDDEN', '这个地点目前暂停打卡。');
    notes.set(nodeId, { at: clock(), date: businessDate(new Date(clock())) });
    if (Array.from(activity.notes.values()).every((item) => item.size === activity.nodes.length)) {
      activity.status = 'completed';
    }
    return viewActivity(activity, self);
  }

  function visited(self, { activityId, nodeId }) {
    const activity = getActivity(self, activityId);
    const note = activity.notes.get(self).get(nodeId);
    notFoundUnless(note);
    return { title: activity.nodes.find(({ id }) => id === nodeId).name, date: note.date };
  }

  return {
    isFriend,
    visited,
    listActivities(self) {
      return Array.from(activities.values())
        .filter(({ memberIds }) => memberIds.includes(self))
        .reverse()
        .map((item) => viewActivity(item, self));
    },
    removeProfile(id) {
      for (const [key, relation] of relationships) {
        if (relation.from === id || relation.to === id) {
          relationships.delete(key);
        }
      }
      for (const [key, activity] of activities) {
        if (!activity.memberIds.includes(id)) {
          continue;
        }
        if (activity.memberIds.length === 1) {
          activities.delete(key);
        } else {
          activity.notes.set(id, new Map());
          if (['pending', 'active'].includes(activity.status)) {
            activity.status = 'ended';
          }
        }
      }
    },
    snapshot() {
      return {
        relationships: [...relationships],
        activities: [...activities].map(([id, activity]) => [
          id,
          {
            ...activity,
            notes: [...activity.notes].map(([member, notes]) => [member, [...notes]]),
          },
        ]),
      };
    },
    actions: {
      'friend.list': listFriends,
      'friend.request': sendFriendRequest,
      'friend.decide': decideFriendRequest,
      'friend.end': endFriendship,
      'campus.browse': () =>
        Array.from(catalog.values(), (item) => ({
          ...item,
          nodes: item.nodes.map((node) => ({ ...node, available: canCheckIn(node.id) })),
        })),
      'activity.start': start,
      'activity.decide': decide,
      'activity.end': end,
      'activity.checkIn': checkIn,
    },
  };
}

module.exports = { createCollaboration };
