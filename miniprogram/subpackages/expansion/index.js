const environment = require('../../config/environment.local');
const { getPreview } = require('../../modules/expansion/preview');
const { WEATHER_TYPES, JOURNAL_TAGS } = require('../../shared/constants');
const { AUDIENCES } = require('../../shared/expansion-contract');
const { weatherLabel } = require('../../shared/weather');

const SECTIONS = [
  { id: 'journal', label: '心情日记' },
  { id: 'cards', label: '天气卡' },
  { id: 'campus', label: '校园行动' },
  { id: 'friends', label: '好友' },
  { id: 'tasks', label: '共同任务' },
];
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

Page({
  data: {
    available: false,
    section: 'journal',
    sections: SECTIONS,
    weatherTypes: WEATHER_TYPES,
    tags: JOURNAL_TAGS,
    labels: AUDIENCES.map(({ label }) => label),
    templates: [],
    profiles: [],
    friends: [],
    contacts: [],
    entries: [],
    days: [],
    cards: [],
    activities: [],
    actor: '',
    entry: newEntryDraft(),
    selectedTags: {},
    card: newCardDraft(),
    selectedFriends: {},
    templateIndex: 0,
    friendIndex: 0,
    taskDays: ['今晚截止', '明晚截止', '后天晚上截止'],
    taskDaysIndex: 0,
  },
  onLoad(query = {}) {
    this.preview = getPreview(environment);
    if (!this.preview) {
      return;
    }
    const today = this.preview.today();
    this.setData({
      available: true,
      today,
      date: today,
      profiles: this.preview.profiles,
      section: SECTIONS.some(({ id }) => id === query.section) ? query.section : 'journal',
      templates: this.preview.call(null, 'campus.browse'),
    });
  },
  onShow() {
    if (this.preview) {
      this.setData({ today: this.preview.today() });
      this.refresh();
    }
  },
  onHide() {
    this.actorRevision = (this.actorRevision || 0) + 1;
    this.setData({ openCard: null, cardPreview: null });
  },
  perform(action) {
    if (!this.preview) {
      return;
    }
    try {
      action();
      this.setData({ message: '' });
    } catch (error) {
      this.setData({ message: error.message || '暂时无法完成此操作。' });
    }
  },
  call(action, payload) {
    return this.preview.call(this.data.actor, action, payload);
  },
  refresh() {
    const { actor, date } = this.data;
    if (!actor) {
      return;
    }
    const contacts = this.call('friend.list');
    const friends = contacts.filter(({ status }) => status === 'accepted');
    this.setData({
      contacts,
      friends,
      friendIndex: Math.min(this.data.friendIndex, Math.max(0, friends.length - 1)),
      otherProfiles: this.data.profiles.filter(({ id }) => id !== actor),
      entries: this.call('journal.listDay', { date }).map(presentEntry),
      days: this.call('journal.days').map((entry) => ({
        ...entry,
        label: weatherLabel(entry.weather),
      })),
      cards: this.call('weatherCard.list').map(presentCard),
      openCard: null,
      activities: this.call('activity.list').map((activity) => presentActivity(activity, actor)),
    });
  },
  selectActor(event) {
    this.perform(() => {
      const actor = event.currentTarget.dataset.id;
      const profile = this.preview.profiles.find(({ id }) => id === actor);
      if (!profile) {
        return;
      }
      this.actorRevision = (this.actorRevision || 0) + 1;
      this.setData({
        actor,
        actorName: profile.name,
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
      });
      this.refresh();
    });
  },
  selectSection(event) {
    const section = event.currentTarget.dataset.id;
    if (SECTIONS.some(({ id }) => id === section)) {
      this.setData({ section, message: '' });
    }
  },
  selectDate(event) {
    const date = event.detail?.value || event.currentTarget.dataset.date;
    this.perform(() => {
      this.clearEntry();
      this.setData({ date });
      this.refresh();
    });
  },
  selectWeather(event) {
    this.setData({ 'entry.weather': event.currentTarget.dataset.id });
  },
  toggleTag(event) {
    const tag = event.currentTarget.dataset.id;
    const tags = this.data.entry.tags;
    const next = tags.includes(tag) ? tags.filter((id) => id !== tag) : tags.concat(tag);
    this.setData({ 'entry.tags': next, selectedTags: selectedIds(next) });
  },
  setEntryText(event) {
    this.setData({ 'entry.text': event.detail.value });
  },
  setWeatherName(event) {
    this.setData({ 'entry.weatherName': event.detail.value });
  },
  editEntry(event) {
    const entry = this.data.entries.find(({ id }) => id === event.currentTarget.dataset.id);
    if (entry) {
      this.setData({
        editId: entry.id,
        editVersion: entry.version,
        entry: {
          weather: entry.weather,
          weatherName: entry.weatherName || '',
          text: entry.text,
          tags: entry.tags,
        },
        selectedTags: selectedIds(entry.tags),
        visit: null,
      });
    }
  },
  clearEntry() {
    this.setData({ entry: newEntryDraft(), editId: '', visit: null, selectedTags: {} });
  },
  saveEntry() {
    this.perform(() => {
      const { date, entry, editId, editVersion, visit } = this.data;
      const { weather, weatherName, text, tags } = entry;
      const input = { date, weather, text, tags, ...(weather === 'CUSTOM' ? { weatherName } : {}) };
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
      section: 'cards',
      sourceId: event.currentTarget.dataset.id,
      cardId: '',
      card: newCardDraft(),
      selectedFriends: {},
      cardPreview: null,
      message: '',
    });
  },
  editCard(event) {
    const card = this.data.cards.find(({ id }) => id === event.currentTarget.dataset.id);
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
      this.setData({ sourceId: '', cardPreview: null, openCard: null });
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
        openCard: presentCard(this.call('weatherCard.get', { cardId: this.data.cardQuery.trim() })),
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
      this.setData({ section: 'tasks' });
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
    this.perform(() => {
      const visit = { activityId: activity, nodeId: node };
      this.clearEntry();
      this.setData({ visit, section: 'journal', date });
      this.refresh();
    });
  },
  linkVisit(event) {
    const { id, version } = event.currentTarget.dataset;
    this.perform(() => {
      this.call('journal.linkVisit', { ...this.data.visit, entryId: id, expectedVersion: version });
      this.clearEntry();
      this.refresh();
    });
  },
});
