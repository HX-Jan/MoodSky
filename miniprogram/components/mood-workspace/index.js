const environment = require('../../config/environment.local');
const { getWorkspace } = require('../../modules/expansion/workspace-client');
const { expansionLoginUrl } = require('../../modules/expansion/login-return');
const { isBusinessDate, canCreateEntry } = require('../../shared/date');
const {
  isPageNavigationBlocked,
  navigateOnce,
  resetPageNavigation,
  pausePageNavigation,
} = require('../../modules/system/page-navigation');
const { backOrHome } = require('../../modules/system/navigation');
const { syncLeaveGuard } = require('../../modules/system/leave-guard');
const { openSillShortcut } = require('../../modules/garden/sill-navigation');
const { WEATHER_TYPES, JOURNAL_TAGS, LIMITS, APP_VERSION } = require('../../shared/constants');
const { checkHealth } = require('../../modules/system/health');
const { AppError } = require('../../shared/result');
const { isObject } = require('../../shared/validation');
const { openPrivacyContract } = require('../../modules/system/privacy');
const {
  TEMPLATES,
  CAMPUS_DURATION_RANGES,
  filterCampusCatalogue,
} = require('../../shared/expansion-campus');
const {
  AUDIENCES,
  JOURNAL_CARD_AUDIENCES,
  checkedNickname,
  NICKNAME_LIMIT,
  CAMPUS_PUBLICATION_TAGS,
  CAMPUS_PUBLICATION_LIMITS,
  CUSTOM_TAG_LIMIT,
  CUSTOM_JOURNAL_TAG_PREFIX,
  TAG_KINDS,
  checkedTagChange,
  customJournalTagLabel,
  checkedCampusPublication,
} = require('../../shared/expansion-contract');
const { weatherLabel } = require('../../shared/weather');

const AVATAR_WEATHERS = WEATHER_TYPES.filter(({ code }) => code !== 'CUSTOM');

const STATUS = {
  active: '进行中',
  completed: '已完成',
  declined: '已拒绝',
  ended: '已结束',
  expired: '已过期',
};
const DAY = 24 * 60 * 60 * 1000;
const BUSINESS_TIME_OFFSET_MS = 8 * 60 * 60 * 1000;
const DEADLINE_STEP_MS = 2 * 60 * 60 * 1000;
const DEADLINE_LEAD_MS = 30 * 60 * 1000;
const addFriendIntents = new WeakMap();
const PROFILE_SECTION_URL = '/pages/me/section/index?section=';
const CLIENT_BUILD = /^[a-f0-9]{40}$/.test(environment.buildCommit) ? environment.buildCommit : '';

// The Mini Program runtime applies dotted setData paths in place.
function newEntryDraft() {
  return {
    weather: '',
    weatherName: '',
    text: '',
    tags: [],
    cardAudience: 'SELF',
    cardFriends: [],
  };
}

function newCampusDraft() {
  return { place: '', tags: [], description: '', tip: '', duration: '' };
}

function journalTagOptions(library, selected = []) {
  const custom = new Set([
    ...library.journal,
    ...selected.map(customJournalTagLabel).filter(Boolean),
  ]);
  return [
    ...JOURNAL_TAGS,
    ...[...custom].map((label) => ({ id: CUSTOM_JOURNAL_TAG_PREFIX + label, label })),
  ];
}

function campusPublicationInput({ duration, ...draft }) {
  return checkedCampusPublication({
    ...draft,
    ...(duration.trim() ? { duration: Number(duration) } : {}),
  });
}

function cardVisibilityLabel(card) {
  if (!card.published || card.audience === 'SELF') {
    return '仅自己可见';
  }
  return AUDIENCES.find(({ id }) => id === card.audience)?.label || '';
}

function clipboardDeclarationUnavailable(error) {
  return (
    Number(error?.errno) === 112 ||
    /not declared in the privacy agreement/i.test(error?.errMsg || '')
  );
}

function friendCodePlatformCall(invoke, timeout) {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error('Clipboard request timed out')), timeout);
    try {
      invoke({
        success: (result) => {
          clearTimeout(timer);
          resolve(result);
        },
        fail: (error) => {
          clearTimeout(timer);
          reject(error);
        },
      });
    } catch (error) {
      clearTimeout(timer);
      reject(error);
    }
  });
}

function presentEntry(entry) {
  const label = weatherLabel(entry.weather, entry.weatherName);
  const tagLabels = (entry.tags || [])
    .map((id) => JOURNAL_TAGS.find((tag) => tag.id === id)?.label || customJournalTagLabel(id))
    .filter(Boolean);
  const display = {
    ...entry,
    label,
    tagLabels,
    shortTags: tagLabels.slice(0, 2),
    cardLabel: entry.card ? cardVisibilityLabel(entry.card) : '',
  };
  const created = new Date(
    Number.isFinite(entry.createdAt) ? entry.createdAt + BUSINESS_TIME_OFFSET_MS : NaN,
  );
  if (!Number.isFinite(created.getTime())) {
    return display;
  }
  const timestamp = created.toISOString();
  const time = timestamp.slice(11, 16);
  const savedDate = timestamp.slice(0, 10);
  const createdTime =
    savedDate === entry.date ? time : '补记 ' + savedDate.slice(5).replace('-', '/') + ' ' + time;
  return { ...display, createdTime };
}

function formatDeadline(deadline, today) {
  const shifted = deadline + BUSINESS_TIME_OFFSET_MS;
  const midnight = shifted % DAY === 0;
  const iso = new Date(midnight ? shifted - DAY : shifted).toISOString();
  const day = iso.slice(0, 10);
  const daysAway = (Date.parse(day) - Date.parse(today)) / DAY;
  const dayLabel = ['今天', '明天', '后天'][daysAway] || day.slice(5).replace('-', '月') + '日';
  return dayLabel + ' ' + (midnight ? '24:00' : iso.slice(11, 16)) + ' 前';
}

function deadlineOptions(now, today) {
  const localTime = now + BUSINESS_TIME_OFFSET_MS;
  const last = (Math.floor(localTime / DAY) + 3) * DAY - BUSINESS_TIME_OFFSET_MS;
  const first =
    Math.ceil((localTime + DEADLINE_LEAD_MS) / DEADLINE_STEP_MS) * DEADLINE_STEP_MS -
    BUSINESS_TIME_OFFSET_MS;
  const options = [];
  for (let deadline = first; deadline <= last; deadline += DEADLINE_STEP_MS) {
    options.push({ deadline, label: formatDeadline(deadline, today) });
  }
  return options;
}

function presentActivity(activity, self, today) {
  const mine = activity.progress.find((item) => item.self);
  const partner = activity.progress.find((item) => !item.self);
  const needsReply = activity.status === 'pending' && activity.from !== self;
  return {
    ...activity,
    statusLabel:
      activity.status === 'pending'
        ? needsReply
          ? '待你回复'
          : '等对方回复'
        : STATUS[activity.status],
    deadlineLabel: formatDeadline(activity.deadline, today),
    needsReply,
    partnerName: partner?.name || '',
    myTotal: mine.completedNodes.length,
    canEnd:
      activity.status === 'active' || (activity.status === 'pending' && activity.from === self),
    nodes: activity.nodes.map((node) => ({
      ...node,
      done: mine.completedNodes.includes(node.id),
      partnerDone: partner?.completedNodes.includes(node.id) === true,
    })),
    people: activity.progress.map((person, index) => ({
      ...person,
      index,
      total: person.completedNodes.length,
      percent: Math.round((person.completedNodes.length * 100) / activity.nodes.length),
    })),
  };
}

