const { expansionPreviewReady } = require('../system/capabilities');
const { TEMPLATES } = require('../../shared/expansion-campus');
const {
  TAG_KINDS,
  CUSTOM_TAGS_PER_KIND,
  checkedTagChange,
} = require('../../shared/expansion-contract');

const PROFILES = Object.freeze([
  Object.freeze({ id: 'demo-a', name: '演示账号 A' }),
  Object.freeze({ id: 'demo-b', name: '演示账号 B' }),
  Object.freeze({ id: 'demo-c', name: '演示账号 C' }),
]);

const tagStorageKey = (id) => 'moodsky:expansion:demo-tags:' + id;

function readPreviewTags(platform, id) {
  const library = { journal: [], campus: [] };
  let saved;
  try {
    saved = platform?.getStorageSync?.(tagStorageKey(id));
  } catch {
    return library;
  }
  for (const { id: kind } of TAG_KINDS) {
    for (const label of Array.isArray(saved?.[kind])
      ? saved[kind].slice(0, CUSTOM_TAGS_PER_KIND)
      : []) {
      try {
        const { name } = checkedTagChange({ kind, name: label });
        if (!library[kind].includes(name)) {
          library[kind].push(name);
        }
      } catch {
        // Ignore stale or invalid entries in the synthetic preferences cache.
      }
    }
  }
  return library;
}

function createPreview(platform) {
  const { createExpansionWorkspace } = require('../../shared/expansion-workspace');
  let codeSequence = 0;
  const nextCode = () => (++codeSequence).toString(16).padStart(16, '0');
  const options = {
    templates: TEMPLATES,
    generateFriendCode: nextCode,
    allowExternalCard: () => true,
    canCheckIn: () => true,
  };
  let workspace = createExpansionWorkspace({
    ...options,
    state: {
      profiles: PROFILES.map(({ id, name }) => [
        id,
        { id, name, friendCode: nextCode(), customTags: readPreviewTags(platform, id) },
      ]),
    },
  });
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
      const request = { action, payload, requestId: 'preview-' + ++requestSequence };
      if (platform?.setStorageSync && ['profile.saveTag', 'profile.deleteTag'].includes(action)) {
        const staged = createExpansionWorkspace({ ...options, state: workspace.snapshot() });
        const result = staged.dispatch(actor, request);
        platform.setStorageSync(
          tagStorageKey(actor),
          staged.dispatch(actor, { action: 'profile.tags' }),
        );
        workspace = staged;
        return result;
      }
      return workspace.dispatch(actor, request);
    },
  };
}

let preview;
const platformPreviews = new WeakMap();
function getPreview(config, platform) {
  if (!expansionPreviewReady(config)) {
    return null;
  }
  if (platform) {
    if (!platformPreviews.has(platform)) {
      platformPreviews.set(platform, createPreview(platform));
    }
    return platformPreviews.get(platform);
  }
  preview = preview || createPreview();
  return preview;
}

module.exports = { getPreview };
