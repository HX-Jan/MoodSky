const { createHash } = require('node:crypto');
const { AppError } = require('../shared/result');
const { PLACES, isTaskId } = require('../shared/campus-checkins');
const { historyId, TASK_LAYOUT } = require('../stores/transactional-tasks');
const { businessDate, isBusinessDate } = require('../shared/date');
const { account, ownerPage } = require('../domains/storage-support');
const { createAccountTransactions } = require('../stores/account-transaction');
const { createRepositories } = require('../repositories');
const key = (prefix, values) =>
  prefix + createHash('sha256').update(JSON.stringify(values)).digest('hex');
const checkinId = (ownerId, placeId, date, taskId) =>
  key('checkin_', [ownerId, placeId, date, ...(taskId ? [taskId] : [])]);
const sameInstant = (a, b) => Date.parse(a.completedAt) === Date.parse(b.completedAt);
// Stored history may reference a place that has since been removed from the
// recommendation catalogue. New writes are still checked against PLACES below;
// history only needs a well-formed id so old visits stay readable.
const PLACE_ID_PATTERN = /^[A-Za-z0-9_-]{1,64}$/;
const fail = () => {
  throw new AppError('CONFLICT', '打卡记录暂时无法确认，请重试原操作。');
};
function createProductionCheckins({ db, now = () => new Date(), writesPaused = false }) {
  const catalogue = createRepositories({ database: () => db }).places;
  async function placeAvailable(tx, placeId) {
    // Existing catalogue document ids can differ from their public placeId.
    const found = await catalogue.findByPlaceId(placeId);
    if (!found) {
      return true;
    }
    if (typeof found._id !== 'string' || !found._id) {
      throw new AppError('CONFLICT', '地点状态暂时无法确认，请重新读取。');
    }
    // Read the current row in the same transaction as the check-in write so a
    // concurrent operator update cannot be accepted from a stale query result.
    const row = (await tx.collection('places').doc(found._id).get()).data;
    if (
      !row ||
      row._id !== found._id ||
      row.placeId !== placeId ||
      typeof row.enabled !== 'boolean'
    ) {
      throw new AppError('CONFLICT', '地点状态暂时无法确认，请重新读取。');
    }
    return row.enabled;
  }
  // A separate record collection shares the existing activity export revision/fence.
  const accounts = createAccountTransactions(db, {
    taskLayoutRequired: true,
    sourceDomain: 'tasks',
  });
  async function requireTask(tx, ownerId, taskId, date, writing = false) {
    const id = historyId(ownerId, taskId, date);
    const selected = (await tx.collection('task_history').doc(id).get()).data;
    if (
      !selected ||
      selected.ownerId !== ownerId ||
      selected._id !== id ||
      selected.layout !== TASK_LAYOUT ||
      selected.taskId !== taskId ||
      selected.date !== date ||
      (writing && selected.state !== 'selected')
    ) {
      throw new AppError('INVALID_INPUT', '请返回小任务重新选择当前任务。');
    }
  }
  function project(row, ownerId) {
    if (
      !row ||
      row.ownerId !== ownerId ||
      typeof row.placeId !== 'string' ||
      !PLACE_ID_PATTERN.test(row.placeId) ||
      !isBusinessDate(row.date) ||
      (row.taskId !== undefined && !isTaskId(row.taskId)) ||
      row._id !== checkinId(ownerId, row.placeId, row.date, row.taskId) ||
      typeof row.completedAt !== 'string' ||
      !/^\d{4}-\d{2}-\d{2}T(?:[01]\d|2[0-3]):[0-5]\d:[0-5]\d(?:\.\d{1,3})?Z$/.test(
        row.completedAt,
      ) ||
      !isBusinessDate(row.completedAt.slice(0, 10)) ||
      !Number.isFinite(Date.parse(row.completedAt)) ||
      businessDate(new Date(row.completedAt)) !== row.date
    ) {
      fail();
    }
    return {
      placeId: row.placeId,
      date: row.date,
      completedAt: row.completedAt,
      ...(row.taskId ? { taskId: row.taskId } : {}),
    };
  }
  async function readLegacy(tx, ownerId) {
    const id = createHash('sha256').update(ownerId).digest('hex');
    const legacy = (await tx.collection('campus_checkin_states').doc(id).get()).data;
    if (
      legacy &&
      (legacy.owner !== ownerId ||
        legacy.ownerId !== ownerId ||
        !Array.isArray(legacy.visits) ||
        !Array.isArray(legacy.requests))
    ) {
      fail();
    }
    return legacy;
  }
  function legacyRow(row, ownerId) {
    if (!row) {
      fail();
    }
    return project(
      { ...row, ownerId, _id: checkinId(ownerId, row.placeId, row.date, row.taskId) },
      ownerId,
    );
  }
  async function readHistorySource(tx, ownerId) {
    const owner = account(
      (await tx.collection('accounts').doc(ownerId).get()).data,
      ownerId,
      'active',
    );
    if (owner.journalLayout !== 'deterministic-days-v1' || owner.taskLayout !== TASK_LAYOUT) {
      throw new AppError('NOT_IMPLEMENTED', '账号尚未满足打卡历史读取条件。');
    }
    if (
      ![owner.operationFence, owner.exportEpoch].every(
        (value) => Number.isSafeInteger(value) && value >= 0 && value < Number.MAX_SAFE_INTEGER,
      )
    ) {
      fail();
    }
    const legacy = await readLegacy(tx, ownerId);
    return { exportEpoch: owner.exportEpoch, visits: legacy?.visits || [] };
  }
  async function readHistory(ownerId, { page = 1, pageSize = 10 }) {
    // The SDK only permits point reads in transactions. Walk owner-scoped pages
    // between a read-only snapshot and the final owner fence. Every new check-in
    // advances exportEpoch in the same commit as the row.
    const before = await db.runTransaction((tx) => readHistorySource(tx, ownerId));
    const rows = new Map();
    const rowKey = (view) => JSON.stringify([view.placeId, view.date, view.taskId || '']);
    for (const row of before.visits) {
      const view = legacyRow(row, ownerId);
      const id = rowKey(view);
      if (rows.has(id)) {
        fail();
      }
      rows.set(id, view);
    }
    let cursor = '';
    for (;;) {
      const batch = await ownerPage(db, 'place_checkins', ownerId, cursor, 100);
      for (const row of batch) {
        const view = project(row, ownerId);
        const id = rowKey(view);
        const prior = rows.get(id);
        if (prior && !sameInstant(prior, view)) {
          fail();
        }
        rows.set(id, view);
      }
      if (batch.length < 100) {
        break;
      }
      cursor = batch.at(-1)._id;
    }
    const items = [...rows.values()].sort(
      (a, b) =>
        Date.parse(b.completedAt) - Date.parse(a.completedAt) ||
        a.placeId.localeCompare(b.placeId) ||
        (a.taskId || '').localeCompare(b.taskId || ''),
    );
    return accounts.withOwner(ownerId, async () => {
      const after = await readHistorySource(accounts.transaction(ownerId), ownerId);
      if (
        before.exportEpoch !== after.exportEpoch ||
        JSON.stringify(before.visits) !== JSON.stringify(after.visits)
      ) {
        fail();
      }
      return {
        items: items.slice((page - 1) * pageSize, page * pageSize),
        page,
        pageSize,
        total: items.length,
        hasMore: page * pageSize < items.length,
      };
    });
  }
  return async (request) => {
    const ownerId = request.actor.accountId;
    const { payload, requestId, action } = request;
    const writing = ['campus.checkIn', 'campus.checkin'].includes(action);
    const taskId = payload.taskId;
    const history =
      action === 'campus.checkinHistory' ||
      (!writing && ['page', 'pageSize'].some((k) => Object.hasOwn(payload, k)));
    if (
      Object.keys(payload).some((k) =>
        writing
          ? !['placeId', 'taskId'].includes(k)
          : history
            ? !['page', 'pageSize'].includes(k)
            : k !== 'taskId',
      ) ||
      (Object.hasOwn(payload, 'taskId') &&
        (!isTaskId(taskId) || !['campus.checkIn', 'campus.checkins'].includes(action))) ||
      (history &&
        (!Number.isSafeInteger(payload.page ?? 1) ||
          (payload.page ?? 1) < 1 ||
          !Number.isInteger(payload.pageSize ?? 10) ||
          (payload.pageSize ?? 10) < 1 ||
          (payload.pageSize ?? 10) > 50)) ||
      (writing && !PLACES.some((p) => p.placeId === payload.placeId))
    ) {
      throw new AppError('INVALID_INPUT', '请选择推荐列表中的地点。');
    }
    if (history) {
      return readHistory(ownerId, { page: payload.page ?? 1, pageSize: payload.pageSize ?? 10 });
    }
    const result = await accounts.withOwner(ownerId, async () => {
      const tx = accounts.transaction(ownerId);
      const stamp = now();
      const date = businessDate(stamp);
      const legacy = await readLegacy(tx, ownerId);
      async function pair(placeId, day, expected, context = taskId) {
        const row = (
          await tx
            .collection('place_checkins')
            .doc(checkinId(ownerId, placeId, day, context))
            .get()
        ).data;
        const matches =
          legacy?.visits.filter(
            (v) => v?.placeId === placeId && v.date === day && (v.taskId || '') === (context || ''),
          ) || [];
        if (matches.length > 1) {
          fail();
        }
        const prior = matches[0];
        if (row) {
          project(row, ownerId);
        }
        if (prior) {
          legacyRow(prior, ownerId);
        }
        if (row && prior && !sameInstant(row, prior)) {
          fail();
        }
        if (expected && (!(row || prior) || !sameInstant(row || prior, expected))) {
          fail();
        }
        return { row, prior };
      }
      if (!writing) {
        if (taskId) {
          await requireTask(tx, ownerId, taskId, date);
        }
        const items = [];
        const unavailablePlaceIds = [];
        for (const place of PLACES) {
          const { row, prior } = await pair(place.placeId, date);
          if (row || prior) {
            items.push(row ? project(row, ownerId) : legacyRow(prior, ownerId));
          }
          if (!(await placeAvailable(tx, place.placeId))) {
            unavailablePlaceIds.push(place.placeId);
          }
        }
        return {
          date,
          items,
          ...(writesPaused ? { writesPaused: true } : {}),
          ...(unavailablePlaceIds.length ? { unavailablePlaceIds } : {}),
          ...(taskId ? { taskId } : {}),
        };
      }
      const oldReceipt = legacy?.requests.find((r) => r.id === requestId);
      if (oldReceipt) {
        if (
          taskId !== undefined ||
          oldReceipt.placeId !== payload.placeId ||
          oldReceipt.result?.visit?.placeId !== payload.placeId
        ) {
          fail();
        }
        if (typeof oldReceipt.result.duplicated !== 'boolean') {
          fail();
        }
        const view = legacyRow(oldReceipt.result.visit, ownerId);
        await pair(payload.placeId, view.date, view);
        return {
          view,
          replayed: true,
          legacyResult: oldReceipt.result,
        };
      }
      const receiptKey = key('checkin_receipt_', [ownerId, requestId]);
      const receiptRef = tx.collection('request_receipts').doc(receiptKey);
      const receipt = (await receiptRef.get()).data;
      if (receipt) {
        if (
          receipt._id !== receiptKey ||
          receipt.ownerId !== ownerId ||
          !['campus.checkIn', 'campus.checkin'].includes(receipt.action) ||
          receipt.requestId !== requestId ||
          receipt.placeId !== payload.placeId ||
          (receipt.taskId || '') !== (taskId || '')
        ) {
          fail();
        }
        const result = project(receipt.result, ownerId);
        if (result.placeId !== payload.placeId || (result.taskId || '') !== (taskId || '')) {
          fail();
        }
        await pair(payload.placeId, result.date, result);
        const duplicated = receipt.duplicated === true;
        const visit = receipt.legacyVisit || result;
        if (
          !sameInstant(legacyRow(visit, ownerId), result) ||
          visit.placeId !== result.placeId ||
          visit.date !== result.date ||
          (visit.taskId || '') !== (result.taskId || '')
        ) {
          fail();
        }
        return { view: result, replayed: true, legacyResult: { visit, duplicated } };
      }
      // Already committed requests can still return their original receipt while paused.
      if (writesPaused) {
        throw new AppError('NOT_IMPLEMENTED', '校园打卡暂时暂停，可查看已有记录。');
      }
      if (!(await placeAvailable(tx, payload.placeId))) {
        throw new AppError('INVALID_INPUT', '此地点已下架，请选择其他地点。');
      }
      if (taskId) {
        await requireTask(tx, ownerId, taskId, date, true);
      }
      const id = checkinId(ownerId, payload.placeId, date, taskId);
      const ref = tx.collection('place_checkins').doc(id);
      const existing = await pair(payload.placeId, date);
      const duplicated = Boolean(existing.row || existing.prior);
      let row = existing.row;
      if (row) {
        project(row, ownerId);
      } else if (existing.prior) {
        row = { ...legacyRow(existing.prior, ownerId), ownerId, _id: id };
      } else {
        row = {
          _id: id,
          ownerId,
          placeId: payload.placeId,
          date,
          completedAt: stamp.toISOString(),
          ...(taskId ? { taskId } : {}),
        };
        const data = { ...row };
        delete data._id;
        await ref.set({ data });
        accounts.changed(ownerId);
      }
      const visit = existing.prior ? { ...existing.prior } : project(row, ownerId);
      await receiptRef.set({
        data: {
          ownerId,
          action,
          requestId,
          placeId: payload.placeId,
          ...(taskId ? { taskId } : {}),
          result: row,
          duplicated,
          legacyVisit: visit,
        },
      });
      return { view: project(row, ownerId), replayed: false, legacyResult: { visit, duplicated } };
    });
    if (!writing) {
      return result;
    }
    return action === 'campus.checkin'
      ? result.legacyResult
      : { ...result.view, replayed: result.replayed };
  };
}
module.exports = { createProductionCheckins, checkinId };
