const { businessDate } = require('./date');
const {
  invalidUnless,
  notFoundUnless,
  conflictUnless,
  requireCondition,
} = require('./expansion-contract');

const MAX_TERMINAL_ACTIVITIES = 30;
const TERMINAL_ACTIVITY_STATES = new Set(['completed', 'declined', 'ended', 'expired']);

function createCollaboration({
  clock,
  nextId,
  readProfile,
  templates = [],
  canCheckIn,
  onFriendshipEnded,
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
  const isBlocked = (a, b) => relationships.get(pair(a, b))?.status === 'blocked';
  // Older rows use the original sender as the blocker.
  const blocker = (item) => item.blockedBy || item.from;
  const ongoing = (activity) =>
    ['pending', 'active'].includes(activity.status) && activity.deadline > clock();
  function scrubMissingActivityMembers(activity) {
    const live = activity.memberIds.filter(readProfile);
    if (live.length && live.length < activity.memberIds.length) {
      // Keep the partner's two-person history without retaining the departed account ID.
      activity.memberIds = activity.memberIds.map((id) => (live.includes(id) ? id : null));
      for (const id of activity.notes.keys()) {
        if (!live.includes(id)) {
          activity.notes.delete(id);
        }
      }
      if (!live.includes(activity.from)) {
        activity.from = null;
      }
      if (['pending', 'active'].includes(activity.status)) {
        activity.status = 'ended';
      }
    }
    return live;
  }

  function pruneActivityHistory() {
    const counts = new Map();
    // Map insertion order is the persisted ordering used by the activity history.
    for (const [key, activity] of [...activities].reverse()) {
      const live = scrubMissingActivityMembers(activity);
      if (!live.length) {
        activities.delete(key);
        continue;
      }
      if (['pending', 'active'].includes(activity.status) && activity.deadline <= clock()) {
        activity.status = 'expired';
      }
      if (!TERMINAL_ACTIVITY_STATES.has(activity.status)) {
        continue;
      }
      if (live.some((id) => counts.get(id) === MAX_TERMINAL_ACTIVITIES)) {
        activities.delete(key);
        continue;
      }
      for (const id of live) {
        counts.set(id, (counts.get(id) || 0) + 1);
      }
    }
  }
  const targetProfile = (self, id) => {
    const profile = readProfile(id);
    notFoundUnless(profile);
    invalidUnless(self !== id, '请选择另一位用户。');
    return profile;
  };
  const listFriends = (self) =>
    Array.from(relationships.values())
      .filter((item) => item.from === self || item.to === self)
      .filter(
        (item) =>
          item.status !== 'declined' && (item.status !== 'blocked' || blocker(item) === self),
      )
      .flatMap((item) => {
        const other = readProfile(item.from === self ? item.to : item.from);
        return other
          ? [{ id: other.id, name: other.name, status: item.status, incoming: item.to === self }]
          : [];
      });

  function friendRequestResults(self) {
    return [...relationships.values()]
      .reverse()
      .filter(
        ({ from, status, until }) =>
          from === self && (status === 'accepted' || (status === 'declined' && until > clock())),
      )
      .flatMap(({ to, status }) => {
        const other = readProfile(to);
        return other ? [{ id: to, name: other.name, status }] : [];
      });
  }

  function sendFriendRequest(self, { friendId }) {
    targetProfile(self, friendId);
    const key = pair(self, friendId);
    const relation = relationships.get(key);
    conflictUnless(
      relation?.status !== 'blocked' &&
        !(relation?.status === 'declined' && relation.until > clock()),
      '暂时无法发送申请，请稍后再试。',
    );
    if (relation?.status === 'pending' && relation.to === self) {
      relation.status = 'accepted';
    } else if (!relation || !['pending', 'accepted'].includes(relation.status)) {
      const outgoing = [...relationships.values()].filter(
        (item) => item.from === self && item.status === 'pending',
      ).length;
      requireCondition(outgoing < 20, 'FORBIDDEN', '待回复的好友申请已达 20 条。');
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
      relation.status = 'declined';
      relation.until = clock() + 7 * 86400000;
    }
    return listFriends(self);
  }

  function endFriendship(self, { friendId, block = false }, forceBlock = false) {
    targetProfile(self, friendId);
    const key = pair(self, friendId);
    const relation = relationships.get(key);
    if (relation?.status === 'blocked') {
      return listFriends(self);
    }
    if (block || forceBlock) {
      const declined =
        relation?.status === 'declined' && relation.until > clock() ? relation : undefined;
      relationships.set(key, {
        from: self,
        to: friendId,
        status: 'blocked',
        blockedBy: self,
        ...(declined ? { declined } : {}),
      });
    } else if (
      relation?.status === 'accepted' ||
      (relation?.status === 'pending' && relation.from === self)
    ) {
      relationships.delete(key);
    } else {
      return listFriends(self);
    }
    onFriendshipEnded(self, friendId);
    for (const activity of activities.values()) {
      if (
        activity.memberIds.length === 2 &&
        pair(...activity.memberIds) === key &&
        ongoing(activity)
      ) {
        activity.status = 'ended';
      }
    }
    return listFriends(self);
  }

  function unblock(self, { friendId }) {
    const key = pair(self, friendId);
    const relation = relationships.get(key);
    notFoundUnless(relation?.status === 'blocked' && blocker(relation) === self);
    if (relation.declined?.until > clock()) {
      relationships.set(key, relation.declined);
    } else {
      relationships.delete(key);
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
        completedNodes: [...(notes.get(id)?.keys() || [])],
      })),
    };
  }

  function getActivity(self, id) {
    const activity = activities.get(id);
    notFoundUnless(activity?.memberIds.includes(self));
    return activity;
  }

  const runningCount = (id) =>
    [...activities.values()].filter(
      (activity) =>
        ongoing(activity) &&
        (activity.from === id || (activity.status === 'active' && activity.memberIds.includes(id))),
    ).length;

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
    } else {
      requireCondition(
        template.nodes.every(({ id }) => canCheckIn(id)),
        'FORBIDDEN',
        '这项行动有地点暂停打卡，请重新选择。',
      );
    }
    pruneActivityHistory();
    const memberIds = friendId === undefined ? [self] : [self, friendId];
    requireCondition(runningCount(self) < 10, 'FORBIDDEN', '进行中的行动已达 10 项。');
    const activity = {
      id: nextId(),
      templateId,
      title: template.title,
      nodes: template.nodes.map((node) => ({ ...node })),
      memberIds,
      from: self,
      deadline: friendId === undefined ? Math.max(deadline, now + 6 * 3600000) : deadline,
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
    if (accept) {
      requireCondition(runningCount(self) < 10, 'FORBIDDEN', '进行中的行动已达 10 项。');
    }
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
    isBlocked,
    visited,
    listActivities(self) {
      pruneActivityHistory();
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
        if (!scrubMissingActivityMembers(activity).length) {
          activities.delete(key);
        }
      }
    },
    snapshot() {
      pruneActivityHistory();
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
      'friend.results': friendRequestResults,
      'friend.request': sendFriendRequest,
      'friend.decide': decideFriendRequest,
      'friend.end': endFriendship,
      'friend.block': (self, payload) => endFriendship(self, payload, true),
      'friend.unblock': unblock,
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
