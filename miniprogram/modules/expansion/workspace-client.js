const { expansionCloudReady } = require('../system/capabilities');
const { createExpansionApi } = require('../../services/expansion-api');
const { businessDate } = require('../../shared/date');
const { getPreview } = require('./preview');

let pilot;
function getWorkspace(config, platform) {
  if (!expansionCloudReady(config)) {
    return getPreview(config);
  }
  if (pilot) {
    return pilot;
  }
  const api = createExpansionApi(platform, config);
  let draft;
  pilot = {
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
  return pilot;
}
module.exports = { getWorkspace };
