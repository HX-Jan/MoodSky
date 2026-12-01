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
const { WEATHER_TYPES, JOURNAL_TAGS } = require('../../shared/constants');
const { AUDIENCES } = require('../../shared/expansion-contract');
const { weatherLabel } = require('../../shared/weather');

const STATUS = {
  active: '进行中',
  completed: '已完成',
  declined: '已拒绝',
  ended: '已结束',
  expired: '已过期',
};
const DAY = 24 * 60 * 60 * 1000;
const BUSINESS_TIME_OFFSET_MS = 8 * 60 * 60 * 1000;
const addFriendIntents = new WeakMap();

// The Mini Program runtime applies dotted setData paths in place.
function newEntryDraft() {
  return { weather: '', weatherName: '', text: '', tags: [] };
}

function newCardDraft() {
  return {
    audienceIndex: 0,
    friends: [],
    note: '',
    includeWeather: true,
    includeDate: true,
    includePlace: false,
  };
}

function presentEntry(entry) {
  const label = weatherLabel(entry.weather, entry.weatherName);
  const created = new Date(
    Number.isFinite(entry.createdAt) ? entry.createdAt + BUSINESS_TIME_OFFSET_MS : NaN,
  );
  if (!Number.isFinite(created.getTime())) {
    return { ...entry, label };
  }
  const timestamp = created.toISOString();
  const time = timestamp.slice(11, 16);
  const savedDate = timestamp.slice(0, 10);
  const createdTime =
    savedDate === entry.date ? time : '补记 ' + savedDate.slice(5).replace('-', '/') + ' ' + time;
  return { ...entry, label, createdTime };
}

function presentActivity(activity, self) {
  const mine = activity.progress.find((item) => item.self);
  const needsReply = activity.status === 'pending' && activity.from !== self;
  return {
    ...activity,
    statusLabel:
      activity.status === 'pending'
        ? needsReply
          ? '待你回复'
          : '等对方回复'
        : STATUS[activity.status],
    deadlineLabel: new Date(activity.deadline + BUSINESS_TIME_OFFSET_MS)
      .toISOString()
      .slice(0, 16)
      .replace('T', ' '),
    needsReply,
    canEnd:
      activity.status === 'active' || (activity.status === 'pending' && activity.from === self),
    nodes: activity.nodes.map((node) => ({ ...node, done: mine.completedNodes.includes(node.id) })),
    people: activity.progress.map((person, index) => ({
      ...person,
      index,
      total: person.completedNodes.length,
    })),
  };
}

