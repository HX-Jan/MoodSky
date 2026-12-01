const { createHash, randomBytes } = require('node:crypto');
const { createExpansionCandidate } = require('./candidate');
const { createRepositories } = require('../repositories');
const { PLACES } = require('../shared/campus-checkins');
const { API_VERSION } = require('../shared/constants');
const { AppError, failure, success } = require('../shared/result');
const { REQUEST_ID_PATTERN } = require('../shared/validation');
const {
  AUTH_ACTIONS,
  PASSWORD_CONFIRMATION_ACTIONS,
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
const PLACE_IDS = [...new Set(TEMPLATES.flatMap(({ nodes }) => nodes.map(({ id }) => id)))];

function createExpansionEntry({
  db,
  clock = Date.now,
  allowExternalCards = false,
  writesPaused = false,
}) {
  const catalogue = createRepositories({ database: () => db }).places;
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

  async function findPlace(id) {
    try {
      const found = await catalogue.findByPlaceId(id);
      if (found === null || (typeof found._id === 'string' && found._id)) {
        return found;
      }
    } catch {
      // Fail closed for new writes while keeping saved progress and receipts readable.
    }
    return undefined;
  }

  async function enabledPlaces(source, places) {
    const available = await Promise.all(
      places.map(async ([id, found]) => {
        if (found === null) {
          return id; // Built-in location without an operator override.
        }
        if (!found) {
          return null;
        }
        try {
          const row =
            source === db ? found : (await source.collection('places').doc(found._id).get()).data;
          return row?._id === found._id && row.placeId === id && row.enabled === true ? id : null;
        } catch {
          return null;
        }
      }),
    );
    return new Set(available.filter(Boolean));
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
      let placeIds = [];
      if (action === 'campus.browse' || action === 'activity.list') {
        placeIds = PLACE_IDS;
      } else if (action === 'activity.start') {
        placeIds =
          TEMPLATES.find(({ id }) => id === payload?.templateId)?.nodes.map(({ id }) => id) || [];
      } else if (action === 'activity.checkIn' && PLACE_IDS.includes(payload?.nodeId)) {
        placeIds = [payload.nodeId];
      }
      // Legacy catalogue document IDs can differ from their public place IDs.
      const places = writesPaused
        ? []
        : await Promise.all(placeIds.map(async (id) => [id, await findPlace(id)]));
      if (action === 'campus.browse') {
        const candidate = service({}, await enabledPlaces(db, places));
        return success(requestId, await candidate.dispatch(undefined, request));
      }
      if (READ_ACTIONS.includes(action)) {
        const candidate = service(await load(db), await enabledPlaces(db, places));
        return success(requestId, await candidate.dispatch(expansionToken, request));
      }
      const result = await db.runTransaction(async (tx) => {
        // Recheck the resolved catalogue rows inside the transaction before committing.
        const candidate = service(await load(tx), await enabledPlaces(tx, places));
        let response;
        try {
          response = success(requestId, await candidate.dispatch(expansionToken, request));
        } catch (error) {
          if (!(error instanceof AppError)) {
            throw error;
          }
          // Failed credential checks must still consume the rate limit.
          if (!AUTH_ACTIONS.includes(action) && !PASSWORD_CONFIRMATION_ACTIONS.includes(action)) {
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
