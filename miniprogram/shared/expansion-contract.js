const { AppError } = require('./result');
const { JOURNAL_TAGS } = require('./constants');
const { isBusinessDate } = require('./date');

const NICKNAME_LIMIT = 24;
const CAMPUS_PUBLICATION_TAGS = Object.freeze([
  '散步',
  '阅读',
  '自习',
  '拍照',
  '运动',
  '休息',
  '观景',
]);
const CAMPUS_PUBLICATION_LIMITS = Object.freeze({ place: 48, description: 240, tip: 160 });
const CUSTOM_TAG_LIMIT = 12;
const CUSTOM_TAGS_PER_KIND = 20;
const CUSTOM_JOURNAL_TAG_PREFIX = 'custom:';
const TAG_KINDS = Object.freeze([
  { id: 'journal', label: '日记标签' },
  { id: 'campus', label: '校园标签' },
]);
const NICKNAMES = Object.freeze([
  '晴空旅人',
  '湖畔散步',
  '书屋常客',
  '晚风听雨',
  '旗山漫游',
  '安静看云',
  '暖阳小憩',
  '森林收集者',
]);

const JOURNAL_CARD_AUDIENCES = Object.freeze([
  { id: 'SELF', label: '仅自己可见' },
  { id: 'FRIENDS_ALL', label: '全部好友可见' },
  { id: 'FRIENDS_INCLUDE', label: '指定好友可见' },
  { id: 'FRIENDS_EXCLUDE', label: '部分好友不可见' },
]);

const AUDIENCES = Object.freeze([...JOURNAL_CARD_AUDIENCES, { id: 'PUBLIC', label: '公开' }]);

const WORKSPACE_REFRESH = 'workspace.refresh';
const WORKSPACE_READ_ACTIONS = {
  templates: 'campus.browse',
  contacts: 'friend.list',
  entries: 'journal.listDay',
  cards: 'weatherCard.list',
  activities: 'activity.list',
  profile: 'account.me',
  results: 'friend.results',
  publications: 'campus.publications',
  tags: 'profile.tags',
};
const WORKSPACE_SCOPE_FIELDS = {
  today: ['entries'],
  record: ['contacts', 'entries', 'cards', 'tags'],
  campus: ['templates', 'activities', 'publications', 'tags'],
  tasks: ['templates', 'contacts', 'activities'],
  profile: ['contacts', 'activities', 'profile', 'results', 'tags'],
  cards: ['cards'],
};

function workspaceReadPlan({ scope, date, includeCards }, authenticated = true) {
  const fields = Object.hasOwn(WORKSPACE_SCOPE_FIELDS, scope) ? WORKSPACE_SCOPE_FIELDS[scope] : [];
  return fields
    .filter(
      (field) =>
        (authenticated || field === 'templates') &&
        (field !== 'cards' || scope !== 'record' || includeCards === true),
    )
    .map((field) => [
      field,
      WORKSPACE_READ_ACTIONS[field],
      field === 'entries' ? { date } : undefined,
    ]);
}

const READ_ACTIONS = Object.freeze([
  WORKSPACE_REFRESH,
  'account.me',
  'account.export',
  'profile.tags',
  'campus.browse',
  'campus.publications',
  'journal.listDay',
  'journal.days',
  'weatherCard.preview',
  'weatherCard.get',
  'weatherCard.list',
  'friend.lookup',
  'friend.list',
  'friend.results',
  'activity.list',
]);
const PUBLIC_ACTIONS = Object.freeze(['campus.browse']);
const AUTH_ACTIONS = Object.freeze(['auth.register', 'auth.login', 'auth.recover', 'auth.logout']);
const PASSWORD_CONFIRMATION_ACTIONS = Object.freeze([
  'account.close',
  'account.rotateRecovery',
  'account.changePassword',
]);

function requireCondition(condition, code, message) {
  if (!condition) {
    throw new AppError(code, message);
  }
}

function invalidUnless(condition, message) {
  requireCondition(condition, 'INVALID_INPUT', message);
}

function checkedNickname(value) {
  const name = typeof value === 'string' ? value.trim() : '';
  invalidUnless(
    name.length > 0 &&
      Array.from(name).length <= NICKNAME_LIMIT &&
      !/[\u0000-\u001f\u007f-\u009f\u2028\u2029]/u.test(name),
    '请输入 1 至 24 个字符的昵称。',
  );
  return name;
}

function checkedTagName(value) {
  const name = typeof value === 'string' ? value.trim() : '';
  invalidUnless(
    name.length > 0 &&
      Array.from(name).length <= CUSTOM_TAG_LIMIT &&
      !/[\u0000-\u001f\u007f-\u009f\u2028\u2029]/u.test(name),
    '标签需填写 1 至 ' + CUSTOM_TAG_LIMIT + ' 个字符。',
  );
  return name;
}

