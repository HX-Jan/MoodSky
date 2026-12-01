const { expansionPreviewReady } = require('../system/capabilities');

const PROFILES = Object.freeze([
  Object.freeze({ id: 'demo-a', name: '演示账号 A' }),
  Object.freeze({ id: 'demo-b', name: '演示账号 B' }),
  Object.freeze({ id: 'demo-c', name: '演示账号 C' }),
]);
const TEMPLATES = [
  {
    id: 'walk',
    title: '课间散步',
    duration: 15,
    nodes: [{ id: 'walk-start', name: '演示步道入口' }],
  },
  {
    id: 'read',
    title: '安静阅读',
    duration: 15,
    nodes: [{ id: 'read-start', name: '演示阅读区' }],
  },
  {
    id: 'rain',
    title: '雨天休息',
    duration: 10,
    nodes: [{ id: 'rain-start', name: '演示室内休息区' }],
  },
  {
    id: 'route',
    title: '校园漫步路线',
    duration: 25,
    nodes: [
      { id: 'route-start', name: '演示路线起点' },
      { id: 'route-end', name: '演示路线终点' },
    ],
  },
];

function createPreview() {
  const { createExpansionWorkspace } = require('../../shared/expansion-workspace');
  const workspace = createExpansionWorkspace({
    templates: TEMPLATES,
    allowExternalCard: () => true,
    canCheckIn: () => true,
  });
  for (const { id, name } of PROFILES) {
    workspace.addProfile(id, name);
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
