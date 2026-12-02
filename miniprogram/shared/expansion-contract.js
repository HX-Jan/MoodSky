const { AppError } = require('./result');

const NICKNAME_LIMIT = 24;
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

const AUDIENCES = Object.freeze([
  { id: 'SELF', label: '仅自己' },
  { id: 'PUBLIC', label: '公开' },
  { id: 'FRIENDS_INCLUDE', label: '指定好友可见' },
  { id: 'FRIENDS_EXCLUDE', label: '指定好友不可见' },
]);

const READ_ACTIONS = Object.freeze([
  'account.me',
  'account.export',
  'campus.browse',
  'journal.listDay',
  'journal.days',
  'weatherCard.preview',
  'weatherCard.get',
  'weatherCard.list',
  'friend.lookup',
  'friend.list',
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

function notFoundUnless(condition) {
  requireCondition(condition, 'NOT_FOUND', '暂时无法查看此内容。');
}

function conflictUnless(condition, message) {
  requireCondition(condition, 'CONFLICT', message);
}

function cardAudience(value, friendIds, isFriend) {
  invalidUnless(
    AUDIENCES.some(({ id }) => id === value),
    '请选择可见范围。',
  );
  if (value === 'SELF' || value === 'PUBLIC') {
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
  return payload;
}

module.exports = {
  AUDIENCES,
  NICKNAMES,
  NICKNAME_LIMIT,
  checkedNickname,
  AUTH_ACTIONS,
  PASSWORD_CONFIRMATION_ACTIONS,
  READ_ACTIONS,
  PUBLIC_ACTIONS,
  requireCondition,
  invalidUnless,
  notFoundUnless,
  conflictUnless,
  cardAudience,
  validateExpansionRequest,
};
