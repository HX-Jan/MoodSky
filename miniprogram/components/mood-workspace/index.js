const environment = require('../../config/environment.local');
const { getPreview } = require('../../modules/expansion/preview');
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
  pending: '等待接受',
  active: '进行中',
  completed: '已完成',
  declined: '已拒绝',
  ended: '已结束',
  expired: '已过期',
};
const DAY = 24 * 60 * 60 * 1000;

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
  return { ...entry, label: weatherLabel(entry.weather, entry.weatherName) };
}

function presentActivity(activity, self) {
  const mine = activity.progress.find((item) => item.self);
  return {
    ...activity,
    statusLabel: STATUS[activity.status],
    deadlineLabel: new Date(activity.deadline + 8 * 3600000)
      .toISOString()
      .slice(0, 16)
      .replace('T', ' '),
    needsReply: activity.status === 'pending' && activity.from !== self,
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
    contacts: [],
    entries: [],
    cards: [],
    activities: [],
    actor: '',
    actorIndex: 0,
    sourceId: '',
    editId: '',
    visit: null,
    expandingFriends: false,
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
    attached() {
      this.preview = getPreview(environment);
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
        templates: ['campus', 'tasks'].includes(this.data.scope)
          ? this.preview.call(null, 'campus.browse')
          : [],
      });
      this.syncActor();
      if (this.data.scope === 'record') {
        const draft = this.preview.takeRecordDraft(date);
        const entry = this.data.entries.find(({ id }) => id === query.entryId);
        if (query.cardId) {
          this.editCard({ currentTarget: { dataset: { id: query.cardId } } });
        } else if (entry && query.card === '1') {
          this.makeCard({ currentTarget: { dataset: { id: entry.id } } });
        } else if (entry) {
          this.loadEntry(entry);
        } else if (draft) {
          this.setData({ entry: draft });
        }
        if (!entry && query.activityId && query.nodeId) {
          this.setData({ visit: { activityId: query.activityId, nodeId: query.nodeId } });
        }
        this.updateLeaveGuard();
      }
    },
    detached() {
      this.actorRevision = (this.actorRevision || 0) + 1;
      if (this.data.scope === 'record') {
        syncLeaveGuard(this, wx, '');
      }
    },
  },
  pageLifetimes: {
    show() {
      resetPageNavigation(this);
      if (!this.preview) {
        return;
      }
      const { today, date, scope } = this.data;
      const nextToday = this.preview.today();
      this.setData({
        today: nextToday,
        date: scope === 'today' && date === today ? nextToday : date,
      });
      this.syncActor();
      if (scope === 'record') {
        this._leaveGuardNeedsSync = true;
        this.updateLeaveGuard();
      }
    },
    hide() {
      pausePageNavigation(this);
      this.actorRevision = (this.actorRevision || 0) + 1;
      this.setData({ openCard: null, cardPreview: null, message: '' });
    },
  },
  methods: {
    perform(action) {
      if (!this.preview) {
        return;
      }
      try {
        action();
        this.setData({ message: '' });
      } catch (error) {
        const message = error.message || '暂时无法完成此操作。';
        this.setData({ message });
        wx.showToast?.({ title: message, icon: 'none' });
      }
    },
    call(action, payload) {
      return this.preview.call(this.data.actor, action, payload);
    },
    refresh() {
      const { actor, date, scope } = this.data;
      if (!actor) {
        return;
      }
      const patch = {};
      if (['record', 'tasks', 'profile'].includes(scope)) {
        const contacts = this.call('friend.list');
        const friends = contacts.filter(({ status }) => status === 'accepted');
        patch.contacts = contacts;
        patch.friends = friends;
        patch.friendIndex = Math.min(this.data.friendIndex, Math.max(0, friends.length - 1));
        patch.otherProfiles = this.data.profiles.filter(
          ({ id }) => id !== actor && !contacts.some((contact) => contact.id === id),
        );
      }
      if (scope === 'today' || scope === 'record') {
        patch.entries = this.call('journal.listDay', { date }).map(presentEntry);
        patch.dateYear = date.slice(0, 4);
        patch.dateMonthDay = date.slice(5).replace('-', '/');
        patch.canCreate = canCreateEntry(date);
      }
      if (scope === 'record' || scope === 'cards') {
        const cards = this.call('weatherCard.list').map(presentCard);
        patch.cards = cards;
        if (scope === 'record') {
          const entryIds = new Set(patch.entries.map(({ id }) => id));
          patch.cards = cards.filter((card) => card.mine && entryIds.has(card.sourceId));
        }
        patch.openCard = null;
      }
      if (scope === 'tasks' || scope === 'campus') {
        patch.activities = this.call('activity.list')
          .filter(({ memberIds }) =>
            scope === 'tasks' ? memberIds.length > 1 : memberIds.length === 1,
          )
          .map((activity) => presentActivity(activity, actor));
      }
      this.setData(patch);
    },
    syncActor() {
      const actor = this.preview.currentActor();
      if (actor !== this.data.actor) {
        this.actorRevision = (this.actorRevision || 0) + 1;
        this.setData({
          actor,
          actorIndex: this.data.profiles.findIndex(({ id }) => id === actor),
          entry: newEntryDraft(),
          card: newCardDraft(),
          editId: '',
          sourceId: '',
          visit: null,
          openCard: null,
          cardPreview: null,
          selectedTags: {},
          selectedFriends: {},
          cardQuery: '',
          friendIndex: 0,
          message: '',
        });
      }
      this.refresh();
    },
    selectActor(event) {
      const profile = this.data.profiles[Number(event.detail.value)];
      if (profile) {
        this.preview.selectActor(profile.id);
        this.syncActor();
      }
    },
    toggleFriends() {
      this.setData({ expandingFriends: !this.data.expandingFriends, message: '' });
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
      if (date !== this.data.date) {
        this.clearEntry();
        this.setData({ date, message: '' });
        this.refresh();
      }
    },
    openCampus() {
      navigateOnce(this, wx, '/pages/campus/index');
    },
    openTasks() {
      navigateOnce(this, wx, '/pages/tasks/index', 'switchTab');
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
          (id ? '&entryId=' + encodeURIComponent(id) : '') +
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
    clearEntry() {
      this.entryBaseline = '';
      this.setData({
        entry: newEntryDraft(),
        editId: '',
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
    saveEntry() {
      this.perform(() => {
        const { date, entry, editId, editVersion, visit } = this.data;
        const { weather, weatherName, text, tags } = entry;
        const input = {
          date,
          weather,
          text,
          tags,
          ...(weather === 'CUSTOM' ? { weatherName } : {}),
        };
        if (editId) {
          this.call('journal.updateEntry', {
            ...input,
            entryId: editId,
            expectedVersion: editVersion,
          });
        } else {
          this.call('journal.createEntry', { ...input, ...(visit ? { visit } : {}) });
        }
        this.clearEntry();
        this.refresh();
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
            this.perform(() => {
              this.call('journal.deleteEntry', { entryId: id, expectedVersion: version });
              this.clearEntry();
              this.setData({ openCard: null });
              this.refresh();
            });
          }
        },
      });
    },
    makeCard(event) {
      this.setData({
        sourceId: event.currentTarget.dataset.id,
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
      this.setData({ 'card.audienceIndex': Number(event.detail.value), cardPreview: null });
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
      this.perform(() => {
        const result = this.call('weatherCard.preview', this.cardInput());
        this.setData({ cardPreview: presentCard(result) });
      });
    },
    saveCard() {
      this.perform(() => {
        this.call('weatherCard.save', this.cardInput());
        this.closeCard();
        this.refresh();
      });
    },
    publishCard(event) {
      const { id, version, revoke } = event.currentTarget.dataset;
      this.perform(() => {
        this.call(revoke ? 'weatherCard.revoke' : 'weatherCard.publish', {
          cardId: id,
          expectedVersion: version,
        });
        this.setData({ openCard: null });
        this.refresh();
      });
    },
    setCardQuery(event) {
      this.setData({ cardQuery: event.detail.value });
    },
    readCard() {
      this.setData({ openCard: null });
      this.perform(() => {
        this.setData({
          openCard: presentCard(
            this.call('weatherCard.get', { cardId: this.data.cardQuery.trim() }),
          ),
        });
      });
    },
    sendFriendRequest(event) {
      this.perform(() => {
        this.call('friend.request', { friendId: event.currentTarget.dataset.id });
        this.refresh();
      });
    },
    decideFriendRequest(event) {
      const { id, accept } = event.currentTarget.dataset;
      this.perform(() => {
        this.call('friend.decide', { friendId: id, accept });
        this.refresh();
      });
    },
    endFriendship(event) {
      const { id, block } = event.currentTarget.dataset;
      this.perform(() => {
        this.call('friend.end', { friendId: id, block: block === true });
        this.setData({ openCard: null, cardPreview: null });
        this.refresh();
      });
    },
    chooseTaskOption(event) {
      const field = event.currentTarget.dataset.field;
      if (['templateIndex', 'friendIndex', 'taskDaysIndex'].includes(field)) {
        this.setData({ [field]: Number(event.detail.value) });
      }
    },
    startActivity(event) {
      this.perform(() => {
        const { templates, templateIndex, friends, friendIndex, taskDaysIndex } = this.data;
        const today = this.preview.today();
        const soloId = event.currentTarget.dataset.id;
        if (!soloId && !friends[friendIndex]) {
          throw new Error('请先添加一位好友。');
        }
        const days = soloId ? 0 : [0, 1, 2][taskDaysIndex];
        this.call('activity.start', {
          templateId: soloId || templates[templateIndex].id,
          deadline: Date.parse(today + 'T00:00:00+08:00') + (days + 1) * DAY,
          ...(!soloId ? { friendId: friends[friendIndex]?.id } : {}),
        });
        this.refresh();
      });
    },
    decideTask(event) {
      const { id, accept } = event.currentTarget.dataset;
      this.perform(() => {
        this.call('activity.decide', { activityId: id, accept });
        this.refresh();
      });
    },
    endTask(event) {
      this.perform(() => {
        this.call('activity.end', { activityId: event.currentTarget.dataset.id });
        this.refresh();
      });
    },
    checkIn(event) {
      const { activity, node } = event.currentTarget.dataset;
      this.perform(() => {
        this.call('activity.checkIn', { activityId: activity, nodeId: node });
        this.refresh();
      });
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
      this.perform(() => {
        this.call('journal.linkVisit', {
          ...this.data.visit,
          entryId: id,
          expectedVersion: version,
        });
        this.clearEntry();
        this.refresh();
      });
    },
  },
});