function checkedTagChange({ kind, name, previous }) {
  invalidUnless(
    TAG_KINDS.some(({ id }) => id === kind),
    '标签类别无效。',
  );
  const label = checkedTagName(name);
  const presets =
    kind === 'journal' ? JOURNAL_TAGS.map((tag) => tag.label) : CAMPUS_PUBLICATION_TAGS;
  invalidUnless(!presets.includes(label), '已有同名的预设标签。');
  return {
    kind,
    name: label,
    previous: previous === undefined ? undefined : checkedTagName(previous),
  };
}

function customJournalTagLabel(tag) {
  return typeof tag === 'string' && tag.startsWith(CUSTOM_JOURNAL_TAG_PREFIX)
    ? tag.slice(CUSTOM_JOURNAL_TAG_PREFIX.length)
    : '';
}

function checkedCampusPublication({ place, tags, description, tip = '', duration }) {
  function field(value, key, label, minimum = 1) {
    const limit = CAMPUS_PUBLICATION_LIMITS[key];
    const text = typeof value === 'string' ? value.trim() : '';
    const length = Array.from(text).length;
    invalidUnless(
      typeof value === 'string' && length >= minimum && length <= limit,
      label + '需填写 ' + minimum + ' 至 ' + limit + ' 个字符。',
    );
    return text;
  }
  invalidUnless(
    Array.isArray(tags) && tags.length >= 1 && tags.length <= 3,
    '请选择 1 至 3 个活动标签。',
  );
  const labels = tags.map(checkedTagName);
  invalidUnless(new Set(labels).size === labels.length, '活动标签不能重复。');
  invalidUnless(
    duration === undefined || (Number.isInteger(duration) && duration >= 5 && duration <= 1440),
    '预计时长需为 5 至 1440 分钟的整数。',
  );
  return {
    place: field(place, 'place', '地点'),
    tags: labels,
    description: field(description, 'description', '简介'),
    tip: field(tip, 'tip', '到访提示', 0),
    ...(duration === undefined ? {} : { duration }),
  };
}

function notFoundUnless(condition) {
  requireCondition(condition, 'NOT_FOUND', '暂时无法查看此内容。');
}

function conflictUnless(condition, message) {
  requireCondition(condition, 'CONFLICT', message);
}

function cardAudience(value, friendIds, isFriend, audiences = AUDIENCES) {
  invalidUnless(
    audiences.some(({ id }) => id === value),
    '请选择可见范围。',
  );
  if (value === 'SELF' || value === 'PUBLIC' || value === 'FRIENDS_ALL') {
    return [];
  }
  invalidUnless(
    Array.isArray(friendIds) &&
      friendIds.length > 0 &&
      friendIds.length <= 50 &&
      new Set(friendIds).size === friendIds.length &&
      friendIds.every((id) => typeof id === 'string' && isFriend(id)),
    '请至少选择一位当前好友，最多选择 50 位。',
  );
  return friendIds.slice();
}

function validateExpansionRequest(request) {
  invalidUnless(
    request &&
      typeof request === 'object' &&
      typeof request.action === 'string' &&
      (request.payload === undefined ||
        (request.payload &&
          typeof request.payload === 'object' &&
          !Array.isArray(request.payload))),
    '请求格式无效。',
  );
  const payload = request.payload || {};
  invalidUnless(
    !['actor', 'actorId', 'userId', 'ownerId', 'openid', 'role'].some((key) =>
      Object.prototype.hasOwnProperty.call(payload, key),
    ),
    '账号身份由服务端会话确定。',
  );
  if (request.action === WORKSPACE_REFRESH) {
    const { scope, date, includeCards } = payload;
    invalidUnless(
      typeof scope === 'string' &&
        Object.hasOwn(WORKSPACE_SCOPE_FIELDS, scope) &&
        (scope === 'today' || scope === 'record' ? isBusinessDate(date) : date === undefined) &&
        (includeCards === undefined || (scope === 'record' && typeof includeCards === 'boolean')),
      '工作区查询范围无效。',
    );
  }
  return payload;
}

module.exports = {
  AUDIENCES,
  JOURNAL_CARD_AUDIENCES,
  NICKNAMES,
  NICKNAME_LIMIT,
  checkedNickname,
  CAMPUS_PUBLICATION_TAGS,
  CAMPUS_PUBLICATION_LIMITS,
  CUSTOM_TAG_LIMIT,
  CUSTOM_TAGS_PER_KIND,
  CUSTOM_JOURNAL_TAG_PREFIX,
  TAG_KINDS,
  checkedTagChange,
  customJournalTagLabel,
  checkedCampusPublication,
  AUTH_ACTIONS,
  PASSWORD_CONFIRMATION_ACTIONS,
  READ_ACTIONS,
  PUBLIC_ACTIONS,
  WORKSPACE_REFRESH,
  workspaceReadPlan,
  requireCondition,
  invalidUnless,
  notFoundUnless,
  conflictUnless,
  cardAudience,
  validateExpansionRequest,
};