function presentCard(card) {
  return {
    ...card,
    audienceLabel: card.mine ? cardVisibilityLabel(card) : '',
    weather: weatherLabel(card.fields.weather),
  };
}

function selectedIds(values) {
  return Object.fromEntries(values.map((id) => [id, true]));
}

function sameInput(left, right) {
  return JSON.stringify(left) === JSON.stringify(right);
}

Component({
  properties: {
    scope: { type: String, value: 'today' },
    context: { type: Object, value: null },
  },
  data: {
    available: false,
    weatherTypes: WEATHER_TYPES,
    tags: JOURNAL_TAGS,
    tagKinds: TAG_KINDS,
    customTags: { journal: [], campus: [] },
    audienceLabels: JOURNAL_CARD_AUDIENCES.map(({ label }) => label),
    entryAudienceIndex: 0,
    clientVersion:
      'MoodSky ' + APP_VERSION + (CLIENT_BUILD ? ' (' + CLIENT_BUILD.slice(0, 7) + ')' : ''),
    cloudHealth: null,
    templates: [],
    profiles: [],
    friends: [],
    incomingFriendRequests: [],
    sentFriendRequests: [],
    friendResults: [],
    pendingInvitations: [],
    addingFriend: false,
    blockedFriends: [],
    entries: [],
    cards: [],
    activities: [],
    actor: '',
    actorIndex: 0,
    editId: '',
    focusedEntryId: '',
    writing: false,
    visit: null,
    profileSection: '',
    exportView: null,
    exportRawOpen: false,
    ownCards: [],
    friendCards: [],
    cardListView: 'mine',
    cardLookupOpen: false,
    activeActivities: [],
    randomRouteId: '',
    randomRoute: null,
    campusQuery: '',
    campusDurationIndex: 0,
    campusDurationRanges: CAMPUS_DURATION_RANGES.map(({ label }) => label),
    visibleRoutes: [],
    visibleCampusPublications: [],
    campusPublications: [],
    campusRecommendations: [],
    campusDraft: null,
    campusTags: CAMPUS_PUBLICATION_TAGS,
    campusLimits: CAMPUS_PUBLICATION_LIMITS,
    selectedCampusTags: {},
    activityHistoryOpen: false,
    inviteOpen: false,
    copyingCode: false,
    copyCodeStatus: '',
    entry: newEntryDraft(),
    selectedTags: {},
    selectedFriends: {},
    templateIndex: 0,
    friendIndex: 0,
    taskDeadlines: [],
    nicknameLimit: NICKNAME_LIMIT,
    avatarLabels: ['默认头像', ...AVATAR_WEATHERS.map(({ label }) => label)],
    taskDeadlineIndex: 0,
  },
  lifetimes: {
    async attached() {
      this.preview = getWorkspace(environment, typeof wx === 'undefined' ? undefined : wx);
      if (!this.preview) {
        return;
      }
      const query = this.data.context || {};
      const today = this.preview.today();
      const date = isBusinessDate(query.date) && query.date <= today ? query.date : today;
      this.setData({
        available: true,
        today,
        date,
        profiles: this.preview.profiles,
        cloud: !!this.preview.cloud,
      });
      this.initialRecord = this.data.scope === 'record' ? { query, date } : null;
      await this.perform(() => this.syncActor());
      if (
        !this.hidden &&
        query.addFriend &&
        this.data.profileSection === 'friends' &&
        this.data.actor
      ) {
        this.setData({ addingFriend: true });
      }
      if (this.data.scope === 'tasks' && query.focusProgress) {
        this.showCampusProgress();
      }
    },
    detached() {
      this.hidden = true;
      this.detachedFromPage = true;
      if (this.data.scope === 'profile') {
        syncLeaveGuard(this, wx, '');
      }
      this.readSequence = (this.readSequence || 0) + 1;
      this.actorRevision = (this.actorRevision || 0) + 1;
      if (this.data.scope === 'record') {
        syncLeaveGuard(this, wx, '');
      }
    },
  },
  pageLifetimes: {
    show() {
      this.hidden = false;
      if (this.data.rotatedRecoveryCode) {
        this.guardProfileRecovery();
      } else if (this.data.closeUnconfirmed) {
        this.guardProfileClose();
      }
      resetPageNavigation(this);
      return this.refreshAfterShow();
    },
    hide() {
      this.hidden = true;
      this.refreshOnReturn = true;
      this.readSequence = (this.readSequence || 0) + 1;
      pausePageNavigation(this);
      this.actorRevision = (this.actorRevision || 0) + 1;
      this.setData({
        openCard: null,
        exportView: null,
        exportRawOpen: false,
        ...(!this.data.closeUnconfirmed ? { closePassword: '', closeOpen: false } : {}),
        rotationOpen: Boolean(
          this.data.rotatedRecoveryCode || (this.data.busy && this.data.rotationOpen),
        ),
        passwordOpen: false,
        message: '',
      });
    },
  },
  methods: {
    refreshAfterShow() {
      if (!this.preview || this.data.busy) {
        return;
      }
      this.refreshOnReturn = false;
      const { today, date, scope } = this.data;
      const nextToday = this.preview.today();
      this.setData({
        today: nextToday,
        date: scope === 'today' && date === today ? nextToday : date,
      });
      return this.perform(async () => {
        await this.syncActor();
        if (scope === 'record') {
          this._leaveGuardNeedsSync = true;
          this.updateLeaveGuard();
        }
      });
    },
    openInitialRecord(query, date) {
      const draft = this.preview.takeRecordDraft(date);
      const legacyCard = query.cardId && this.data.cards.find(({ id }) => id === query.cardId);
      const entryId = legacyCard ? legacyCard.sourceId : query.entryId;
      const entry = this.data.entries.find(({ id }) => id === entryId);
      if (entry && (legacyCard || query.card === '1' || query.edit === '1')) {
        this.loadEntry(entry);
      } else if (entry) {
        this.setData({ focusedEntryId: entry.id });
      } else if (entryId) {
        this.setData({ message: '暂时找不到这条日记。' });
      } else if (draft || query.write === '1') {
        this.setData({
          writing: true,
          ...(draft ? { entry: { ...newEntryDraft(), ...draft } } : {}),
        });
      }
      if (!entry && query.activityId && query.nodeId) {
        this.setData({ visit: { activityId: query.activityId, nodeId: query.nodeId } });
      }
      this.updateLeaveGuard();
    },
    async perform(action) {
      if (!this.preview || this.data.busy || this.hidden) {
        return;
      }
      this.setData({ busy: true, message: '' });
      try {
        return await action();
      } catch (error) {
        if (this.hidden) {
          return;
        }
        if (this.preview.cloud && !this.preview.currentActor()) {
          this.resetActor('');
        }
        let message = error.message || '暂时无法完成此操作。';
        if (
          error.code === 'FORBIDDEN' &&
          ['campus', 'tasks'].includes(this.data.scope) &&
          this.preview.currentActor()
        ) {
          try {
            await this.refresh();
          } catch (refreshError) {
            message = refreshError.message || message;
          }
        }
        if (this.hidden) {
          return;
        }
        this.setData({ message });
        wx.showToast?.({ title: message, icon: 'none' });
      } finally {
        this.setData({ busy: false, retryPending: this.preview.hasPending?.() === true });
        if (this.refreshOnReturn && !this.hidden) {
          await this.refreshAfterShow();
        }
      }
    },
    call(action, payload) {
      return this.preview.call(this.data.actor, action, payload);
    },
    async refresh() {
      const { actor, date, scope } = this.data;
      const sequence = (this.readSequence = (this.readSequence || 0) + 1);
      const journal = scope === 'today' || scope === 'record';
      const activity = scope === 'tasks' || scope === 'campus';
      const contact = ['record', 'tasks', 'profile'].includes(scope);
      const readsCards = scope === 'cards' || (scope === 'record' && this.data.context?.cardId);
      const [
        templates,
        contacts,
        entries,
        cards,
        activities,
        profile,
        results,
        publications,
        tags,
      ] = await Promise.all([
        activity ? this.call('campus.browse') : [],
        actor && contact ? this.call('friend.list') : [],
        actor && journal ? this.call('journal.listDay', { date }) : [],
        actor && readsCards ? this.call('weatherCard.list') : [],
        actor && (activity || scope === 'profile') ? this.call('activity.list') : [],
        actor && scope === 'profile' ? this.call('account.me') : null,
        actor && scope === 'profile' ? this.call('friend.results') : [],
        actor && scope === 'campus' ? this.call('campus.publications') : null,
        actor && ['record', 'campus', 'profile'].includes(scope) ? this.call('profile.tags') : null,
      ]);
      if (this.hidden || sequence !== this.readSequence || actor !== this.preview.currentActor()) {
        return false;
      }
      const friends = contacts.filter(({ status }) => status === 'accepted');
      const selectedFriend = this.data.friends[this.data.friendIndex]?.id;
      const selectedTemplate = this.data.templates[this.data.templateIndex]?.id;
      const friendIndex = friends.findIndex(({ id }) => id === selectedFriend);
      const templateIndex = templates.findIndex(({ id }) => id === selectedTemplate);
      const selectionRemoved =
        (selectedFriend && friendIndex < 0) || (selectedTemplate && templateIndex < 0);
      const closeInvite = scope === 'tasks' && this.data.inviteOpen && selectionRemoved;
      const entryIds = new Set(entries.map(({ id }) => id));
      const visibleCards = cards
        .filter((item) => scope !== 'record' || (item.mine && entryIds.has(item.sourceId)))
        .map(presentCard);
      const pendingInvitations =
        scope === 'profile'
          ? activities
              .filter(
                ({ memberIds, status, from }) =>
                  memberIds.length > 1 && status === 'pending' && from !== actor,
              )
              .map((item) => presentActivity(item, actor, this.preview.today()))
          : [];
      const companions = new Map();
      if (scope === 'campus') {
        for (const { memberIds, status, templateId, from } of activities) {
          if (memberIds.length > 1 && (status === 'active' || status === 'pending')) {
            const label =
              status === 'active' ? '约伴进行中' : from === actor ? '等对方回复' : '待你回复';
            if (!companions.has(templateId) || status === 'active') {
              companions.set(templateId, label);
            }
          }
        }
      }
      const visibleActivities = (activity ? activities : [])
        .filter(({ memberIds }) =>
          scope === 'tasks' ? memberIds.length > 1 : memberIds.length === 1,
        )
        .map((item) => presentActivity(item, actor, this.preview.today()));
      if (scope === 'tasks') {
        visibleActivities.sort((left, right) => Number(right.needsReply) - Number(left.needsReply));
      }
      const activeActivities = visibleActivities.filter(
        ({ status }) => status === 'active' || status === 'pending',
      );
      const startedRoutes = new Set(activeActivities.map(({ templateId }) => templateId));
      const routes = templates.map((item) => {
        const available = item.nodes.every((node) => node.available !== false);
        return {
          ...item,
          available,
          started: scope === 'campus' && startedRoutes.has(item.id),
          companionStatus: companions.get(item.id) || '',
          label: available ? item.title : item.title + '（有地点暂停打卡）',
        };
      });
      const customTags = tags || { journal: [], campus: [] };
      this.setData({
        templates: routes,
        ...this.campusCatalogue(
          routes,
          publications?.mine || [],
          publications?.recommendations || [],
        ),
        campusPublications: publications?.mine || [],
        campusRecommendations: publications?.recommendations || [],
        customTags,
        tags: journalTagOptions(customTags, this.data.entry.tags),
        campusTags: [...CAMPUS_PUBLICATION_TAGS, ...customTags.campus],
        friends,
        incomingFriendRequests: contacts.filter(
          ({ status, incoming }) => status === 'pending' && incoming,
        ),
        sentFriendRequests: contacts.filter(
          ({ status, incoming }) => status === 'pending' && !incoming,
        ),
        blockedFriends: contacts.filter(({ status }) => status === 'blocked'),
        friendResults: results,
        pendingInvitations,
        profile,
        profileAvatarIcon: AVATAR_WEATHERS.some(({ code }) => code === profile?.avatarWeather)
          ? profile.avatarWeather
          : 'user-active',
        entries: entries.map(presentEntry),
        cards: visibleCards,
        ownCards: visibleCards.filter(({ mine }) => mine),
        friendCards: visibleCards.filter(({ mine }) => !mine),
        activities: visibleActivities,
        activeActivities,
        friendIndex: Math.max(0, friendIndex),
        templateIndex: Math.max(0, templateIndex),
        ...(scope === 'tasks' ? this.inviteDeadlineData(this.data.inviteOpen) : {}),
        ...(closeInvite ? { inviteOpen: false, message: '好友或路线有变化，请重新选择。' } : {}),
        otherProfiles: this.data.profiles.filter(
          ({ id }) => id !== actor && !contacts.some((other) => other.id === id),
        ),
        dateYear: date.slice(0, 4),
        dateMonthDay: date.slice(5).replace('-', '/'),
        canCreate: canCreateEntry(date),
        openCard: null,
      });
      return true;
    },
    async syncActor() {
      const actor = this.preview.currentActor();
      if (actor !== this.data.actor) {
        this.resetActor(actor);
      }
      if (!(await this.refresh()) || !actor) {
        return;
      }
      if (this.initialRecord) {
        const { query, date } = this.initialRecord;
        this.initialRecord = null;
        this.openInitialRecord(query, date);
      }
      if (this.data.scope === 'profile' && !this.data.context?.section) {
        const intent = addFriendIntents.get(this.preview);
        addFriendIntents.delete(this.preview);
        if (intent?.actor === actor) {
          this.setData({ avatarEditor: null });
          navigateOnce(this, wx, PROFILE_SECTION_URL + 'friends&add=1');
        }
      }
    },
    resetActor(actor) {
      this.copyingFriendCode = null;
      this.actorRevision = (this.actorRevision || 0) + 1;
      this.entryBaseline = '';
      if (!this.detachedFromPage && (this.data.rotatedRecoveryCode || this.data.closeUnconfirmed)) {
        syncLeaveGuard(this, wx, '');
      }
      this.setData({
        actor,
        copyingCode: false,
        copyCodeStatus: '',
        avatarEditor: null,
        recommendation: null,
        passwordOpen: false,
        closeUnconfirmed: false,
        actorIndex: this.data.profiles.findIndex(({ id }) => id === actor),
        entry: newEntryDraft(),
        entryAudienceIndex: 0,
        cloudHealth: null,
        editId: '',
        focusedEntryId: '',
        writing: false,
        visit: null,
        entries: [],
        cards: [],
        ownCards: [],
        friendCards: [],
        cardListView: 'mine',
        incomingFriendRequests: [],
        sentFriendRequests: [],
        friendResults: [],
        pendingInvitations: [],
        addingFriend: false,
        blockedFriends: [],
        friends: [],
        activities: [],
        activeActivities: [],
        randomRouteId: '',
        randomRoute: null,
        visibleRoutes: [],
        visibleCampusPublications: [],
        campusQuery: '',
        campusDurationIndex: 0,
        customTags: { journal: [], campus: [] },
        tags: JOURNAL_TAGS,
        campusTags: CAMPUS_PUBLICATION_TAGS,
        campusPublications: [],
        campusRecommendations: [],
        campusDraft: null,
        selectedCampusTags: {},
        activityHistoryOpen: false,
        inviteOpen: false,
        profile: null,
        profileSection: this.data.scope === 'profile' ? this.data.context?.section || '' : '',
        openCard: null,
        selectedTags: {},
        selectedFriends: {},
        cardQuery: '',
        cardLookupOpen: false,
        friendCodeInput: '',
        friendMatch: null,
        friendIndex: 0,
        exportView: null,
        exportRawOpen: false,
        closePassword: '',
        closeOpen: false,
        rotationOpen: false,
        rotatedRecoveryCode: '',
        message: '',
      });
    },
    selectActor(event) {
      const profile = this.data.profiles[Number(event.detail.value)];
      if (!this.data.busy && profile && !this.preview.cloud) {
        this.preview.selectActor(profile.id);
        return this.perform(() => this.syncActor());
      }
    },
    openLogin() {
      navigateOnce(this, wx, expansionLoginUrl(this.data.scope));
    },
    retryReading() {
      return this.perform(async () => {
        await this.syncActor();
        return true;
      });
    },
    retryOriginal() {
      return this.perform(async () => {
        const retry = await this.preview.retry();
        if (retry && !this.hidden) {
          this.applyRetriedEdit(retry);
        }
        await this.syncActor();
        if (retry && !this.hidden) {
          if (retry.action === 'activity.checkIn') {
            this.revealCompletedActivity(retry.payload.activityId);
          }
          wx.showToast?.({ title: '操作已确认', icon: 'success' });
        }
      });
    },
    applyRetriedEdit({ action, payload }) {
      const { scope, editId, focusedEntryId } = this.data;
      if (
        (scope === 'today' || scope === 'record') &&
        action === this.entrySaveAction() &&
        sameInput(payload, this.entryInput())
      ) {
        this.clearEntry();
      } else if (action === 'journal.deleteEntry') {
        if (editId && editId === payload.entryId) {
          this.clearEntry();
        }
        if (focusedEntryId && focusedEntryId === payload.entryId) {
          this.showDayEntries();
        }
      } else if (action === 'campus.publishPlace' && this.data.campusDraft) {
        try {
          if (sameInput(payload, campusPublicationInput(this.data.campusDraft))) {
            this.closeCampusDraft();
          }
        } catch (_error) {
          // Preserve a new, incomplete draft when retrying an earlier submission.
        }
      }
    },
    setFriendCode(event) {
      this.setData({ friendCodeInput: event.detail.value, friendMatch: null });
    },
    lookupFriend() {
      return this.perform(async () => {
        const match = await this.call('friend.lookup', { code: this.data.friendCodeInput.trim() });
        if (!this.hidden) {
          this.setData({ friendMatch: match });
        }
      });
    },
    logout() {
      return this.perform(async () => {
        const actor = this.data.actor;
        try {
          await this.call('auth.logout');
        } finally {
          if (!this.preview.currentActor() || this.preview.currentActor() === actor) {
            this.preview.clear();
            await this.syncActor();
          }
        }
      });
    },
    toggleExport() {
      if (this.data.exportView) {
        this.setData({ exportView: null, exportRawOpen: false });
        return;
      }
      const revision = this.actorRevision;
      const actor = this.data.actor;
      return this.perform(async () => {
        const data = await this.call('account.export');
        if (
          this.hidden ||
          revision !== this.actorRevision ||
          actor !== this.preview.currentActor() ||
          this.data.profileSection !== 'account'
        ) {
          return;
        }
        this.setData({
          exportView: {
            entries: Array.isArray(data?.entries) ? data.entries.length : null,
            cards: Array.isArray(data?.cards) ? data.cards.length : null,
            activities: Array.isArray(data?.activities) ? data.activities.length : null,
            campusPublications: Array.isArray(data?.campusPublications)
              ? data.campusPublications.length
              : null,
            json: JSON.stringify(data, null, 2),
          },
          exportRawOpen: false,
        });
      });
    },
    toggleExportRaw() {
      if (this.data.exportView) {
        this.setData({ exportRawOpen: !this.data.exportRawOpen });
      }
    },
    toggleClose() {
      this.setData({
        closeOpen: !this.data.closeOpen,
        closePassword: '',
        rotationOpen: false,
        rotatedRecoveryCode: '',
      });
    },
    setClosePassword(event) {
      this.setData({ closePassword: event.detail.value });
    },
    closeAccount() {
      return this.perform(async () => {
        const actor = this.data.actor;
        this.setData({ closeUnconfirmed: true });
        this.guardProfileClose();
        try {
          await this.call('account.close', { confirm: 'CLOSE', password: this.data.closePassword });
        } catch (error) {
          if (error.code !== 'INTERNAL_ERROR') {
            this.setData({ closeUnconfirmed: false });
            if (!this.detachedFromPage) {
              syncLeaveGuard(this, wx, '');
            }
          }
          throw error;
        }
        if (!this.preview.currentActor() || this.preview.currentActor() === actor) {
          this.preview.clear();
          await this.syncActor();
        }
      });
    },
    guardProfileClose() {
      syncLeaveGuard(this, wx, '注销结果还没确认，确定离开吗？');
    },
    toggleRecoveryRotation() {
      if (this.data.rotatedRecoveryCode) {
        return;
      }
      this.setData({
        rotationOpen: !this.data.rotationOpen,
        passwordOpen: false,
        rotatedRecoveryCode: '',
        closeOpen: false,
        closePassword: '',
      });
    },
    rotateRecovery(event) {
      const { password } = event.detail.value;
      const actor = this.data.actor;
      return this.perform(async () => {
        syncLeaveGuard(this, wx, '恢复码还在生成，确定离开吗？');
        try {
          const { recoveryCode } = await this.call('account.rotateRecovery', { password });
          if (!this.detachedFromPage && actor === this.preview.currentActor()) {
            this.setData({
              rotatedRecoveryCode: recoveryCode,
              rotationOpen: true,
              profileSection: 'account',
            });
            if (!this.hidden) {
              this.guardProfileRecovery();
            }
          }
        } finally {
          if (!this.data.rotatedRecoveryCode && !this.detachedFromPage) {
            syncLeaveGuard(this, wx, '');
          }
        }
      });
    },
    guardProfileRecovery() {
      syncLeaveGuard(this, wx, '恢复码还没保存，确定离开吗？');
    },
    confirmRecoverySaved() {
      this.setData({ rotatedRecoveryCode: '', rotationOpen: false });
      syncLeaveGuard(this, wx, '');
    },
    togglePassword() {
      if (!this.data.rotatedRecoveryCode) {
        this.setData({
          passwordOpen: !this.data.passwordOpen,
          rotationOpen: false,
          closeOpen: false,
        });
      }
    },
    changePassword(event) {
      const { password, newPassword, confirmation } = event.detail.value;
      return this.perform(async () => {
        if (newPassword !== confirmation) {
          throw new Error('两次新密码输入不一致。');
        }
        await this.call('account.changePassword', { password, newPassword });
        this.setData({ passwordOpen: false });
        if (!this.hidden) {
          wx.showToast?.({ title: '密码已修改', icon: 'success' });
        }
      });
    },
    editProfile() {
      const { profile, avatarEditor } = this.data;
      this.setData({
        avatarEditor: avatarEditor
          ? null
          : {
              nickname: profile.name,
              avatar: 1 + AVATAR_WEATHERS.findIndex(({ code }) => code === profile.avatarWeather),
            },
      });
    },
    async copyFriendCode() {
      const { actor, cloud, profile } = this.data;
      const code = profile?.friendCode;
      if (!code || !actor || this.hidden || this.detachedFromPage || this.copyingFriendCode) {
        return;
      }
      const attempt = {};
      this.copyingFriendCode = attempt;
      this.setData({ copyingCode: true, copyCodeStatus: '' });
      const current = () =>
        !this.detachedFromPage &&
        this.copyingFriendCode === attempt &&
        actor === this.data.actor &&
        actor === this.preview.currentActor() &&
        code === this.data.profile?.friendCode;
      const notify = (message, failure = false) => {
        if (!current()) {
          return;
        }
        this.setData({ copyCodeStatus: message });
        if (failure && !this.hidden) {
          wx.showToast?.({ title: message, icon: 'none' });
        }
      };
      let requestedConsent = false;
      const authorize = async () => {
        if (!current() || typeof wx.requirePrivacyAuthorize !== 'function') {
          return false;
        }
        requestedConsent = true;
        try {
          await friendCodePlatformCall((callbacks) => wx.requirePrivacyAuthorize(callbacks), 60000);
          return true;
        } catch (error) {
          if (clipboardDeclarationUnavailable(error)) {
            throw error;
          }
          return false;
        }
      };
      const writeClipboard = () =>
        friendCodePlatformCall(
          (callbacks) => wx.setClipboardData({ data: String(code), ...callbacks }),
          8000,
        );
      const consentMessage = '请先同意隐私指引，或长按好友码复制';
      try {
        if (typeof wx.setClipboardData !== 'function') {
          throw new Error('Clipboard unavailable');
        }
        if (cloud) {
          const setting =
            typeof wx.getPrivacySetting === 'function'
              ? await friendCodePlatformCall(
                  (callbacks) => wx.getPrivacySetting(callbacks),
                  4000,
                ).catch(() => null)
              : null;
          if (setting?.needAuthorization !== false && !(await authorize())) {
            notify(consentMessage, true);
            return;
          }
        }
        if (!current()) {
          return;
        }
        try {
          await writeClipboard();
        } catch (error) {
          // A newer policy can require consent after the initial settings response.
          if (
            !cloud ||
            requestedConsent ||
            !/privacy permission is not authorized/i.test(error?.errMsg || '')
          ) {
            throw error;
          }
          if (!(await authorize())) {
            notify(consentMessage, true);
            return;
          }
          if (!current()) {
            return;
          }
          await writeClipboard();
        }
        notify('好友码已复制');
      } catch (error) {
        notify(
          clipboardDeclarationUnavailable(error)
            ? '微信隐私指引暂不可用，可长按好友码复制'
            : '未能自动复制，可长按好友码手动复制',
          true,
        );
      } finally {
        if (this.copyingFriendCode === attempt) {
          this.copyingFriendCode = null;
          if (!this.detachedFromPage) {
            this.setData({ copyingCode: false });
          }
        }
      }
    },
    changeNickname(event) {
      this.setData({ 'avatarEditor.nickname': event.detail.value });
    },
    chooseProfileAvatar(event) {
      this.setData({ 'avatarEditor.avatar': Number(event.detail.value) });
    },
    saveProfile() {
      return this.perform(async () => {
        const { nickname, avatar } = this.data.avatarEditor;
        const name = checkedNickname(nickname);
        await this.call('profile.update', {
          ...(name === this.data.profile.name ? {} : { nickname: name }),
          avatarWeather: AVATAR_WEATHERS[avatar - 1]?.code || '',
        });
        this.setData({ avatarEditor: null });
        await this.refresh();
      });
    },
    rotateFriendCode() {
      const revision = this.actorRevision;
      wx.showModal({
        title: '更换好友码？',
        content: '更换后，旧好友码将失效。',
        success: ({ confirm }) => {
          if (confirm && revision === this.actorRevision) {
            this.perform(async () => {
              await this.call('account.rotateFriendCode');
              await this.refresh();
            });
          }
        },
      });
    },
    showPrivacy() {
      if (!this.hidden) {
        openPrivacyContract(wx, this);
      }
    },
    openProfileSection(event) {
      const section = event.currentTarget.dataset.section;
      if (
        !this.data.busy &&
        this.data.actor === this.preview?.currentActor() &&
        this.data.actor &&
        ['friends', 'messages', 'settings'].includes(section) &&
        navigateOnce(this, wx, PROFILE_SECTION_URL + section)
      ) {
        this.setData({ avatarEditor: null });
      }
    },
    selectProfileSection(event) {
      const section = event.currentTarget.dataset.section;
      if (
        this.data.busy ||
        this.data.rotatedRecoveryCode ||
        this.data.closeUnconfirmed ||
        !['privacy', 'account', 'help', 'tags'].includes(section)
      ) {
        return;
      }
      const next = this.data.profileSection === section ? 'settings' : section;
      this.showProfileSection(next);
    },
    showProfileSection(section) {
      this.setData({
        profileSection: section,
        avatarEditor: null,
        addingFriend: false,
        friendCodeInput: '',
        friendMatch: null,
        passwordOpen: false,
        exportView: null,
        exportRawOpen: false,
        closePassword: '',
        closeOpen: false,
        rotationOpen: false,
        rotatedRecoveryCode: '',
        message: '',
      });
    },
    toggleAddFriend() {
      this.setData({
        addingFriend: !this.data.addingFriend,
        friendCodeInput: '',
        friendMatch: null,
      });
    },
    selectDate(event) {
      const date = event.detail.value;
      if (isBusinessDate(date) && date <= this.data.today) {
        this.changeDate(date);
      }
    },
    shiftDate(event) {
      const offset = Number(event.currentTarget.dataset.offset);
      const date =
        offset === 0
          ? this.data.today
          : new Date(Date.parse(this.data.date) + offset * DAY).toISOString().slice(0, 10);
      if (isBusinessDate(date) && date <= this.data.today) {
        this.changeDate(date);
      }
    },
    changeDate(date) {
      if (!this.data.busy && date !== this.data.date) {
        this.clearEntry();
        this.setData({ date, message: '' });
        return this.perform(() => this.refresh());
      }
    },
    openAddFriend() {
      const actor = this.preview?.currentActor();
      if (!actor || isPageNavigationBlocked(this)) {
        return;
      }
      const intent = { actor };
      addFriendIntents.set(this.preview, intent);
      navigateOnce(this, wx, '/pages/me/index', 'switchTab', undefined, () => {
        if (addFriendIntents.get(this.preview) === intent) {
          addFriendIntents.delete(this.preview);
        }
      });
    },
    openSillRoom(event) {
      if (this.data.scope !== 'today' || this.hidden || this.data.busy) {
        return;
      }
      if (!this.data.actor) {
        wx.showToast?.({ title: '登录后可使用小云窗台', icon: 'none' });
        return;
      }
      return openSillShortcut(this, wx, event.detail.room, () => this.openDay());
    },
    openDay(event) {
      const id = event?.currentTarget?.dataset?.id;
      const { date, entry } = this.data;
      if (isPageNavigationBlocked(this)) {
        return;
      }
      if (!id) {
        this.preview.stageRecordDraft(date, { ...entry, tags: [...entry.tags] });
      }
      navigateOnce(
        this,
        wx,
        '/pages/record/index?date=' +
          date +
          (id ? '&entryId=' + encodeURIComponent(id) : '&write=1'),
        'navigateTo',
        undefined,
        () => this.preview.takeRecordDraft(date),
      );
    },
    openJournalFromCards() {
      navigateOnce(this, wx, '/pages/record/index?date=' + this.preview.today() + '&write=1');
    },
    selectWeather(event) {
      this.setData({ 'entry.weather': event.currentTarget.dataset.id, message: '' });
      this.updateLeaveGuard();
    },
    toggleTag(event) {
      const tag = event.currentTarget.dataset.id;
      const tags = this.data.entry.tags;
      const next = tags.includes(tag) ? tags.filter((id) => id !== tag) : tags.concat(tag);
      if (next.length > LIMITS.journalTags) {
        wx.showToast?.({ title: '日记最多选 ' + LIMITS.journalTags + ' 个标签', icon: 'none' });
        return;
      }
      this.setData({ 'entry.tags': next, selectedTags: selectedIds(next) });
      this.updateLeaveGuard();
    },
    editCustomTag(event) {
      const { kind, name: previous } = event.currentTarget.dataset;
      const category = TAG_KINDS.find(({ id }) => id === kind);
      if (!category || this.hidden || this.data.busy) {
        return;
      }
      const revision = this.actorRevision;
      wx.showModal({
        title: (previous ? '编辑' : '添加自定义') + category.label,
        editable: true,
        content: previous || '',
        placeholderText: '最多 ' + CUSTOM_TAG_LIMIT + ' 个字符',
        confirmText: '保存',
        success: ({ confirm, content }) => {
          if (confirm && !this.hidden && revision === this.actorRevision) {
            return this.perform(async () => {
              const { name } = checkedTagChange({ kind, name: content, previous });
              await this.call('profile.saveTag', { kind, name, ...(previous ? { previous } : {}) });
              if (!(await this.refresh()) || previous) {
                return;
              }
              if (this.data.scope === 'record' && kind === 'journal') {
                const id = CUSTOM_JOURNAL_TAG_PREFIX + name;
                if (!this.data.entry.tags.includes(id)) {
                  this.toggleTag({ currentTarget: { dataset: { id } } });
                }
              } else if (
                this.data.scope === 'campus' &&
                kind === 'campus' &&
                !this.data.campusDraft?.tags.includes(name)
              ) {
                this.toggleCampusTag({ currentTarget: { dataset: { tag: name } } });
              }
            });
          }
        },
      });
    },
    deleteCustomTag(event) {
      const { kind, name } = event.currentTarget.dataset;
      const revision = this.actorRevision;
      wx.showModal({
        title: '删除标签「' + name + '」？',
        content: '已保存的日记和校园推荐会保留原标签。',
        confirmText: '删除',
        success: ({ confirm }) => {
          if (confirm && !this.hidden && revision === this.actorRevision) {
            return this.perform(async () => {
              await this.call('profile.deleteTag', { kind, name });
              await this.refresh();
            });
          }
        },
      });
    },
    setEntryText(event) {
      this.setData({ 'entry.text': event.detail.value });
      this.updateLeaveGuard();
    },
    setWeatherName(event) {
      this.setData({ 'entry.weatherName': event.detail.value });
      this.updateLeaveGuard();
    },
    editEntry(event) {
      const entry = this.data.entries.find(({ id }) => id === event.currentTarget.dataset.id);
      if (entry) {
        this.loadEntry(entry);
      }
    },
    loadEntry(entry) {
      let audience = entry.card?.published ? entry.card.audience : 'SELF';
      const friends = entry.card?.friends || [];
      if (audience === 'PUBLIC' || (audience === 'FRIENDS_EXCLUDE' && !friends.length)) {
        audience = 'FRIENDS_ALL';
      }
      const audienceIndex = JOURNAL_CARD_AUDIENCES.findIndex(({ id }) => id === audience);
      const draft = {
        weather: entry.weather,
        weatherName: entry.weatherName || '',
        text: entry.text,
        tags: [...entry.tags],
        cardAudience: audienceIndex < 0 ? 'SELF' : audience,
        cardFriends:
          audience === 'FRIENDS_INCLUDE' || audience === 'FRIENDS_EXCLUDE' ? [...friends] : [],
      };
      this.entryBaseline = JSON.stringify(draft);
      this.setData({
        editId: entry.id,
        editVersion: entry.version,
        entry: draft,
        entryAudienceIndex: Math.max(0, audienceIndex),
        selectedFriends: selectedIds(draft.cardFriends),
        selectedTags: selectedIds(entry.tags),
        tags: journalTagOptions(this.data.customTags, entry.tags),
        visit: null,
        message: '',
      });
      this.updateLeaveGuard();
    },
    showDayEntries() {
      this.setData({ focusedEntryId: '' });
    },
    writeDayEntry() {
      this.setData({ writing: true });
    },
    clearEntry() {
      this.entryBaseline = '';
      this.setData({
        entry: newEntryDraft(),
        entryAudienceIndex: 0,
        selectedFriends: {},
        editId: '',
        writing: false,
        visit: null,
        selectedTags: {},
        tags: journalTagOptions(this.data.customTags),
        message: '',
      });
      this.updateLeaveGuard();
    },
    updateLeaveGuard() {
      if (this.data.scope !== 'record') {
        return;
      }
      const { entry } = this.data;
      const { weather, weatherName, text, tags, cardAudience, cardFriends } = entry;
      const dirty = this.entryBaseline
        ? JSON.stringify(entry) !== this.entryBaseline
        : Boolean(
            weather ||
            weatherName ||
            text ||
            tags.length ||
            cardAudience !== 'SELF' ||
            cardFriends.length,
          );
      syncLeaveGuard(this, wx, dirty ? '有未保存的内容，确定离开吗？' : '');
    },
    selectAudience(event) {
      const index = Number(event.detail.value);
      const choice = JOURNAL_CARD_AUDIENCES[index];
      if (choice && choice.id !== this.data.entry.cardAudience) {
        this.setData({
          entryAudienceIndex: index,
          'entry.cardAudience': choice.id,
          'entry.cardFriends': [],
          selectedFriends: {},
        });
        this.updateLeaveGuard();
      }
    },
    changeAudienceFriends(event) {
      const friends = event.detail.value;
      this.setData({ 'entry.cardFriends': friends, selectedFriends: selectedIds(friends) });
      this.updateLeaveGuard();
    },
    entrySaveAction() {
      return this.data.editId ? 'journal.updateEntry' : 'journal.createEntry';
    },
    entryInput() {
      const { date, entry, editId, editVersion, visit, scope } = this.data;
      const { weather, weatherName, text, tags, cardAudience, cardFriends } = entry;
      return {
        date,
        weather,
        text,
        tags,
        ...(weather === 'CUSTOM' ? { weatherName } : {}),
        ...(scope === 'record' ? { cardAudience, cardFriends } : {}),
        ...(editId ? { entryId: editId, expectedVersion: editVersion } : visit ? { visit } : {}),
      };
    },
    saveEntry() {
      const revision = this.actorRevision;
      return this.perform(async () => {
        const input = this.entryInput();
        const { weather, text } = input;
        const saved = await this.call(this.entrySaveAction(), input);
        if (!isObject(saved) || Object.keys(saved).length === 0) {
          throw new AppError('INTERNAL_ERROR', '保存结果还没确认，请重试。');
        }
        this.clearEntry();
        await this.refresh();
        if (
          !this.hidden &&
          this.data.scope === 'today' &&
          this.data.date === this.data.today &&
          !text
        ) {
          const choice = {
            SUNNY: 'walk',
            PARTLY_CLOUDY: 'route',
            CLOUDY: 'read',
            RAINY: 'read',
            STORMY: 'read',
            TYPHOON: 'read',
            CUSTOM: 'rest',
          }[weather];
          this.setData({ recommendation: TEMPLATES.find(({ id }) => choice === id) });
        }
        if (!this.hidden) {
          wx.showToast?.({
            title: this.data.scope === 'record' ? '日记和天气卡已保存' : '心情已保存',
            icon: 'none',
          });
        }
        if (this.data.context?.fromTask && !this.hidden && revision === this.actorRevision) {
          const completion = syncLeaveGuard(this, wx, '');
          const sequence = this._leaveGuardSequence;
          if (completion) {
            await completion;
          }
          if (
            !this.hidden &&
            revision === this.actorRevision &&
            sequence === this._leaveGuardSequence
          ) {
            backOrHome(wx, this);
          }
        }
      });
    },
    dismissRecommendation() {
      this.setData({ recommendation: null });
    },
    openRecommendedCampus() {
      navigateOnce(this, wx, '/pages/tasks/index', 'switchTab');
    },
    deleteEntry(event) {
      const { id, version } = event.currentTarget.dataset;
      const revision = this.actorRevision;
      wx.showModal({
        title: '删除这条日记？',
        content: '关联的天气卡也会一并删除。',
        success: ({ confirm }) => {
          if (confirm && revision === this.actorRevision) {
            return this.perform(async () => {
              await this.call('journal.deleteEntry', { entryId: id, expectedVersion: version });
              if (this.data.focusedEntryId === id) {
                this.showDayEntries();
              }
              if (this.data.editId === id) {
                this.clearEntry();
              }
              this.setData({ openCard: null });
              await this.refresh();
            });
          }
        },
      });
    },
    editCard(event) {
      const card = this.data.cards.find(({ id }) => id === event.currentTarget.dataset.id);
      if (card?.mine && card.sourceDate && card.sourceId) {
        navigateOnce(
          this,
          wx,
          '/pages/record/index?date=' +
            card.sourceDate +
            '&entryId=' +
            encodeURIComponent(card.sourceId) +
            '&edit=1',
        );
      }
    },
    checkCloudVersion() {
      if (!this.data.cloud) {
        return;
      }
      const revision = this.actorRevision;
      const actor = this.data.actor;
      return this.perform(async () => {
        const health = await checkHealth('cloud');
        if (
          this.hidden ||
          revision !== this.actorRevision ||
          actor !== this.preview.currentActor()
        ) {
          return;
        }
        if (!health.ok) {
          this.setData({ cloudHealth: { summary: health.message || '暂时无法读取云端版本。' } });
          return;
        }
        let summary = '构建号缺失，无法比较';
        if (health.version && health.version !== APP_VERSION) {
          summary = '与客户端版本不一致';
        } else if (health.configured !== true) {
          summary = '云服务配置尚未确认';
        } else if (CLIENT_BUILD && health.buildCommit && health.version) {
          summary = CLIENT_BUILD === health.buildCommit ? '与客户端同一构建' : '与客户端构建不一致';
        }
        this.setData({
          cloudHealth: {
            version:
              (health.version || '未知') +
              (health.buildCommit ? ' (' + health.buildCommit.slice(0, 7) + ')' : ''),
            summary,
          },
        });
      });
    },
    deleteCard(event) {
      const { id, version } = event.currentTarget.dataset;
      const revision = this.actorRevision;
      wx.showModal({
        title: '删除这张天气卡？',
        content: '原日记会保留。',
        success: ({ confirm }) => {
          if (confirm && revision === this.actorRevision) {
            this.perform(async () => {
              await this.call('weatherCard.delete', { cardId: id, expectedVersion: version });
              await this.refresh();
            });
          }
        },
      });
    },
    setCardQuery(event) {
      this.setData({ cardQuery: event.detail.value });
    },
    selectCardList(event) {
      const view = event.currentTarget.dataset.view;
      if (view === 'mine' || view === 'friends') {
        this.setData({ cardListView: view });
      }
    },
    toggleCardLookup() {
      this.setData({ cardLookupOpen: !this.data.cardLookupOpen, cardQuery: '', openCard: null });
    },
    readCard() {
      this.setData({ openCard: null });
      return this.perform(async () => {
        this.setData({
          openCard: presentCard(
            await this.call('weatherCard.get', { cardId: this.data.cardQuery.trim() }),
          ),
        });
      });
    },
    sendFriendRequest(event) {
      return this.perform(async () => {
        await this.call('friend.request', { friendId: event.currentTarget.dataset.id });
        this.setData({ friendCodeInput: '', friendMatch: null });
        await this.refresh();
      });
    },
    decideFriendRequest(event) {
      const { id, accept } = event.currentTarget.dataset;
      return this.perform(async () => {
        await this.call('friend.decide', { friendId: id, accept });
        await this.refresh();
      });
    },
    manageFriend(event) {
      const { id } = event.currentTarget.dataset;
      const revision = this.actorRevision;
      wx.showActionSheet({
        itemList: ['解除好友', '屏蔽此人'],
        success: ({ tapIndex }) => {
          if (revision === this.actorRevision) {
            this.endFriendship({ currentTarget: { dataset: { id, block: tapIndex === 1 } } });
          }
        },
      });
    },
    unblockFriend(event) {
      return this.perform(async () => {
        await this.call('friend.unblock', { friendId: event.currentTarget.dataset.id });
        await this.refresh();
      });
    },
    endFriendship(event) {
      const { id, block } = event.currentTarget.dataset;
      return this.perform(async () => {
        await this.call(block === true ? 'friend.block' : 'friend.end', { friendId: id });
        this.setData({ openCard: null });
        await this.refresh();
      });
    },
    chooseTaskOption(event) {
      const field = event.currentTarget.dataset.field;
      if (['templateIndex', 'friendIndex', 'taskDeadlineIndex'].includes(field)) {
        this.setData({ [field]: Number(event.detail.value) });
      }
    },
    inviteDeadlineData(preserve, now = Date.now()) {
      const { taskDeadlines, taskDeadlineIndex } = this.data;
      const selected = taskDeadlines[taskDeadlineIndex]?.deadline;
      const options = deadlineOptions(now, this.preview.today());
      const index = preserve ? options.findIndex(({ deadline }) => deadline === selected) : 0;
      if (index < 0) {
        options.unshift({ label: '请选择', deadline: null });
      }
      return { taskDeadlines: options, taskDeadlineIndex: Math.max(0, index) };
    },
    toggleInvite() {
      const inviteOpen = !this.data.inviteOpen;
      this.setData({ inviteOpen, ...(inviteOpen ? this.inviteDeadlineData(false) : {}) });
    },
    toggleActivityHistory() {
      this.setData({ activityHistoryOpen: !this.data.activityHistoryOpen });
    },
    showCampusProgress() {
      const locate = () => {
        if (this.hidden || this.detachedFromPage || typeof wx.pageScrollTo !== 'function') {
          return;
        }
        if (
          typeof this.createSelectorQuery !== 'function' ||
          typeof wx.createSelectorQuery !== 'function'
        ) {
          wx.pageScrollTo({ scrollTop: 0, duration: 160 });
          return;
        }
        const componentQuery = this.createSelectorQuery();
        componentQuery.select('#campus-progress').boundingClientRect((rect) => {
          if (!rect) {
            return;
          }
          const pageQuery = wx.createSelectorQuery();
          pageQuery.selectViewport().scrollOffset((offset) => {
            if (Number.isFinite(offset?.scrollTop) && !this.hidden && !this.detachedFromPage) {
              wx.pageScrollTo({
                scrollTop: Math.max(0, rect.top + offset.scrollTop),
                duration: 160,
              });
            }
          });
          pageQuery.exec();
        });
        componentQuery.exec();
      };
      if (typeof wx.nextTick === 'function') {
        wx.nextTick(locate);
      } else {
        locate();
      }
    },
    showPartnerProgress() {
      this.triggerEvent('showpartnerprogress');
    },
    campusCatalogue(
      routes,
      mine,
      recommendations,
      query = this.data.campusQuery,
      range = this.data.campusDurationIndex,
    ) {
      const searching = Boolean(query.trim() || range);
      const publications = searching
        ? [...mine.map((item) => ({ ...item, mine: true })), ...recommendations]
        : recommendations;
      const visible = filterCampusCatalogue(routes, publications, query, range);
      const randomRoute = visible.routes.find(({ id }) => id === this.data.randomRouteId) || null;
      return {
        visibleRoutes: visible.routes,
        visibleCampusPublications: visible.publications,
        randomRouteId: randomRoute?.id || '',
        randomRoute,
      };
    },
    setCampusFilters(query, range) {
      this.setData({
        campusQuery: query,
        campusDurationIndex: range,
        ...this.campusCatalogue(
          this.data.templates,
          this.data.campusPublications,
          this.data.campusRecommendations,
          query,
          range,
        ),
      });
    },
    searchCampus(event) {
      this.setCampusFilters(event.detail.value, this.data.campusDurationIndex);
    },
    selectCampusDuration(event) {
      this.setCampusFilters(this.data.campusQuery, Number(event.detail.value));
    },
    randomCampusRoute() {
      const { visibleRoutes: templates, randomRouteId } = this.data;
      const availableRoutes = templates.filter(({ available }) => available);
      const routes = availableRoutes.length ? availableRoutes : templates;
      const choices = routes.length > 1 ? routes.filter(({ id }) => id !== randomRouteId) : routes;
      if (choices.length) {
        const randomRoute = choices[Math.floor(Math.random() * choices.length)];
        this.setData({ randomRouteId: randomRoute.id, randomRoute });
      }
    },
    openCampusDraft() {
      this.setData({ campusDraft: newCampusDraft(), selectedCampusTags: {} });
    },
    closeCampusDraft() {
      this.setData({ campusDraft: null, selectedCampusTags: {} });
    },
    changeCampusField(event) {
      const { field } = event.currentTarget.dataset;
      if (
        this.data.campusDraft &&
        (field === 'duration' ||
          Object.prototype.hasOwnProperty.call(CAMPUS_PUBLICATION_LIMITS, field))
      ) {
        this.setData({ ['campusDraft.' + field]: event.detail.value });
      }
    },
    toggleCampusTag(event) {
      const { tag } = event.currentTarget.dataset;
      const tags = this.data.campusDraft?.tags;
      if (
        !tags ||
        !this.data.campusTags.includes(tag) ||
        (!tags.includes(tag) && tags.length >= 3)
      ) {
        return;
      }
      const next = tags.includes(tag) ? tags.filter((item) => item !== tag) : [...tags, tag];
      this.setData({
        'campusDraft.tags': next,
        selectedCampusTags: selectedIds(next.map((label) => ':' + label)),
      });
    },
    publishCampusPlace() {
      if (!this.data.campusDraft) {
        return;
      }
      return this.perform(async () => {
        const publication = campusPublicationInput(this.data.campusDraft);
        await this.call('campus.publishPlace', publication);
        this.closeCampusDraft();
        await this.refresh();
        if (!this.hidden) {
          wx.showToast?.({ title: '地点已发布', icon: 'success' });
        }
      });
    },
    withdrawCampusPlace(event) {
      const { id } = event.currentTarget.dataset;
      const revision = this.actorRevision;
      wx.showModal({
        title: '撤回这个地点？',
        content: '撤回后，其他试用用户将无法查看这条推荐。',
        confirmText: '撤回',
        success: ({ confirm }) => {
          if (confirm && !this.hidden && revision === this.actorRevision) {
            this.perform(async () => {
              await this.call('campus.deletePublication', { id });
              await this.refresh();
            });
          }
        },
      });
    },
    startActivity(event) {
      return this.perform(async () => {
        const { templates, templateIndex, friends, friendIndex, taskDeadlines, taskDeadlineIndex } =
          this.data;
        const today = this.preview.today();
        const soloId = event.currentTarget.dataset.id;
        if (soloId && templates.some(({ id, started }) => id === soloId && started)) {
          this.showCampusProgress();
          return;
        }
        if (!soloId && (!friends[friendIndex] || !templates[templateIndex])) {
          throw new Error('请先添加一位好友。');
        }
        const now = Date.now();
        const midnight = Date.parse(today + 'T00:00:00+08:00') + DAY;
        const deadline = soloId
          ? midnight + (midnight - now < 6 * 3600000 ? DAY : 0)
          : taskDeadlines[taskDeadlineIndex]?.deadline;
        if (!deadline || deadline <= now) {
          this.setData(this.inviteDeadlineData(true, now));
          throw new Error('截止时间已过，请重新选择。');
        }
        await this.call('activity.start', {
          templateId: soloId || templates[templateIndex].id,
          deadline,
          ...(!soloId ? { friendId: friends[friendIndex]?.id } : {}),
        });
        await this.refresh();
        if (!this.hidden) {
          this.setData({ inviteOpen: false });
          this.showCampusProgress();
        }
      });
    },
    decideTask(event) {
      const { id, accept } = event.currentTarget.dataset;
      return this.perform(async () => {
        if (![true, false, 'true', 'false'].includes(accept)) {
          throw new Error('请选择接受或拒绝。');
        }
        await this.call('activity.decide', {
          activityId: id,
          accept: accept === true || accept === 'true',
        });
        await this.refresh();
      });
    },
    endTask(event) {
      return this.perform(async () => {
        await this.call('activity.end', { activityId: event.currentTarget.dataset.id });
        await this.refresh();
      });
    },
    checkIn(event) {
      const { activity, node } = event.currentTarget.dataset;
      return this.perform(async () => {
        await this.call('activity.checkIn', { activityId: activity, nodeId: node });
        await this.refresh();
        this.revealCompletedActivity(activity);
      });
    },
    revealCompletedActivity(activityId) {
      if (
        !this.hidden &&
        this.data.activities.some(({ id, status }) => id === activityId && status === 'completed')
      ) {
        this.setData({ activityHistoryOpen: true });
      }
    },
    noteVisit(event) {
      const { activity, node, date } = event.currentTarget.dataset;
      navigateOnce(
        this,
        wx,
        '/pages/record/index?date=' +
          date +
          '&write=1&activityId=' +
          encodeURIComponent(activity) +
          '&nodeId=' +
          encodeURIComponent(node),
      );
    },
    unlinkVisit(event) {
      const { id, version } = event.currentTarget.dataset;
      return this.perform(async () => {
        await this.call('journal.unlinkVisit', { entryId: id, expectedVersion: version });
        await this.refresh();
        if (!this.hidden) {
          wx.showToast?.({ title: '已移除打卡地点', icon: 'none' });
        }
      });
    },
    linkVisit(event) {
      const { id, version } = event.currentTarget.dataset;
      return this.perform(async () => {
        await this.call('journal.linkVisit', {
          ...this.data.visit,
          entryId: id,
          expectedVersion: version,
        });
        this.clearEntry();
        await this.refresh();
      });
    },
  },
});
