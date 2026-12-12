const { JOURNAL_TAGS } = require('../../shared/constants');
const {
  AUDIENCES,
  CUSTOM_JOURNAL_TAG_PREFIX,
  customJournalTagLabel,
} = require('../../shared/expansion-contract');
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
const DEADLINE_STEP_MS = 2 * 60 * 60 * 1000;
const DEADLINE_LEAD_MS = 30 * 60 * 1000;

function codePointCount(value) {
  return typeof value === 'string' ? Array.from(value).length : 0;
}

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

module.exports = {
  DAY,
  codePointCount,
  newEntryDraft,
  newCampusDraft,
  journalTagOptions,
  clipboardDeclarationUnavailable,
  friendCodePlatformCall,
  presentEntry,
  deadlineOptions,
  presentActivity,
  presentCard,
  selectedIds,
};
