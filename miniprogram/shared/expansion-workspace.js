const { businessDate, canCreateEntry, isBusinessDate } = require('./date');
const { validateJournalInput, REQUEST_ID_PATTERN } = require('./validation');
const {
  PUBLIC_ACTIONS,
  cardAudience,
  invalidUnless,
  requireCondition,
  notFoundUnless,
  conflictUnless,
  validateExpansionRequest,
} = require('./expansion-contract');
const { createCollaboration } = require('./expansion-collaboration');

function createExpansionWorkspace({
  clock = Date.now,
  templates,
  allowExternalCard = () => false,
  canCheckIn = () => false,
  state = {},
  generateId,
  receiptMaxAge = Infinity,
  receiptInput = (input) => input,
  writeProjection = (_action, data) => data,
} = {}) {
  let sequence = state.sequence || 0;
  const nextId = generateId || (() => 'mood-' + ++sequence);
  const profiles = new Map(state.profiles);
  const entries = new Map(state.entries);
  const cards = new Map(state.cards);
  const receipts = new Map(
    (state.receipts || []).filter(([, row]) => clock() - row.at < receiptMaxAge),
  );
  const readProfile = (id) => profiles.get(id);
  const collaboration = createCollaboration({
    clock,
    nextId,
    readProfile,
    templates,
    canCheckIn,
    state: state.collaboration,
  });

  const ownedEntry = (self, entryId) => {
    const entry = entries.get(entryId);
    notFoundUnless(entry?.owner === self);
    return entry;
  };
  const viewEntry = ({ owner: _owner, ...entry }) => ({ ...entry, tags: entry.tags.slice() });
  const ownedCard = (self, cardId) => {
    const card = cards.get(cardId);
    notFoundUnless(card?.owner === self);
    return card;
  };
  const visibleCard = (self, card) => {
    if (!card) {
      return false;
    }
    if (card.owner === self) {
      return true;
    }
    if (!card.published || !entries.has(card.sourceId) || !allowExternalCard(card)) {
      return false;
    }
    if (card.audience === 'PUBLIC') {
      return true;
    }
    const friend = collaboration.isFriend(self, card.owner);
    if (card.audience === 'FRIENDS_INCLUDE') {
      return friend && card.friends.includes(self);
    }
    return card.audience === 'FRIENDS_EXCLUDE' && friend && !card.friends.includes(self);
  };
  function viewCard(self, { id, owner, sourceId, audience, friends, fields, published, version }) {
    return {
      id,
      fields: { ...fields },
      author: readProfile(owner)?.name || '',
      mine: owner === self,
      ...(owner === self
        ? {
            sourceId,
            sourceDate: entries.get(sourceId)?.date,
            audience,
            friends: friends.slice(),
            published,
            version,
          }
        : {}),
    };
  }

  function createEntry(self, { visit, ...payload }) {
    const input = validateJournalInput({
      ...payload,
      expectedVersion: 0,
    });
    delete input.expectedVersion;
    invalidUnless(canCreateEntry(input.date, new Date(clock())), '只能记录今天或最近 29 天。');
    const checkedIn = visit ? collaboration.visited(self, visit) : null;
    invalidUnless(!checkedIn || checkedIn.date === input.date, '只能关联同一天的打卡。');
    const id = nextId();
    const created = {
      ...input,
      ...(checkedIn ? { visit: checkedIn.title } : {}),
      id,
      owner: self,
      createdAt: clock(),
      version: 1,
    };
    entries.set(id, created);
    return viewEntry(created);
  }

  function updateEntry(self, { entryId, ...payload }) {
    const entry = ownedEntry(self, entryId);
    const { expectedVersion, ...input } = validateJournalInput(payload);
    conflictUnless(entry.version === expectedVersion, '这条日记已更新，请重新查看。');
    invalidUnless(input.date === entry.date, '编辑时保留原记录日期。');
    const updated = { ...entry, ...input, version: entry.version + 1 };
    if (input.weatherName === undefined) {
      delete updated.weatherName;
    }
    entries.set(entryId, updated);
    return viewEntry(updated);
  }

  function deleteEntry(self, { entryId, expectedVersion }) {
    const entry = ownedEntry(self, entryId);
    conflictUnless(entry.version === expectedVersion, '这条日记已更新，请重新查看。');
    entries.delete(entryId);
    for (const [id, card] of cards) {
      if (card.sourceId === entryId) {
        cards.delete(id);
      }
    }
    return { id: entryId };
  }

  function listDay(self, { date }) {
    invalidUnless(isBusinessDate(date), '请选择有效日期。');
    return Array.from(entries.values())
      .filter((entry) => entry.owner === self && entry.date === date)
      .map(viewEntry);
  }

  function listDays(self) {
    const days = new Map();
    for (const entry of entries.values()) {
      if (entry.owner === self) {
        days.set(entry.date, {
          date: entry.date,
          weather: entry.weather,
          ...(entry.weatherName === undefined ? {} : { weatherName: entry.weatherName }),
          count: (days.get(entry.date)?.count || 0) + 1,
        });
      }
    }
    return Array.from(days.values()).sort((a, b) => b.date.localeCompare(a.date));
  }

  function linkVisit(self, { entryId, expectedVersion, activityId, nodeId }) {
    const entry = ownedEntry(self, entryId);
    conflictUnless(entry.version === expectedVersion, '这条日记已更新，请重新查看。');
    const visit = collaboration.visited(self, { activityId, nodeId });
    invalidUnless(visit.date === entry.date, '只能关联同一天的打卡。');
    const updated = { ...entry, visit: visit.title, version: entry.version + 1 };
    entries.set(entryId, updated);
    return viewEntry(updated);
  }

  function cardContent(
    self,
    { sourceId, audience, friends, includeWeather, includeDate, includePlace, note = '' },
  ) {
    const entry = ownedEntry(self, sourceId);
    const selected = cardAudience(audience, friends, (id) => collaboration.isFriend(self, id));
    invalidUnless(
      typeof note === 'string' && Array.from(note).length <= 120,
      '短句最多 120 个字。',
    );
    const fields = {
      ...(includeWeather === true ? { weather: entry.weather } : {}),
      ...(includeDate === true ? { date: entry.date } : {}),
      ...(includePlace === true && entry.visit ? { place: entry.visit } : {}),
      ...(note.trim() ? { note: note.trim() } : {}),
    };
    invalidUnless(Object.keys(fields).length > 0, '请至少选择一项要展示的内容。');
    return { sourceId, audience, friends: selected, fields };
  }

  function saveCard(self, payload) {
    const content = cardContent(self, payload);
    const previous = payload.cardId === undefined ? null : ownedCard(self, payload.cardId);
    if (previous) {
      conflictUnless(previous.version === payload.expectedVersion, '卡片已更新，请重新查看。');
      invalidUnless(previous.sourceId === content.sourceId, '请为另一条日记重新制作卡片。');
    }
    const id = previous?.id || nextId();
    const card = {
      ...content,
      id,
      owner: self,
      version: (previous?.version || 0) + 1,
      published: false,
    };
    cards.set(id, card);
    return viewCard(self, card);
  }

  function publishCard(self, { cardId, expectedVersion }) {
    const card = ownedCard(self, cardId);
    conflictUnless(card.version === expectedVersion, '卡片已更新，请重新查看。');
    cardAudience(card.audience, card.friends, (id) => collaboration.isFriend(self, id));
    requireCondition(
      card.audience === 'SELF' || allowExternalCard(card),
      'FORBIDDEN',
      '当前环境未开放对外发布，草稿已保留。',
    );
    card.published = true;
    card.version += 1;
    return viewCard(self, card);
  }

  function revokeCard(self, { cardId, expectedVersion }) {
    const card = ownedCard(self, cardId);
    conflictUnless(card.version === expectedVersion, '卡片已更新，请重新查看。');
    card.published = false;
    card.version += 1;
    return viewCard(self, card);
  }

  function getCard(self, { cardId }) {
    const card = cards.get(cardId);
    notFoundUnless(visibleCard(self, card));
    return viewCard(self, card);
  }

  function listCards(self) {
    return Array.from(cards.values())
      .filter(
        (card) =>
          (card.owner === self || collaboration.isFriend(self, card.owner)) &&
          visibleCard(self, card),
      )
      .reverse()
      .map((card) => viewCard(self, card));
  }

  const writes = {
    'journal.createEntry': createEntry,
    'journal.updateEntry': updateEntry,
    'journal.deleteEntry': deleteEntry,
    'journal.linkVisit': linkVisit,
    'weatherCard.save': saveCard,
    'weatherCard.publish': publishCard,
    'weatherCard.revoke': revokeCard,
    ...Object.fromEntries(
      Object.entries(collaboration.actions).filter(([key]) =>
        [
          'friend.request',
          'friend.decide',
          'friend.end',
          'activity.start',
          'activity.decide',
          'activity.end',
          'activity.checkIn',
        ].includes(key),
      ),
    ),
  };
  const reads = {
    'account.me': readProfile,
    'journal.listDay': listDay,
    'journal.days': listDays,
    'weatherCard.preview': cardContent,
    'weatherCard.get': getCard,
    'weatherCard.list': listCards,
    'friend.list': collaboration.actions['friend.list'],
    'friend.lookup': (self, { code }) => {
      invalidUnless(
        typeof code === 'string' && /^[a-f0-9]{16}$/i.test(code),
        '请输入有效的好友码。',
      );
      const found = [...profiles.values()].find(
        (profile) => profile.friendCode === code.toLowerCase(),
      );
      notFoundUnless(found && found.id !== self);
      return { id: found.id, name: found.name };
    },
    'account.export': (self) => ({
      entries: [...entries.values()].filter(({ owner }) => owner === self).map(viewEntry),
      cards: listCards(self).filter(({ mine }) => mine),
      activities: collaboration.listActivities(self).map(({ title, status, deadline, nodes }) => ({
        title,
        status,
        deadline,
        nodes,
      })),
    }),
    'activity.list': (self) =>
      collaboration.listActivities(self).map((activity) => ({
        ...activity,
        nodes: activity.nodes.map((node) => ({ ...node, available: canCheckIn(node.id) })),
      })),
    'campus.browse': collaboration.actions['campus.browse'],
  };

  return {
    addProfile(id, name, friendCode) {
      profiles.set(id, Object.freeze({ id, name, ...(friendCode ? { friendCode } : {}) }));
    },
    removeProfile(id) {
      profiles.delete(id);
      for (const [key, entry] of entries) {
        if (entry.owner === id) {
          entries.delete(key);
        }
      }
      for (const [key, card] of cards) {
        if (card.owner === id) {
          cards.delete(key);
        }
      }
      // Stored projections can mention the departing account. Remove its own receipts
      // and any projection that refers to it.
      for (const [key, row] of receipts) {
        if (row.owner === id || row.result.includes(id)) {
          receipts.delete(key);
        }
      }
      collaboration.removeProfile(id);
    },
    snapshot() {
      return {
        sequence,
        profiles: [...profiles],
        entries: [...entries],
        cards: [...cards],
        receipts: [...receipts],
        collaboration: collaboration.snapshot(),
      };
    },
    dispatch(self, request) {
      const payload = validateExpansionRequest(request);
      const { action, requestId } = request;
      if (!PUBLIC_ACTIONS.includes(action)) {
        requireCondition(profiles.has(self), 'UNAUTHENTICATED', '请先登录 MoodSky。');
      }
      if (Object.prototype.hasOwnProperty.call(reads, action)) {
        return reads[action](self, payload);
      }
      requireCondition(
        Object.prototype.hasOwnProperty.call(writes, action),
        'ACTION_NOT_FOUND',
        '功能入口不存在。',
      );
      invalidUnless(
        typeof requestId === 'string' && REQUEST_ID_PATTERN.test(requestId),
        '请求标识无效。',
      );
      const key = JSON.stringify([self, requestId]);
      const input = receiptInput(JSON.stringify([action, payload]));
      const receipt = receipts.get(key);
      if (receipt) {
        conflictUnless(receipt.input === input, '同一请求标识不能提交不同的操作。');
        return JSON.parse(receipt.result);
      }
      const result = writeProjection(action, writes[action](self, payload));
      receipts.set(key, { input, result: JSON.stringify(result), at: clock(), owner: self });
      return result;
    },
    today: () => businessDate(new Date(clock())),
  };
}

module.exports = { createExpansionWorkspace };
