const { isTaskId } = require('../../miniprogram/shared/campus-checkins');
// Pure formatter candidate. It neither queries storage nor authorizes file delivery.
// Callers must obtain ONE complete, owner-filtered snapshot after trusted authentication.
const { AppError } = require('../../cloudfunctions/moodsky/shared/result');
const { validateJournalInput } = require('../../cloudfunctions/moodsky/shared/validation');
const { weatherFields, weatherLabel } = require('../../cloudfunctions/moodsky/shared/weather');
const { businessDate, isBusinessDate } = require('../../cloudfunctions/moodsky/shared/date');
const { JOURNAL_TAGS, LIMITS } = require('../../cloudfunctions/moodsky/shared/constants');
const { profileView } = require('../../cloudfunctions/moodsky/shared/profile');
const idValid = (value) => typeof value === 'string' && /^[A-Za-z0-9_-]{1,128}$/.test(value);
const fail = (code = 'INVALID_INPUT') => {
  throw new AppError(code, '导出来源或参数无效。');
};
function timestamp(value) {
  if (
    typeof value === 'string' &&
    (!/^\d{4}-\d{2}-\d{2}T(?:[01]\d|2[0-3]):[0-5]\d:[0-5]\d(?:\.\d{1,3})?Z$/.test(value) ||
      !isBusinessDate(value.slice(0, 10)))
  ) {
    return fail();
  }
  const date = value instanceof Date ? value : typeof value === 'string' ? new Date(value) : null;
  if (!date || !Number.isFinite(date.getTime())) {
    return fail();
  }
  return date.toISOString();
}
function requireOwner(row, ownerId) {
  if (!row || typeof row !== 'object' || Array.isArray(row) || row.ownerId !== ownerId) {
    return fail('FORBIDDEN');
  }
}
function array(value, maxRecords) {
  if (!Array.isArray(value) || value.length > maxRecords) {
    return fail();
  }
  return value;
}
function text(value) {
  if (typeof value !== 'string') {
    return fail();
  }
  return value;
}
function projectCheckins(snapshot, accountId, maxRecords) {
  if (snapshot.checkins === undefined && snapshot.campusCheckins === undefined) {
    return undefined;
  }
  const visits = new Map();
  // Accept the member's flattened export snapshot without reading or migrating storage.
  for (const source of ['checkins', 'campusCheckins']) {
    if (snapshot[source] === undefined) {
      continue;
    }
    const seen = new Set();
    for (const row of array(snapshot[source], maxRecords)) {
      requireOwner(row, accountId);
      if (!idValid(row.placeId) || !isBusinessDate(row.date)) {
        return fail();
      }
      const completedAt = timestamp(row.completedAt);
      if (row.taskId !== undefined && !isTaskId(row.taskId)) {
        return fail();
      }
      const key = JSON.stringify([row.placeId, row.date, row.taskId || '']);
      if (businessDate(new Date(completedAt)) !== row.date || seen.has(key)) {
        return fail();
      }
      seen.add(key);
      const visit = {
        placeId: row.placeId,
        date: row.date,
        completedAt,
        ...(row.taskId ? { taskId: row.taskId } : {}),
      };
      if (source === 'campusCheckins') {
        if (row.selfReported !== true) {
          return fail();
        }
        visit.placeName = text(row.placeName);
        visit.selfReported = true;
      }
      const prior = visits.get(key);
      if (prior && prior.completedAt !== completedAt) {
        return fail('CONFLICT');
      }
      visits.set(key, { ...prior, ...visit });
      if (visits.size > maxRecords) {
        return fail();
      }
    }
  }
  return [...visits.values()].sort(
    (a, b) =>
      a.date.localeCompare(b.date) ||
      a.placeId.localeCompare(b.placeId) ||
      (a.taskId || '').localeCompare(b.taskId || ''),
  );
}
// Candidate task/place association projection. The upstream candidate service
// already emits exactly these five keys; a snapshot that carries anything else
// (or a shape that cannot be represented) fails the whole export instead of
// being silently dropped, matching the domains/export.js CONFLICT convention.
function projectTaskCheckins(snapshot, accountId, maxRecords) {
  if (snapshot.taskCheckins === undefined) {
    return undefined;
  }
  const rows = array(snapshot.taskCheckins, maxRecords);
  // An empty candidate source keeps the conditional-key style of `checkins`.
  if (!rows.length) {
    return undefined;
  }
  return rows
    .map((row) => {
      requireOwner(row, accountId);
      if (
        !idValid(row.taskId) ||
        !idValid(row.placeId) ||
        // linkedDate is null when the task and the check-in landed on different
        // business dates; any other non-date value is a contradicting snapshot.
        (row.linkedDate !== null && !isBusinessDate(row.linkedDate))
      ) {
        return fail('CONFLICT');
      }
      // requireOwner has already proved the row belongs to this account, so the
      // artifact carries only business fields: the export rule strips internal
      // account ids, and this file is already scoped to one owner.
      return {
        taskId: row.taskId,
        placeId: row.placeId,
        linkedDate: row.linkedDate,
        linkedAt: timestamp(row.linkedAt),
      };
    })
    .sort((a, b) => b.linkedAt.localeCompare(a.linkedAt) || a.taskId.localeCompare(b.taskId));
}
function projectSnapshot(snapshot, { accountId, exportedAt, maxRecords }) {
  if (!idValid(accountId) || !snapshot || snapshot.ownerId !== accountId) {
    return fail('FORBIDDEN');
  }
  if (snapshot.accountStatus !== 'active') {
    return fail('ACCOUNT_DISABLED');
  }
  if (
    !Number.isSafeInteger(snapshot.sourceRevision) ||
    snapshot.sourceRevision < 0 ||
    !Number.isSafeInteger(maxRecords) ||
    maxRecords <= 0
  ) {
    return fail();
  }
  const date = timestamp(exportedAt);
  const journals = [];
  const journalIds = new Map();
  const sourceJournalIds = new Set();
  const journalDates = new Set();
  for (const row of array(snapshot.journals, maxRecords)) {
    requireOwner(row, accountId);
    if (
      !['active', 'deleted'].includes(row.state) ||
      !isBusinessDate(row.date) ||
      !Number.isSafeInteger(row.version) ||
      row.version <= 0 ||
      journalDates.has(row.date) ||
      (row.id !== undefined && (!idValid(row.id) || sourceJournalIds.has(row.id)))
    ) {
      return fail();
    }
    journalDates.add(row.date);
    if (row.id !== undefined) {
      sourceJournalIds.add(row.id);
    }
    if (row.state === 'deleted') {
      continue;
    }
    if (
      row.state !== 'active' ||
      !Number.isSafeInteger(row.version) ||
      row.version <= 0 ||
      !idValid(row.id)
    ) {
      return fail();
    }
    const input = validateJournalInput({
      date: row.date,
      ...weatherFields(row),
      tags: row.tags,
      text: row.text,
      expectedVersion: row.version,
    });
    journalIds.set(row.id, row.date);
    const createdAt = timestamp(row.createdAt);
    const updatedAt = timestamp(row.updatedAt);
    if (Date.parse(updatedAt) < Date.parse(createdAt)) {
      return fail();
    }
    journals.push({
      date: input.date,
      ...weatherFields(input),
      tags: input.tags,
      text: input.text,
      version: row.version,
      createdAt,
      updatedAt,
    });
  }
  journals.sort((a, b) => a.date.localeCompare(b.date));
  const places = new Set();
  const favorites = array(snapshot.favorites, maxRecords)
    .map((row) => {
      requireOwner(row, accountId);
      if (!idValid(row.placeId) || places.has(row.placeId)) {
        return fail();
      }
      places.add(row.placeId);
      return {
        placeId: row.placeId,
        ...(row.placeName === undefined ? {} : { placeName: text(row.placeName) }),
        createdAt: timestamp(row.createdAt),
      };
    })
    .sort((a, b) => a.createdAt.localeCompare(b.createdAt) || a.placeId.localeCompare(b.placeId));
  const taskHistory = array(snapshot.taskHistory, maxRecords)
    .map((row) => {
      requireOwner(row, accountId);
      if (
        !idValid(row.taskId) ||
        !isBusinessDate(row.date) ||
        !['selected', 'completed', 'replaced', 'skipped'].includes(row.state)
      ) {
        return fail();
      }
      return {
        taskId: row.taskId,
        ...(row.taskTitle === undefined ? {} : { taskTitle: text(row.taskTitle) }),
        date: row.date,
        state: row.state,
        createdAt: timestamp(row.createdAt),
      };
    })
    .sort((a, b) => a.createdAt.localeCompare(b.createdAt) || a.taskId.localeCompare(b.taskId));
  let preferences = null;
  if (snapshot.preferences !== null) {
    const row = snapshot.preferences;
    requireOwner(row, accountId);
    if (typeof row.cardTextPreview !== 'boolean' || typeof row.decorationsEnabled !== 'boolean') {
      return fail();
    }
    preferences = {
      cardTextPreview: row.cardTextPreview,
      decorationsEnabled: row.decorationsEnabled,
      updatedAt: timestamp(row.updatedAt),
      ...(row.profile === undefined ? {} : { profile: profileView(row.profile) }),
    };
  }
  const months = new Set();
  const monthDecorations = array(snapshot.monthDecorations, maxRecords)
    .map((row) => {
      requireOwner(row, accountId);
      if (
        typeof row.month !== 'string' ||
        !/^\d{4}-\d{2}$/.test(row.month) ||
        !isBusinessDate(row.month + '-01') ||
        months.has(row.month) ||
        !Number.isSafeInteger(row.version) ||
        row.version <= 0 ||
        !Array.isArray(row.stickers) ||
        row.stickers.length > LIMITS.staticStickers ||
        (row.backgroundId !== null && !idValid(row.backgroundId))
      ) {
        return fail();
      }
      months.add(row.month);
      const seen = new Set();
      const stickers = [];
      for (const sticker of row.stickers) {
        if (
          !sticker ||
          !idValid(sticker.stickerId) ||
          (sticker.targetEntryId !== undefined && !idValid(sticker.targetEntryId))
        ) {
          return fail();
        }
        const key = JSON.stringify([sticker.stickerId, sticker.targetEntryId || null]);
        if (seen.has(key)) {
          return fail();
        }
        seen.add(key);
        if (sticker.targetEntryId !== undefined) {
          const targetDate = journalIds.get(sticker.targetEntryId);
          // A deleted/missing target cannot survive as a dangling export reference.
          if (!targetDate || !targetDate.startsWith(row.month + '-')) {
            continue;
          }
          stickers.push({ stickerId: sticker.stickerId, targetDate });
        } else {
          stickers.push({ stickerId: sticker.stickerId });
        }
      }
      return { month: row.month, version: row.version, stickers, backgroundId: row.backgroundId };
    })
    .sort((a, b) => a.month.localeCompare(b.month));
  const checkins = projectCheckins(snapshot, accountId, maxRecords);
  const taskCheckins = projectTaskCheckins(snapshot, accountId, maxRecords);
  if (snapshot.campusId !== undefined && !idValid(snapshot.campusId)) {
    return fail();
  }
  return {
    exportVersion: '1.0-candidate',
    exportedAt: date,
    ...(snapshot.campusId === undefined ? {} : { campusId: snapshot.campusId }),
    data: {
      journals,
      favorites,
      taskHistory,
      preferences,
      monthDecorations,
      ...(checkins ? { checkins } : {}),
      ...(taskCheckins ? { taskCheckins } : {}),
    },
  };
}
function inline(value) {
  return String(value)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/([\\`*_{}\[\]()#+.!|~-])/g, '\\$1')
    .replace(/[\r\n\u2028\u2029]/g, ' ');
}
function fenced(value) {
  const runs = value.match(/`+/g) || [];
  const fence = '`'.repeat(Math.max(3, ...runs.map((run) => run.length + 1)));
  return fence + 'text\n' + value + '\n' + fence;
}
function markdown(document) {
  const data = document.data;
  const lines = [
    '# MoodSky 数据导出（格式候选）',
    '',
    '- 导出时间：' + document.exportedAt,
    '- 格式版本：' + document.exportVersion,
  ];
  if (document.campusId !== undefined) {
    lines.push('- 所属校区：' + inline(document.campusId));
  }
  lines.push('', '## 天气记录（' + data.journals.length + ' 条）', '');
  for (const entry of data.journals) {
    const label = inline(weatherLabel(entry.weather, entry.weatherName));
    const tags =
      entry.tags.map((tag) => JOURNAL_TAGS.find(({ id }) => id === tag).label).join('、') ||
      '（无）';
    lines.push(
      '### ' + entry.date + ' ' + label,
      '',
      '- 标签：' + tags,
      '- 版本：' + entry.version,
      '- 创建时间：' + entry.createdAt,
      '- 更新时间：' + entry.updatedAt,
      '',
      '正文：',
      '',
      fenced(entry.text),
      '',
    );
  }
  lines.push('## 收藏地点（' + data.favorites.length + ' 个）', '');
  for (const place of data.favorites) {
    lines.push(
      '- ' +
        inline(place.placeName || place.placeId) +
        '（' +
        inline(place.placeId) +
        '） · ' +
        place.createdAt,
    );
  }
  lines.push('', '## 任务历史（' + data.taskHistory.length + ' 条）', '');
  const states = { selected: '已选择', completed: '已完成', replaced: '已替换', skipped: '已跳过' };
  for (const task of data.taskHistory) {
    lines.push(
      '- ' +
        task.date +
        '：' +
        inline(task.taskTitle || task.taskId) +
        '（' +
        states[task.state] +
        '） · ' +
        task.createdAt,
    );
  }
  if (data.checkins) {
    lines.push('', '## 地点打卡（' + data.checkins.length + ' 条）', '');
    for (const row of data.checkins) {
      lines.push(
        '- ' +
          row.date +
          '：' +
          inline(row.placeName || row.placeId) +
          ' · ' +
          row.completedAt +
          (row.taskId ? ' · 小任务：' + inline(row.taskId) : '') +
          (row.selfReported ? ' · 用户自报完成' : ''),
      );
    }
  }
  if (data.taskCheckins) {
    lines.push('', '## 任务打卡关联（' + data.taskCheckins.length + ' 条）', '');
    for (const row of data.taskCheckins) {
      // linkedAt is the committed instant; linkedDate stays null when the task
      // and the check-in were completed on different business dates.
      lines.push(
        '- ' +
          businessDate(new Date(row.linkedAt)) +
          ' 已完成任务 ' +
          inline(row.taskId) +
          ' → 地点 ' +
          inline(row.placeId) +
          '（关联日期 ' +
          (row.linkedDate === null ? '跨日' : row.linkedDate) +
          '）',
      );
    }
  }
  lines.push('', '## 偏好设置', '');
  if (data.preferences) {
    lines.push(
      '- 卡片正文预览：' + (data.preferences.cardTextPreview ? '开启' : '关闭'),
      '- 装饰启用：' + (data.preferences.decorationsEnabled ? '开启' : '关闭'),
      '- 更新时间：' + data.preferences.updatedAt,
    );
    if (data.preferences.profile) {
      lines.push(
        '',
        '### 个人资料',
        '',
        '- 昵称：' + inline(data.preferences.profile.nickname || '（未设置）'),
      );
      if (data.preferences.profile.avatarData) {
        lines.push('', '![本人头像](' + data.preferences.profile.avatarData + ')');
      }
    }
  } else {
    lines.push('尚无已保存的偏好设置。');
  }
  lines.push('', '## 月份装饰（' + data.monthDecorations.length + ' 个月）', '');
  for (const month of data.monthDecorations) {
    lines.push(
      '### ' + month.month,
      '',
      '- 版本：' + month.version,
      '- 背景：' + inline(month.backgroundId || '（无）'),
    );
    for (const sticker of month.stickers) {
      lines.push(
        '- 贴纸：' +
          inline(sticker.stickerId) +
          (sticker.targetDate ? ' · ' + sticker.targetDate : ' · 月份装饰'),
      );
    }
    lines.push('');
  }
  lines.push(
    '',
    '此文件包含私人数据，请自行妥善保管。此格式化器不提供云端领取、撤销或到期控制。',
    '',
  );
  return lines.join('\n');
}
function formatExport(snapshot, { format, accountId, exportedAt, maxRecords, maxBytes }) {
  if (!['json', 'markdown'].includes(format) || !Number.isSafeInteger(maxBytes) || maxBytes <= 0) {
    return fail();
  }
  const document = projectSnapshot(snapshot, { accountId, exportedAt, maxRecords });
  const content = format === 'json' ? JSON.stringify(document, null, 2) + '\n' : markdown(document);
  const byteLength = Buffer.byteLength(content, 'utf8');
  if (byteLength > maxBytes) {
    return fail();
  }
  return {
    content,
    byteLength,
    mimeType:
      format === 'json' ? 'application/json; charset=utf-8' : 'text/markdown; charset=utf-8',
    extension: format === 'json' ? 'json' : 'md',
  };
}
module.exports = { formatExport };
