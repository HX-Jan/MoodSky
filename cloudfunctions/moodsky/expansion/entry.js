const { createHash, randomBytes } = require('node:crypto');
const { createExpansionCandidate, CredentialFailure, needsPreparation } = require('./candidate');
const { createRepositories } = require('../repositories');
const { TEMPLATES } = require('../shared/expansion-campus');
const { API_VERSION } = require('../shared/constants');
const { AppError, failure, success } = require('../shared/result');
const { REQUEST_ID_PATTERN } = require('../shared/validation');
const {
  AUTH_ACTIONS,
  PASSWORD_CONFIRMATION_ACTIONS,
  READ_ACTIONS,
  WORKSPACE_REFRESH,
  workspaceReadPlan,
  invalidUnless,
  requireCondition,
  validateExpansionRequest,
} = require('../shared/expansion-contract');

const COLLECTION = 'expansion_pilot_state';
const DOCUMENT = 'workspace_v1';
const MAX_BYTES = 768 * 1024;
const AUTH_HEADROOM = 32768;
const SESSION_WRITE_RESERVE = 256;
const PLACE_IDS = [...new Set(TEMPLATES.flatMap(({ nodes }) => nodes.map(({ id }) => id)))];

function createExpansionEntry({
  db,
  clock = Date.now,
  allowExternalCards = false,
  writesPaused = false,
  callerDigest,
  reviewNickname,
  reviewCampusPublication,
}) {
  const catalogue = createRepositories({ database: () => db }).places;
  function document(source) {
    return source.collection(COLLECTION).doc(DOCUMENT);
  }

  async function load(source) {
    const { data } = await document(source).get();
    if (!data) {
      return { state: {}, bytes: 0 };
    }
    if (data.schema !== 1 || typeof data.body !== 'string') {
      throw new Error('Invalid expansion state.');
    }
    return { state: JSON.parse(data.body), bytes: Buffer.byteLength(data.body) };
  }

  function service(state, enabledPlaces, bytes = 0) {
    return createExpansionCandidate({
      state,
      clock,
      callerDigest,
      reviewNickname,
      reviewCampusPublication,
      replaceLoginSession: (missingSessions) =>
        bytes > MAX_BYTES - (missingSessions + 1) * SESSION_WRITE_RESERVE,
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
      // The pilot sharing flag only enables structured cards within the current friend circle.
      allowPublicCardDrafts: false,
      allowExternalCard: (card) =>
        allowExternalCards && card.audience !== 'PUBLIC' && !card.fields.note,
      canCheckIn: (id) => !writesPaused && enabledPlaces.has(id),
    });
  }

  async function save(source, candidate, bytes, action) {
    const body = JSON.stringify(candidate.snapshot());
    const size = Buffer.byteLength(body);
    const credentialWrite =
      AUTH_ACTIONS.includes(action) || PASSWORD_CONFIRMATION_ACTIONS.includes(action);
    // Keep space for accounts that cannot replace one of their own sessions.
    const limit = credentialWrite
      ? MAX_BYTES - candidate.accountsWithoutSession() * SESSION_WRITE_RESERVE
      : MAX_BYTES - AUTH_HEADROOM;
    // Existing over-limit data can still shrink, but cleanup receipts cannot grow into the reserve.
    requireCondition(size <= limit || size <= bytes, 'FORBIDDEN', '试用空间已满，请先清理旧记录。');
    await document(source).set({ data: { schema: 1, body } });
  }

  async function reserveRegistration(payload) {
    // Reserve in its own committed transaction before expensive hashing or external review.
    return db.runTransaction(async (tx) => {
      const { state, bytes } = await load(tx);
      const candidate = service(state, new Set());
      candidate.reserveRegistration(payload);
      await save(tx, candidate, bytes, 'auth.register');
      return state;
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
      validateExpansionRequest(request);
      let placeIds = [];
      if (
        action === 'campus.browse' ||
        action === 'activity.list' ||
        (action === WORKSPACE_REFRESH &&
          workspaceReadPlan(payload).some(([, read]) => read === 'activity.list'))
      ) {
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
        const { state } = await load(db);
        const candidate = service(state, await enabledPlaces(db, places));
        return success(requestId, await candidate.dispatch(expansionToken, request));
      }
      let prepared;
      if (needsPreparation(action, payload)) {
        const state =
          action === 'auth.register' && callerDigest
            ? await reserveRegistration(payload)
            : (await load(db)).state;
        const candidate = service(state, new Set());
        prepared = await candidate.prepare(expansionToken, request);
      }
      const result = await db.runTransaction(async (tx) => {
        // Recheck the catalogue rows and the credential snapshot before committing.
        const { state, bytes } = await load(tx);
        const candidate = service(state, await enabledPlaces(tx, places), bytes);
        let response;
        try {
          response = success(
            requestId,
            await candidate.dispatch(expansionToken, request, prepared),
          );
        } catch (error) {
          if (!(error instanceof CredentialFailure)) {
            throw error;
          }
          response = failure(requestId, error.code, error.message);
        }
        await save(tx, candidate, bytes, action);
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
