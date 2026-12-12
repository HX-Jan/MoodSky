const { WEATHER_TYPES, LIMITS } = require('./constants');
const { businessDate, canCreateEntry, isBusinessDate } = require('./date');
const { validateJournalInput, REQUEST_ID_PATTERN } = require('./validation');
const {
  AUDIENCES,
  PUBLIC_ACTIONS,
  WORKSPACE_REFRESH,
  workspaceReadPlan,
  NICKNAMES,
  checkedNickname,
  checkedCampusPublication,
  CAMPUS_PUBLICATION_TAGS,
  CUSTOM_TAGS_PER_KIND,
  checkedTagChange,
  customJournalTagLabel,
  cardAudience,
  JOURNAL_CARD_AUDIENCES,
  invalidUnless,
  requireCondition,
  notFoundUnless,
  conflictUnless,
  validateExpansionRequest,
} = require('./expansion-contract');
const { createCollaboration } = require('./expansion-collaboration');

const MAX_CARDS_PER_OWNER = 300;

function createExpansionWorkspace({
  clock = Date.now,
  templates,
  allowExternalCard = () => false,
  allowPublicCardDrafts = true,
  canCheckIn = () => false,
  state = {},
  generateId,
  receiptMaxAge = Infinity,
  receiptInput = (input) => input,
  writeProjection = (_action, data) => data,
  generateFriendCode,
} = {}) {
  let sequence = state.sequence || 0;
  const nextId = generateId || (() => 'mood-' + ++sequence);
  const profiles = new Map(state.profiles);
  const entries = new Map(state.entries);
  const cards = new Map(state.cards);
  const campusPublications = new Map(state.campusPublications);
  const receipts = new Map(
    (state.receipts || []).flatMap(([key, row]) => {
      const at = Array.isArray(row) ? row[2] : row.at;
      if (clock() - at >= receiptMaxAge) {
        return [];
      }
      return [[key, Array.isArray(row) ? row : [row.input, JSON.parse(row.result), at]]];
    }),
  );
  const readProfile = (id) => profiles.get(id);
  const readTags = (id) => readProfile(id)?.customTags || { journal: [], campus: [] };
  const collaboration = createCollaboration({
    clock,
    nextId,
    readProfile,
    templates,
    canCheckIn,
    onFriendshipEnded: (a, b) => {
      removeCardFriend(a, b, { keepExclusions: true });
      removeCardFriend(b, a, { keepExclusions: true });
    },
    state: state.collaboration,
  });

  const ownedEntry = (self, entryId) => {
    const entry = entries.get(entryId);
    notFoundUnless(entry?.owner === self);
    return entry;
  };
  const linkedCards = (entryId) =>
    [...cards.values()].filter(({ sourceId }) => sourceId === entryId);
  function viewEntry({ owner: _owner, ...entry }) {
    const card = linkedCards(entry.id).at(-1);
    return {
      ...entry,
      tags: entry.tags.slice(),
      ...(card
        ? {
            card: {
              id: card.id,
              audience: card.audience,
              friends: card.friends.slice(),
              published: card.published,
              ...(card.withdrawn ? { withdrawn: true } : {}),
              version: card.version,
            },
          }
        : {}),
    };
  }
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
    if (
      collaboration.isBlocked(self, card.owner) ||
      !card.published ||
      !entries.has(card.sourceId) ||
      !allowExternalCard(card)
    ) {
      return false;
    }
    if (card.audience === 'PUBLIC') {
      return true;
    }
    const friend = collaboration.isFriend(self, card.owner);
    if (card.audience === 'FRIENDS_ALL') {
      return friend;
    }
    if (card.audience === 'FRIENDS_INCLUDE') {
      return friend && card.friends.includes(self);
    }
    return card.audience === 'FRIENDS_EXCLUDE' && friend && !card.friends.includes(self);
  };
  function viewCard(
    self,
    { id, owner, sourceId, audience, friends, fields, privateNote, published, withdrawn, version },
  ) {
    return {
      id,
      fields:
        owner === self
          ? { ...fields, ...(privateNote ? { note: privateNote } : {}) }
          : {
              ...(fields.weather === undefined ? {} : { weather: fields.weather }),
              ...(fields.date === undefined ? {} : { date: fields.date }),
              ...(fields.place === undefined ? {} : { place: fields.place }),
            },
      author: readProfile(owner)?.name || '',
      mine: owner === self,
      ...(owner === self
        ? {
            sourceId,
            sourceDate: entries.get(sourceId)?.date,
            audience,
            friends: friends.slice(),
            published,
            ...(withdrawn ? { withdrawn } : {}),
            version,
          }
        : {}),
    };
  }

  function checkedJournalInput(self, payload, originalTags = []) {
    const { tags = [] } = payload;
    invalidUnless(
      Array.isArray(tags) &&
        tags.length <= LIMITS.journalTags &&
        new Set(tags).size === tags.length,
      '日记标签数量或内容无效。',
    );
    const presets = tags.filter((tag) => {
      const name = customJournalTagLabel(tag);
      if (!name) {
        return true;
      }
      invalidUnless(
        readTags(self).journal.includes(name) || originalTags.includes(tag),
        '这个日记标签已移除，请重新选择。',
      );
      return false;
    });
    return { ...validateJournalInput({ ...payload, tags: presets }), tags: tags.slice() };
  }

  function requireCardCapacity(self) {
    requireCondition(
      [...cards.values()].filter(({ owner }) => owner === self).length < MAX_CARDS_PER_OWNER,
      'FORBIDDEN',
      '天气卡已达 300 张。',
    );
  }

  function entryCardDraft(self, entry, current, audience, friends) {
    if (audience === undefined) {
      invalidUnless(friends === undefined, '请先选择可见范围。');
      return null;
    }
    const selected = cardAudience(
      audience,
      friends,
      (id) => collaboration.isFriend(self, id),
      JOURNAL_CARD_AUDIENCES,
    );
    if (!current) {
      requireCardCapacity(self);
    }
    const card = {
      owner: self,
      audience,
      friends: selected,
      fields: {
        weather: entry.weather,
        date: entry.date,
        ...(entry.visit ? { place: entry.visit } : {}),
      },
      includePlace: true,
      published: audience !== 'SELF',
      version: (current?.version || 0) + 1,
    };
    requireCondition(
      !card.published || allowExternalCard(card),
      'FORBIDDEN',
      '当前环境未开放好友可见。请选择仅自己可见后再保存。',
    );
    const privateNote = current?.privateNote || current?.fields.note;
    return privateNote ? { ...card, privateNote } : card;
  }

  function saveEntryCard(entryId, linked, draft) {
    const id = linked.at(-1)?.id || nextId();
    cards.set(id, { ...draft, id, sourceId: entryId });
    // Older clients could create more than one card per journal. Keep those IDs
    // for the owner, while ensuring prior sharing cannot outlive the new choice.
    for (const previous of linked.slice(0, -1)) {
      if (previous.published) {
        previous.published = false;
        previous.withdrawn = true;
        previous.version += 1;
      }
    }
  }

  function createEntry(self, { visit, cardAudience: audience, cardFriends, ...payload }) {
    const input = checkedJournalInput(self, {
      ...payload,
      expectedVersion: 0,
    });
    delete input.expectedVersion;
    invalidUnless(canCreateEntry(input.date, new Date(clock())), '只能记录今天或最近 29 天。');
    const existing = [...entries.values()].filter(({ owner }) => owner === self);
    requireCondition(
      existing.length < 300 && existing.filter(({ date }) => date === input.date).length < 20,
      'FORBIDDEN',
      '日记已达上限（每天 20 条，共 300 条）。',
    );
    const checkedIn = visit ? collaboration.visited(self, visit) : null;
    invalidUnless(!checkedIn || checkedIn.date === input.date, '只能关联同一天的打卡。');
    const created = {
      ...input,
      ...(checkedIn ? { visit: checkedIn.title } : {}),
      owner: self,
      createdAt: clock(),
      version: 1,
    };
    const draft = entryCardDraft(self, created, undefined, audience, cardFriends);
    created.id = nextId();
    entries.set(created.id, created);
    if (draft) {
      saveEntryCard(created.id, [], draft);
    }
    return viewEntry(created);
  }

  function updateEntry(self, { entryId, cardAudience: audience, cardFriends, ...payload }) {
    const entry = ownedEntry(self, entryId);
    const { expectedVersion, ...input } = checkedJournalInput(self, payload, entry.tags);
    conflictUnless(entry.version === expectedVersion, '这条日记已更新，请重新查看。');
    invalidUnless(input.date === entry.date, '编辑时保留原记录日期。');
    const updated = { ...entry, ...input, version: entry.version + 1 };
    if (input.weatherName === undefined) {
      delete updated.weatherName;
    }
    const linked = linkedCards(entryId);
    const draft = entryCardDraft(self, updated, linked.at(-1), audience, cardFriends);
    entries.set(entryId, updated);
    if (draft) {
      saveEntryCard(entryId, linked, draft);
    } else {
      syncCardWeather(linked, updated.weather);
    }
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

  function listDays(self, { month }) {
    invalidUnless(
      month === undefined || (typeof month === 'string' && /^\d{4}-(0[1-9]|1[0-2])$/.test(month)),
      '请选择有效月份。',
    );
    const days = new Map();
    for (const entry of entries.values()) {
      if (entry.owner !== self || (month && !entry.date.startsWith(month + '-'))) {
        continue;
      }
      const previous = days.get(entry.date);
      const latest =
        !previous || entry.createdAt >= previous.latest.createdAt ? entry : previous.latest;
      const distribution = previous?.distribution || {};
      distribution[entry.weather] = (distribution[entry.weather] || 0) + 1;
      days.set(entry.date, { latest, count: (previous?.count || 0) + 1, distribution });
    }
    return Array.from(days.values(), ({ latest, count, distribution }) => ({
      date: latest.date,
      weather: latest.weather,
      ...(latest.weatherName === undefined ? {} : { weatherName: latest.weatherName }),
      count,
      ...(month ? { distribution } : {}),
    })).sort((a, b) => b.date.localeCompare(a.date));
  }

  function linkVisit(self, { entryId, expectedVersion, activityId, nodeId }) {
    const entry = ownedEntry(self, entryId);
    conflictUnless(entry.version === expectedVersion, '这条日记已更新，请重新查看。');
    const visit = collaboration.visited(self, { activityId, nodeId });
    invalidUnless(visit.date === entry.date, '只能关联同一天的打卡。');
    const updated = { ...entry, visit: visit.title, version: entry.version + 1 };
    entries.set(entryId, updated);
    syncCardPlace(updated);
    return viewEntry(updated);
  }

  function unlinkVisit(self, { entryId, expectedVersion }) {
    const entry = ownedEntry(self, entryId);
    conflictUnless(entry.version === expectedVersion, '这条日记已更新，请重新查看。');
    const updated = { ...entry };
    delete updated.visit;
    updated.version += 1;
    entries.set(entryId, updated);
    syncCardPlace(updated);
    return viewEntry(updated);
  }

  function syncCardWeather(linked, weather) {
    for (const card of linked) {
      if (card.fields.weather && card.fields.weather !== weather) {
        card.fields.weather = weather;
        card.version += 1;
      }
    }
  }

  function syncCardPlace(entry) {
    for (const card of linkedCards(entry.id)) {
      // Older drafts may not record a choice. Adding a place requires a saved opt-in.
      if (entry.visit && card.includePlace === true) {
        card.fields.place = entry.visit;
      } else {
        delete card.fields.place;
      }
      if (card.published && !Object.keys(card.fields).length) {
        card.published = false;
        card.withdrawn = true;
      }
      card.version += 1;
    }
  }

  function removeCardFriend(owner, friend, { keepExclusions = false } = {}) {
    for (const card of cards.values()) {
      if (
        (owner !== undefined && card.owner !== owner) ||
        !card.friends.includes(friend) ||
        (keepExclusions && card.audience === 'FRIENDS_EXCLUDE')
      ) {
        continue;
      }
      card.friends = card.friends.filter((id) => id !== friend);
      if (card.audience === 'FRIENDS_INCLUDE' && !card.friends.length && card.published) {
        card.published = false;
        card.withdrawn = true;
      }
      card.version += 1;
    }
  }

  function cardContent(
    self,
    { sourceId, audience, friends, includeWeather, includeDate, includePlace, note = '' },
  ) {
    const entry = ownedEntry(self, sourceId);
    const selected = cardAudience(
      audience,
      friends,
      (id) => collaboration.isFriend(self, id),
      allowPublicCardDrafts ? AUDIENCES : JOURNAL_CARD_AUDIENCES,
    );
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
    invalidUnless(!content.fields.note || content.audience === 'SELF', '天气卡短句仅自己可见。');
    if (!previous) {
      conflictUnless(
        payload.expectedVersion === undefined || payload.expectedVersion === 0,
        '卡片已更新，请重新查看。',
      );
      requireCardCapacity(self);
    }
    const id = previous?.id || nextId();
    const card = {
      ...content,
      ...(payload.includePlace === true ? { includePlace: true } : {}),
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
    const source = ownedEntry(self, card.sourceId);
    conflictUnless(
      Object.keys(card.fields).length > 0 &&
        (!card.fields.weather || card.fields.weather === source.weather) &&
        (!card.fields.place || card.fields.place === source.visit),
      '日记内容已修改，请重新保存天气卡。',
    );
    requireCondition(
      card.audience === 'SELF' || allowExternalCard(card),
      'FORBIDDEN',
      '当前环境未开放对外发布，草稿已保留。',
    );
    card.published = true;
    delete card.withdrawn;
    card.version += 1;
    return viewCard(self, card);
  }

  function revokeCard(self, { cardId, expectedVersion }) {
    const card = ownedCard(self, cardId);
    conflictUnless(card.version === expectedVersion, '卡片已更新，请重新查看。');
    card.published = false;
    card.withdrawn = true;
    card.version += 1;
    return viewCard(self, card);
  }

  function deleteCard(self, { cardId, expectedVersion }) {
    const card = ownedCard(self, cardId);
    conflictUnless(card.version === expectedVersion, '卡片已更新，请重新查看。');
    cards.delete(cardId);
    return { id: cardId };
  }

  function updateProfile(self, { nickname, nicknameKey, avatarWeather }) {
    const profile = readProfile(self);
    invalidUnless(
      nicknameKey === undefined || (nickname === undefined && NICKNAMES.includes(nicknameKey)),
      '请选择列表中的昵称。',
    );
    invalidUnless(
      avatarWeather === undefined ||
        avatarWeather === '' ||
        WEATHER_TYPES.some(({ code }) => code === avatarWeather),
      '请选择内置天气头像。',
    );
    const name = nickname === undefined ? (nicknameKey ?? profile.name) : checkedNickname(nickname);
    const updated = {
      ...profile,
      name,
      ...(nicknameKey === undefined ? {} : { nicknameKey }),
      ...(avatarWeather === undefined ? {} : { avatarWeather }),
    };
    if (nickname !== undefined) {
      delete updated.nicknameKey;
    }
    profiles.set(self, updated);
    return readProfile(self);
  }

  function rotateFriendCode(self) {
    requireCondition(generateFriendCode, 'FORBIDDEN', '暂时无法更换好友码。');
    const profile = readProfile(self);
    const friendCode = generateFriendCode();
    profiles.set(self, { ...profile, friendCode });
    return { saved: true };
  }

  function saveTag(self, payload) {
    const { kind, name, previous } = checkedTagChange(payload);
    const library = readTags(self);
    const labels = library[kind];
    if (previous === undefined) {
      requireCondition(
        labels.includes(name) || labels.length < CUSTOM_TAGS_PER_KIND,
        'FORBIDDEN',
        '此类自定义标签已达 20 个。',
      );
    } else {
      notFoundUnless(labels.includes(previous));
      conflictUnless(previous === name || !labels.includes(name), '已有同名的自定义标签。');
    }
    const updated =
      previous === undefined
        ? [...new Set([...labels, name])]
        : labels.map((label) => (label === previous ? name : label));
    profiles.set(self, { ...readProfile(self), customTags: { ...library, [kind]: updated } });
    return { saved: true };
  }

  function deleteTag(self, payload) {
    const { kind, name } = checkedTagChange(payload);
    const library = readTags(self);
    notFoundUnless(library[kind].includes(name));
    profiles.set(self, {
      ...readProfile(self),
      customTags: { ...library, [kind]: library[kind].filter((label) => label !== name) },
    });
    return { deleted: true };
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

  const viewCampusPublication = ({ owner: _owner, ...publication }) => ({
    ...publication,
    tags: publication.tags.slice(),
  });
  function listCampusPublications(self) {
    const mine = [];
    const recommendations = [];
    for (const publication of [...campusPublications.values()].reverse()) {
      const { owner } = publication;
      if (owner === self) {
        mine.push(viewCampusPublication(publication));
      } else if (readProfile(owner) && !collaboration.isBlocked(self, owner)) {
        recommendations.push(viewCampusPublication(publication));
      }
    }
    return { mine, recommendations };
  }

  function campusPublicationInput(self, payload) {
    const content = checkedCampusPublication(payload);
    invalidUnless(
      content.tags.every(
        (tag) => CAMPUS_PUBLICATION_TAGS.includes(tag) || readTags(self).campus.includes(tag),
      ),
      '请选择你已有的活动标签。',
    );
    return content;
  }

  function publishCampusPlace(self, payload) {
    const content = campusPublicationInput(self, payload);
    requireCondition(
      [...campusPublications.values()].filter(({ owner }) => owner === self).length < 10,
      'FORBIDDEN',
      '最多保留 10 条校园地点发布，可先撤回旧发布。',
    );
    const publication = { id: nextId(), owner: self, ...content };
    campusPublications.set(publication.id, publication);
    return viewCampusPublication(publication);
  }

  function deleteCampusPublication(self, { id }) {
    notFoundUnless(campusPublications.get(id)?.owner === self);
    campusPublications.delete(id);
    return { deleted: true };
  }

  const writes = {
    'journal.createEntry': createEntry,
    'journal.updateEntry': updateEntry,
    'journal.deleteEntry': deleteEntry,
    'journal.linkVisit': linkVisit,
    'journal.unlinkVisit': unlinkVisit,
    'profile.update': updateProfile,
    'profile.saveTag': saveTag,
    'profile.deleteTag': deleteTag,
    'account.rotateFriendCode': rotateFriendCode,
    'weatherCard.save': saveCard,
    'weatherCard.publish': publishCard,
    'weatherCard.revoke': revokeCard,
    'weatherCard.delete': deleteCard,
    'campus.publishPlace': publishCampusPlace,
    'campus.deletePublication': deleteCampusPublication,
    ...Object.fromEntries(
      Object.entries(collaboration.actions).filter(([key]) =>
        [
          'friend.request',
          'friend.decide',
          'friend.end',
          'friend.block',
          'friend.unblock',
          'activity.start',
          'activity.decide',
          'activity.end',
          'activity.checkIn',
        ].includes(key),
      ),
    ),
  };
  const reads = {
    [WORKSPACE_REFRESH]: (self, payload) =>
      Object.fromEntries(
        workspaceReadPlan(payload).map(([key, action, input]) => [key, reads[action](self, input)]),
      ),
    'account.me': readProfile,
    'profile.tags': (self) => {
      const { journal, campus } = readTags(self);
      return { journal: journal.slice(), campus: campus.slice() };
    },
    'journal.listDay': listDay,
    'journal.days': listDays,
    'weatherCard.preview': cardContent,
    'weatherCard.get': getCard,
    'weatherCard.list': listCards,
    'friend.list': collaboration.actions['friend.list'],
    'friend.results': collaboration.actions['friend.results'],
    'friend.lookup': (self, { code }) => {
      invalidUnless(
        typeof code === 'string' && /^[a-f0-9]{16}$/i.test(code),
        '请输入有效的好友码。',
      );
      const found = [...profiles.values()].find(
        (profile) => profile.friendCode === code.toLowerCase(),
      );
      notFoundUnless(found && found.id !== self && !collaboration.isBlocked(self, found.id));
      return { id: found.id, name: found.name };
    },
    'account.export': (self) => ({
      profile: readProfile(self),
      friends: collaboration.actions['friend.list'](self)
        .filter(({ status }) => status !== 'blocked')
        .map(({ name, status, incoming }) => ({ name, status, incoming })),
      blocked: collaboration.actions['friend.list'](self)
        .filter(({ status }) => status === 'blocked')
        .map(({ name }) => ({ name })),
      entries: [...entries.values()].filter(({ owner }) => owner === self).map(viewEntry),
      cards: listCards(self).filter(({ mine }) => mine),
      activities: collaboration.listActivities(self).map(({ title, status, deadline, nodes }) => ({
        title,
        status,
        deadline,
        nodes,
      })),
      campusPublications: listCampusPublications(self).mine,
    }),
    'activity.list': (self) =>
      collaboration.listActivities(self).map((activity) => ({
        ...activity,
        nodes: activity.nodes.map((node) => ({ ...node, available: canCheckIn(node.id) })),
      })),
    'campus.browse': collaboration.actions['campus.browse'],
    'campus.publications': listCampusPublications,
  };

  const writeKey = (self, requestId) => JSON.stringify([self, requestId]);
  const writeInput = (action, payload) => receiptInput(JSON.stringify([action, payload]));
  function checkedReceipt(key, input) {
    const receipt = receipts.get(key);
    if (receipt) {
      conflictUnless(receipt[0] === input, '同一请求标识不能提交不同的操作。');
    }
    return receipt;
  }

  return {
    campusPublicationInput,
    hasReceipt(self, { action, requestId, payload }) {
      return Boolean(checkedReceipt(writeKey(self, requestId), writeInput(action, payload)));
    },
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
      for (const [key, publication] of campusPublications) {
        if (publication.owner === id) {
          campusPublications.delete(key);
        }
      }
      // Stored projections can mention the departing account. Remove its own receipts
      // and any projection that refers to it.
      for (const [key, row] of receipts) {
        if (JSON.parse(key)[0] === id || JSON.stringify(row[1]).includes(id)) {
          receipts.delete(key);
        }
      }
      removeCardFriend(undefined, id);
      collaboration.removeProfile(id);
    },
    snapshot() {
      return {
        sequence,
        profiles: [...profiles],
        entries: [...entries],
        cards: [...cards],
        campusPublications: [...campusPublications],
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
      const key = writeKey(self, requestId);
      const input = writeInput(action, payload);
      const receipt = checkedReceipt(key, input);
      if (receipt) {
        return JSON.parse(JSON.stringify(receipt[1]));
      }
      const result = writeProjection(action, writes[action](self, payload));
      receipts.set(key, [input, JSON.parse(JSON.stringify(result)), clock()]);
      return result;
    },
    today: () => businessDate(new Date(clock())),
  };
}

module.exports = { createExpansionWorkspace };
