const { createHash, randomBytes } = require('node:crypto');
const { createExpansionCandidate } = require('./candidate');
const { PLACES } = require('../shared/campus-checkins');
const { API_VERSION } = require('../shared/constants');
const { AppError, failure, success } = require('../shared/result');
const { REQUEST_ID_PATTERN } = require('../shared/validation');
const {
  AUTH_ACTIONS,
  READ_ACTIONS,
  invalidUnless,
  requireCondition,
} = require('../shared/expansion-contract');

const COLLECTION = 'expansion_pilot_state';
const DOCUMENT = 'workspace_v1';
const MAX_BYTES = 768 * 1024;
const TEMPLATES = [
  ['walk', '课间散步', 15, [2]],
  ['read', '安静阅读', 15, [1]],
  ['rest', '户外短休', 10, [3]],
  ['route', '校园漫步路线', 25, [3, 2]],
].map(([id, title, duration, indexes]) => ({
  id,
  title,
  duration,
  nodes: indexes.map((index) => {
    const { placeId, name, directions } = PLACES[index];
    return { id: placeId, name, directions };
  }),
}));

function createExpansionEntry({
  db,
  clock = Date.now,
  allowExternalCards = false,
  writesPaused = false,
}) {
  function document(source) {
    return source.collection(COLLECTION).doc(DOCUMENT);
  }

  async function load(source) {
    const { data } = await document(source).get();
    if (!data) {
      return {};
    }
    if (data.schema !== 1 || typeof data.body !== 'string') {
      throw new Error('Invalid expansion state.');
    }
    return JSON.parse(data.body);
  }

  function service(state, enabledPlaces) {
    return createExpansionCandidate({
      state,
      clock,
      templates: TEMPLATES,
      maxAccounts: 12,
      generateId: () => 'mood-' + randomBytes(16).toString('hex'),
      receiptMaxAge: 24 * 60 * 60 * 1000,
      receiptInput: (input) => createHash('sha256').update(input).digest('hex'),
      // The editor refreshes canonical data after the write; receipts only need acknowledgements.
      writeProjection: (_action, data) => ({
        saved: true,
        ...(typeof data.id === 'string' ? { id: data.id } : {}),
        ...(Number.isInteger(data.version) ? { version: data.version } : {}),
      }),
      // Only structured fields have a reviewed publication path at this stage.
      allowExternalCard: (card) => allowExternalCards && !card.fields.note,
      canCheckIn: (id) => !writesPaused && enabledPlaces.has(id),
    });
  }

  return async (event) => {
    const { requestId, apiVersion, expansionAction: action, payload, expansionToken } = event;
    try {
      invalidUnless(
        apiVersion === API_VERSION &&
          typeof requestId === 'string' &&
          REQUEST_ID_PATTERN.test(requestId) &&
          typeof action === 'string' &&
          action.length <= 40 &&
          JSON.stringify(payload || {}).length <= 12000,
        '请求格式无效。',
      );
      const request = { action, requestId, payload };
      if (action === 'campus.browse') {
        return success(requestId, await service({}, new Set()).dispatch(undefined, request));
      }
      if (READ_ACTIONS.includes(action)) {
        return success(
          requestId,
          await service(await load(db), new Set()).dispatch(expansionToken, request),
        );
      }
      // A lookup outside the transaction resolves legacy physical document ids.
      // The read inside the transaction checks the actual node status at commit.
      let matched = [];
      const nodeId = payload?.nodeId;
      if (
        action === 'activity.checkIn' &&
        TEMPLATES.some((template) => template.nodes.some((node) => node.id === nodeId))
      ) {
        matched = (await db.collection('places').where({ placeId: nodeId }).limit(2).get()).data;
      }
      const result = await db.runTransaction(async (tx) => {
        const enabled = new Set();
        if (action === 'activity.checkIn' && matched.length === 0) {
          enabled.add(nodeId);
        }
        if (
          action === 'activity.checkIn' &&
          matched.length === 1 &&
          typeof matched[0]._id === 'string'
        ) {
          const { data } = await tx.collection('places').doc(matched[0]._id).get();
          if (data?.placeId === nodeId && data.enabled === true) {
            enabled.add(nodeId);
          }
        }
        const candidate = service(await load(tx), enabled);
        let response;
        try {
          response = success(requestId, await candidate.dispatch(expansionToken, request));
        } catch (error) {
          if (!(error instanceof AppError)) {
            throw error;
          }
          // Failed logins must still consume the shared rate limit.
          if (!AUTH_ACTIONS.includes(action) && action !== 'account.close') {
            throw error;
          }
          response = failure(requestId, error.code, error.message);
        }
        const body = JSON.stringify(candidate.snapshot());
        requireCondition(
          Buffer.byteLength(body) <= MAX_BYTES,
          'FORBIDDEN',
          '试用空间已满，请先清理旧记录。',
        );
        await document(tx).set({ data: { schema: 1, body } });
        return response;
      });
      return result;
    } catch (error) {
      return error instanceof AppError
        ? failure(requestId, error.code, error.message)
        : failure(requestId, 'INTERNAL_ERROR', '云端操作尚未确认，请重试原操作。');
    }
  };
}
module.exports = { createExpansionEntry };
