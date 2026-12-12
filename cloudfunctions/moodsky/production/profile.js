const { createHash } = require('node:crypto');
const { AppError } = require('../shared/result');
const { DEFAULT_PREFERENCES } = require('../shared/constants');
const { profileFields, profileView, MAX_AVATAR_BYTES } = require('../shared/profile');
const { createSourceRevisionWriter } = require('../services/account-data');
const profileDigest = (fields, version) =>
  createHash('sha256')
    .update(JSON.stringify([fields, version]))
    .digest('hex');
function createProductionProfile({
  db,
  transactions,
  now = () => new Date(),
  reviewNickname,
  reviewAvatar,
}) {
  const bump = createSourceRevisionWriter({ db });
  return async (request) => {
    const { payload, requestId } = request;
    const ownerId = request.actor.accountId;
    const writing = payload.operation === 'set';
    const allowed = writing
      ? ['operation', 'nickname', 'avatarData', 'expectedVersion']
      : ['operation'];
    if (
      !['get', 'set'].includes(payload.operation) ||
      Object.keys(payload).some((key) => !allowed.includes(key))
    ) {
      throw new AppError('INVALID_INPUT', '个人资料操作或字段无效。');
    }
    const expectedVersion = payload.expectedVersion;
    let fields, digest;
    if (writing) {
      fields = profileFields(payload);
      if (
        !Number.isSafeInteger(expectedVersion) ||
        expectedVersion < 0 ||
        expectedVersion >= Number.MAX_SAFE_INTEGER
      ) {
        throw new AppError('INVALID_INPUT', '请重新读取个人资料后再保存。');
      }
      if (fields.avatarData) {
        const [header, encoded] = fields.avatarData.split(',');
        const bytes = Buffer.from(encoded, 'base64');
        const png = bytes.subarray(0, 8).toString('hex') === '89504e470d0a1a0a';
        const jpeg =
          bytes[0] === 255 &&
          bytes[1] === 216 &&
          bytes[2] === 255 &&
          bytes[bytes.length - 2] === 255 &&
          bytes[bytes.length - 1] === 217;
        if (
          bytes.length > MAX_AVATAR_BYTES ||
          bytes.toString('base64') !== encoded ||
          !(header === 'data:image/png;base64' ? png : jpeg)
        ) {
          throw new AppError('INVALID_INPUT', '头像文件无效，请重新选择。');
        }
      }
      digest = profileDigest(fields, expectedVersion);
    }
    const apply = (approved) =>
      transactions.withOwner(ownerId, async () => {
        const tx = transactions.transaction(ownerId);
        const ref = tx.collection('preferences').doc('pref_' + ownerId);
        const row = (await ref.get()).data;
        if (row && row.ownerId !== ownerId) {
          throw new AppError('FORBIDDEN', '无法访问此个人资料。');
        }
        const current = profileView(row?.profile);
        if (!writing) {
          return { profile: current };
        }
        if (row?.profile?.requestId === requestId) {
          if (row.profile.digest !== digest) {
            throw new AppError('CONFLICT', '原操作内容已变化，请重新读取。');
          }
          return { profile: current };
        }
        if (current.version !== expectedVersion) {
          throw new AppError('CONFLICT', '个人资料已更新，请重新读取后修改。');
        }
        const nickname = fields.nickname === current.nickname ? '' : fields.nickname;
        const avatar = fields.avatarData === current.avatarData ? '' : fields.avatarData;
        if (nickname || avatar) {
          if (!approved) {
            return { review: { nickname, avatar } };
          }
          if (
            approved.digest !== digest ||
            approved.nickname !== nickname ||
            approved.avatar !== avatar
          ) {
            throw new AppError('CONFLICT', '审核内容已变化，请重新读取后修改。');
          }
        }
        const updatedAt = now().toISOString();
        const profile = { ...fields, version: current.version + 1, updatedAt, requestId, digest };
        const saved = { ...DEFAULT_PREFERENCES, ...row, ownerId, profile, updatedAt };
        delete saved._id;
        await ref.set({ data: saved });
        await bump(ownerId, 'preferences', tx);
        transactions.changed(ownerId);
        return { profile: profileView(profile) };
      });
    const result = await apply();
    if (!result.review) {
      return result.profile;
    }
    const { nickname, avatar } = result.review;
    if (avatar && !reviewAvatar) {
      throw new AppError('NOT_IMPLEMENTED', '自定义头像暂不可用，可以移除旧头像或仅修改昵称。');
    }
    // Only an explicit pass authorizes new content. Network calls cannot run
    // inside a database transaction that may be retried by the SDK.
    if (nickname) {
      const suggestion = await reviewNickname?.(nickname);
      if (suggestion === 'review' || suggestion === 'risky') {
        throw new AppError('INVALID_INPUT', '这个昵称暂不能使用，请换一个。');
      }
      if (suggestion !== 'pass') {
        throw new AppError('NETWORK_ERROR', '暂时无法检查昵称，请稍后再试。');
      }
    }
    if (avatar && (await reviewAvatar(avatar)) !== 'pass') {
      throw new AppError('INVALID_INPUT', '这个头像暂不能使用，请重新选择。');
    }
    if (profileDigest(profileFields(payload), payload.expectedVersion) !== digest) {
      throw new AppError('CONFLICT', '审核内容已变化，请重新读取后修改。');
    }
    return (await apply({ nickname, avatar, digest })).profile;
  };
}
module.exports = { createProductionProfile };