function presentCard(card) {
  const audience = AUDIENCES.find(({ id }) => id === card.audience);
  return {
    ...card,
    audienceLabel: audience?.label || '',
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
    labels: AUDIENCES.map(({ label }) => label),
    templates: [],
    profiles: [],
    friends: [],
    incomingFriendRequests: [],
    sentFriendRequests: [],
    blockedFriends: [],
    entries: [],
    cards: [],
    activities: [],
    actor: '',
    actorIndex: 0,
    sourceId: '',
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
    activityHistoryOpen: false,
    inviteOpen: false,
    entry: newEntryDraft(),
    selectedTags: {},
    card: newCardDraft(),
    selectedFriends: {},
    templateIndex: 0,
    friendIndex: 0,
    taskDays: ['今晚截止', '明晚截止', '后天晚上截止'],
    taskDaysIndex: 0,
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
    },
    detached() {
      this.hidden = true;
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
        cardPreview: null,
        exportView: null,
        exportRawOpen: false,
        closePassword: '',
        closeOpen: false,
        rotationOpen: false,
        rotatedRecoveryCode: '',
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
      const entry = this.data.entries.find(({ id }) => id === query.entryId);
      if (query.cardId) {
        this.editCard({ currentTarget: { dataset: { id: query.cardId } } });
      } else if (entry && query.card === '1') {
        this.makeCard({ currentTarget: { dataset: { id: entry.id } } });
      } else if (entry) {
        this.setData({ focusedEntryId: entry.id });
      } else if (draft || query.write === '1') {
        this.setData({ writing: true, ...(draft ? { entry: draft } : {}) });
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
      const readsCards = scope === 'record' || scope === 'cards';
      const [templates, contacts, entries, cards, activities, profile] = await Promise.all([
        activity ? this.call('campus.browse') : [],
        actor && contact ? this.call('friend.list') : [],
        actor && journal ? this.call('journal.listDay', { date }) : [],
        actor && readsCards ? this.call('weatherCard.list') : [],
        actor && activity ? this.call('activity.list') : [],
        actor && scope === 'profile' && this.preview.cloud ? this.call('account.me') : null,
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
      const visibleActivities = activities
        .filter(({ memberIds }) =>
          scope === 'tasks' ? memberIds.length > 1 : memberIds.length === 1,
        )
        .map((item) => presentActivity(item, actor));
      if (scope === 'tasks') {
        visibleActivities.sort((left, right) => Number(right.needsReply) - Number(left.needsReply));
      }
      const activeActivities = visibleActivities.filter(
        ({ status }) => status === 'active' || status === 'pending',
      );
      const startedRoutes = new Set(activeActivities.map(({ templateId }) => templateId));
      this.setData({
        templates: templates.map((item) => {
          const available = item.nodes.every((node) => node.available !== false);
          return {
            ...item,
            available,
            started: scope === 'campus' && startedRoutes.has(item.id),
            label: available ? item.title : item.title + '（暂停）',
          };
        }),
        friends,
        incomingFriendRequests: contacts.filter(
          ({ status, incoming }) => status === 'pending' && incoming,
        ),
        sentFriendRequests: contacts.filter(
          ({ status, incoming }) => status === 'pending' && !incoming,
        ),
        blockedFriends: contacts.filter(({ status }) => status === 'blocked'),
        profile,
        entries: entries.map(presentEntry),
        cards: visibleCards,
        ownCards: visibleCards.filter(({ mine }) => mine),
        friendCards: visibleCards.filter(({ mine }) => !mine),
        activities: visibleActivities,
        activeActivities,
        friendIndex: Math.max(0, friendIndex),
        templateIndex: Math.max(0, templateIndex),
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
      if (this.data.scope === 'profile') {
        const intent = addFriendIntents.get(this.preview);
        addFriendIntents.delete(this.preview);
        if (intent?.actor === actor && this.data.profileSection !== 'friends') {
          this.showProfileSection('friends');
        }
      }
    },
    resetActor(actor) {
      this.actorRevision = (this.actorRevision || 0) + 1;
      this.entryBaseline = '';
      this.setData({
        actor,
        actorIndex: this.data.profiles.findIndex(({ id }) => id === actor),
        entry: newEntryDraft(),
        card: newCardDraft(),
        editId: '',
        focusedEntryId: '',
        writing: false,
        sourceId: '',
        visit: null,
        entries: [],
        cards: [],
        ownCards: [],
        friendCards: [],
        cardListView: 'mine',
        incomingFriendRequests: [],
        sentFriendRequests: [],
        blockedFriends: [],
        friends: [],
        activities: [],
        activeActivities: [],
        activityHistoryOpen: false,
        inviteOpen: false,
        profile: null,
        profileSection: '',
        openCard: null,
        cardPreview: null,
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
      const { scope, sourceId, editId, focusedEntryId } = this.data;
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
      } else if (
        action === 'weatherCard.save' &&
        sourceId &&
        sameInput(payload, this.cardInput())
      ) {
        this.closeCard();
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
        await this.call('auth.logout');
        this.preview.clear();
        await this.syncActor();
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
        await this.call('account.close', { confirm: 'CLOSE', password: this.data.closePassword });
        this.preview.clear();
        await this.syncActor();
      });
    },
    toggleRecoveryRotation() {
      this.setData({
        rotationOpen: !this.data.rotationOpen,
        rotatedRecoveryCode: '',
        closeOpen: false,
        closePassword: '',
      });
    },
    rotateRecovery(event) {
      const { password } = event.detail.value;
      const revision = this.actorRevision;
      return this.perform(async () => {
        const { recoveryCode } = await this.call('account.rotateRecovery', { password });
        if (revision === this.actorRevision && !this.hidden && this.data.rotationOpen) {
          this.setData({ rotatedRecoveryCode: recoveryCode });
        }
      });
    },
    selectProfileSection(event) {
      const section = event.currentTarget.dataset.section;
      if (this.data.busy || !['friends', 'account'].includes(section)) {
        return;
      }
      this.showProfileSection(this.data.profileSection === section ? '' : section);
    },
    showProfileSection(section) {
      this.setData({
        profileSection: section,
        exportView: null,
        exportRawOpen: false,
        closePassword: '',
        closeOpen: false,
        rotationOpen: false,
        rotatedRecoveryCode: '',
        message: '',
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
    openDay(event) {
      const { id, card } = event.currentTarget.dataset;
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
          (id ? '&entryId=' + encodeURIComponent(id) : '&write=1') +
          (card ? '&card=1' : ''),
        'navigateTo',
        undefined,
        () => this.preview.takeRecordDraft(date),
      );
    },
    selectWeather(event) {
      this.setData({ 'entry.weather': event.currentTarget.dataset.id, message: '' });
      this.updateLeaveGuard();
    },
    toggleTag(event) {
      const tag = event.currentTarget.dataset.id;
      const tags = this.data.entry.tags;
      const next = tags.includes(tag) ? tags.filter((id) => id !== tag) : tags.concat(tag);
      this.setData({ 'entry.tags': next, selectedTags: selectedIds(next) });
      this.updateLeaveGuard();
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
      this.entryBaseline = JSON.stringify([
        entry.weather,
        entry.weatherName || '',
        entry.text,
        entry.tags,
      ]);
      this.setData({
        editId: entry.id,
        editVersion: entry.version,
        entry: {
          weather: entry.weather,
          weatherName: entry.weatherName || '',
          text: entry.text,
          tags: [...entry.tags],
        },
        selectedTags: selectedIds(entry.tags),
        visit: null,
        sourceId: '',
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
        editId: '',
        writing: false,
        visit: null,
        selectedTags: {},
        message: '',
      });
      this.updateLeaveGuard();
    },
    updateLeaveGuard() {
      if (this.data.scope !== 'record') {
        return;
      }
      const { entry, sourceId } = this.data;
      const { weather, weatherName, text, tags } = entry;
      const dirty = this.entryBaseline
        ? JSON.stringify([weather, weatherName, text, tags]) !== this.entryBaseline
        : Boolean(weather || weatherName || text || tags.length);
      syncLeaveGuard(this, wx, dirty || sourceId ? '有未保存的内容，确定离开吗？' : '');
    },
    entrySaveAction() {
      return this.data.editId ? 'journal.updateEntry' : 'journal.createEntry';
    },
    entryInput() {
      const { date, entry, editId, editVersion, visit } = this.data;
      const { weather, weatherName, text, tags } = entry;
      return {
        date,
        weather,
        text,
        tags,
        ...(weather === 'CUSTOM' ? { weatherName } : {}),
        ...(editId ? { entryId: editId, expectedVersion: editVersion } : visit ? { visit } : {}),
      };
    },
    saveEntry() {
      return this.perform(async () => {
        await this.call(this.entrySaveAction(), this.entryInput());
        this.clearEntry();
        await this.refresh();
        wx.showToast?.({ title: '已保存', icon: 'success' });
        if (this.data.context?.fromTask) {
          backOrHome(wx);
        }
      });
    },
    deleteEntry(event) {
      const { id, version } = event.currentTarget.dataset;
      const revision = this.actorRevision;
      wx.showModal({
        title: '删除这条日记？',
        content: '由它制作的天气卡也会被收回。',
        success: ({ confirm }) => {
          if (confirm && revision === this.actorRevision) {
            return this.perform(async () => {
              await this.call('journal.deleteEntry', { entryId: id, expectedVersion: version });
              if (this.data.focusedEntryId === id) {
                this.showDayEntries();
              }
              this.clearEntry();
              this.setData({ openCard: null });
              await this.refresh();
            });
          }
        },
      });
    },
    makeCard(event) {
      const sourceId = event.currentTarget.dataset.id;
      this.setData({
        sourceId,
        cardSourceHasPlace: this.data.entries.some(({ id, visit }) => id === sourceId && !!visit),
        cardId: '',
        card: newCardDraft(),
        selectedFriends: {},
        cardPreview: null,
        message: '',
      });
      this.updateLeaveGuard();
    },
    closeCard() {
      this.setData({ sourceId: '', cardPreview: null, message: '' });
      this.updateLeaveGuard();
    },
    editCard(event) {
      const card = this.data.cards.find(({ id }) => id === event.currentTarget.dataset.id);
      if (card?.mine && this.data.scope === 'cards') {
        navigateOnce(
          this,
          wx,
          '/pages/record/index?date=' + card.sourceDate + '&cardId=' + encodeURIComponent(card.id),
        );
        return;
      }
      if (card?.mine) {
        const { fields } = card;
        this.setData({
          cardId: card.id,
          cardVersion: card.version,
          sourceId: card.sourceId,
          cardSourceHasPlace: this.data.entries.some(
            ({ id, visit }) => id === card.sourceId && !!visit,
          ),
          cardPreview: null,
          selectedFriends: selectedIds(card.friends),
          card: {
            audienceIndex: AUDIENCES.findIndex(({ id }) => id === card.audience),
            friends: card.friends,
            note: fields.note || '',
            includeWeather: !!fields.weather,
            includeDate: !!fields.date,
            includePlace: !!fields.place,
          },
        });
        this.updateLeaveGuard();
      }
    },
    selectAudience(event) {
      const audienceIndex = Number(event.detail.value);
      this.setData({
        'card.audienceIndex': audienceIndex,
        ...(this.data.cloud && audienceIndex !== 0 ? { 'card.note': '' } : {}),
        cardPreview: null,
      });
    },
    changeAudienceFriends(event) {
      this.setData({
        'card.friends': event.detail.value,
        selectedFriends: selectedIds(event.detail.value),
        cardPreview: null,
      });
    },
    setCardField(event) {
      const field = event.currentTarget.dataset.field;
      if (['note', 'includeWeather', 'includeDate', 'includePlace'].includes(field)) {
        this.setData({ ['card.' + field]: event.detail.value, cardPreview: null });
      }
    },
    cardInput() {
      const { card, sourceId, cardId, cardVersion } = this.data;
      const { audienceIndex, ...fields } = card;
      return {
        ...fields,
        audience: AUDIENCES[audienceIndex].id,
        sourceId,
        ...(cardId ? { cardId, expectedVersion: cardVersion } : {}),
      };
    },
    previewCard() {
      return this.perform(async () => {
        const result = await this.call('weatherCard.preview', this.cardInput());
        this.setData({ cardPreview: presentCard(result) });
      });
    },
    saveCard() {
      return this.perform(async () => {
        await this.call('weatherCard.save', this.cardInput());
        this.closeCard();
        await this.refresh();
        if (!this.hidden) {
          wx.showToast?.({ title: '已存到我的天气卡', icon: 'none' });
        }
      });
    },
    publishCard(event) {
      const { id, version, revoke } = event.currentTarget.dataset;
      const card = this.data.cards.find((item) => item.id === id);
      if (this.data.cloud && !revoke && card?.audience !== 'SELF') {
        const revision = this.actorRevision;
        wx.showModal({
          title: '发布天气卡？',
          content: '可见范围为「' + card.audienceLabel + '」。发布后，有权限的人可以看到所选字段。',
          success: ({ confirm }) => {
            if (confirm && revision === this.actorRevision) {
              this.writePublication(id, version, revoke);
            }
          },
        });
        return;
      }
      return this.writePublication(id, version, revoke);
    },
    writePublication(id, version, revoke) {
      return this.perform(async () => {
        await this.call(revoke ? 'weatherCard.revoke' : 'weatherCard.publish', {
          cardId: id,
          expectedVersion: version,
        });
        this.setData({ openCard: null });
        await this.refresh();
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
    endFriendship(event) {
      const { id, block } = event.currentTarget.dataset;
      return this.perform(async () => {
        await this.call('friend.end', { friendId: id, block: block === true });
        this.setData({ openCard: null, cardPreview: null });
        await this.refresh();
      });
    },
    chooseTaskOption(event) {
      const field = event.currentTarget.dataset.field;
      if (['templateIndex', 'friendIndex', 'taskDaysIndex'].includes(field)) {
        this.setData({ [field]: Number(event.detail.value) });
      }
    },
    toggleInvite() {
      this.setData({ inviteOpen: !this.data.inviteOpen });
    },
    toggleActivityHistory() {
      this.setData({ activityHistoryOpen: !this.data.activityHistoryOpen });
    },
    showCampusProgress() {
      wx.pageScrollTo?.({ scrollTop: 0, duration: 160 });
    },
    startActivity(event) {
      return this.perform(async () => {
        const { templates, templateIndex, friends, friendIndex, taskDaysIndex } = this.data;
        const today = this.preview.today();
        const soloId = event.currentTarget.dataset.id;
        if (soloId && templates.some(({ id, started }) => id === soloId && started)) {
          this.showCampusProgress();
          return;
        }
        if (!soloId && (!friends[friendIndex] || !templates[templateIndex])) {
          throw new Error('请先添加一位好友。');
        }
        const days = soloId ? 0 : [0, 1, 2][taskDaysIndex];
        await this.call('activity.start', {
          templateId: soloId || templates[templateIndex].id,
          deadline: Date.parse(today + 'T00:00:00+08:00') + (days + 1) * DAY,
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
        await this.call('activity.decide', { activityId: id, accept });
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
          '&activityId=' +
          encodeURIComponent(activity) +
          '&nodeId=' +
          encodeURIComponent(node),
      );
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
