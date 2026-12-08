const { expansionCloudReady } = require('../system/capabilities');
const { createExpansionApi, expansionStoragePrefix } = require('../../services/expansion-api');
const { businessDate } = require('../../shared/date');
const { getPreview } = require('./preview');

const pilots = new WeakMap();
function getWorkspace(config, platform) {
  if (!expansionCloudReady(config)) {
    return getPreview(config, platform);
  }
  const prefix = expansionStoragePrefix(config);
  const states = pilots.get(platform) || new Map();
  pilots.set(platform, states);
  if (states.has(prefix)) {
    return states.get(prefix);
  }
  const api = createExpansionApi(platform, config);
  let draft;
  const pilot = {
    cloud: true,
    profiles: [],
    today: businessDate,
    currentActor: () => api.capture()?.id || '',
    call: (_actor, action, payload) => api.call(action, payload),
    credentials: (action, payload) => api.call(action, payload, { credentials: true }),
    accept: (result) => api.accept(result),
    hasPending: api.hasPending,
    retry: api.retry,
    clear() {
      draft = undefined;
      api.clearSession();
    },
    stageRecordDraft(date, entry) {
      draft = { binding: api.capture(), date, entry };
    },
    takeRecordDraft(date) {
      const staged = draft;
      draft = undefined;
      return staged?.binding === api.capture() && staged?.date === date ? staged.entry : undefined;
    },
  };
  states.set(prefix, pilot);
  return pilot;
}
module.exports = { getWorkspace };
