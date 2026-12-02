const { expansionPreviewReady } = require('../system/capabilities');
const { TEMPLATES } = require('../../shared/expansion-campus');

const PROFILES = Object.freeze([
  Object.freeze({ id: 'demo-a', name: '演示账号 A' }),
  Object.freeze({ id: 'demo-b', name: '演示账号 B' }),
  Object.freeze({ id: 'demo-c', name: '演示账号 C' }),
]);

function createPreview() {
  const { createExpansionWorkspace } = require('../../shared/expansion-workspace');
  let codeSequence = 0;
  const nextCode = () => (++codeSequence).toString(16).padStart(16, '0');
  const workspace = createExpansionWorkspace({
    templates: TEMPLATES,
    generateFriendCode: nextCode,
    allowExternalCard: () => true,
    canCheckIn: () => true,
  });
  for (const { id, name } of PROFILES) {
    workspace.addProfile(id, name, nextCode());
  }
  let requestSequence = 0;
  let actor = PROFILES[0].id;
  let recordDraft;
  return {
    profiles: PROFILES,
    today: workspace.today,
    currentActor: () => actor,
    selectActor(id) {
      if (PROFILES.some((profile) => profile.id === id)) {
        actor = id;
        recordDraft = undefined;
      }
      return actor;
    },
    stageRecordDraft(date, entry) {
      recordDraft = { actor, date, entry };
    },
    takeRecordDraft(date) {
      const draft = recordDraft;
      recordDraft = undefined;
      return draft?.actor === actor && draft.date === date ? draft.entry : undefined;
    },
    call(actor, action, payload) {
      return workspace.dispatch(actor, {
        action,
        payload,
        requestId: 'preview-' + ++requestSequence,
      });
    },
  };
}

let preview;
function getPreview(config) {
  if (!expansionPreviewReady(config)) {
    return null;
  }
  preview = preview || createPreview();
  return preview;
}

module.exports = { getPreview };
