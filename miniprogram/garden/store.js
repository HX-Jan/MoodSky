const { items, scenes, getLevel } = require('./catalogue');
const { validRound, nextHint, normalizeNurture } = require('./game');
const { additions, validStudio } = require('./studio');
function initial() {
  return {
    version: 3,
    ...additions(),
    revision: 0,
    welcome: true,
    scene: 'sun',
    sound: false,
    quiet: false,
    dew: 0,
    cleared: [],
    owned: ['pinwheel'],
    slots: [null, null, null],
    round: null,
    nurture: normalizeNurture(),
  };
}
function distinct(list, predicate) {
  return Array.isArray(list) && new Set(list).size === list.length && list.every(predicate);
}
function validate(s) {
  return (
    [1, 2, 3].includes(s?.version) &&
    Number.isSafeInteger(s.revision) &&
    s.revision >= 0 &&
    ['welcome', 'sound', 'quiet'].every((k) => typeof s[k] === 'boolean') &&
    scenes.some((v) => v.id === s.scene) &&
    Number.isSafeInteger(s.dew) &&
    s.dew >= 0 &&
    distinct(s.cleared, (id) => !!getLevel(id)) &&
    distinct(s.owned, (id) => items.some((v) => v.id === id)) &&
    Array.isArray(s.slots) &&
    s.slots.length === 3 &&
    distinct(
      s.slots.filter((v) => v !== null),
      (id) => s.owned.includes(id),
    ) &&
    (s.round === null || validRound(s.round)) &&
    (s.version === 1 || validStudio(s))
  );
}
function createStore(platform, key) {
  function load() {
    const raw = platform.getStorageSync(key);
    if (raw === '' || raw === undefined) {
      return initial();
    }
    if (!validate(raw)) {
      throw new Error('这份花园存档无法读取。可以重试，或在确认后重置。');
    }
    const nurture = normalizeNurture(raw.nurture);
    if (raw.version === 1) {
      return {
        ...raw,
        ...additions(),
        version: 3,
        owned: [...new Set([...raw.owned, 'pinwheel'])],
        nurture,
      };
    }
    if (raw.version === 2) {
      const dress = (wear) => ({ ...wear, body: '', face: 'sit' });
      return {
        ...raw,
        version: 3,
        wear: dress(raw.wear),
        hangers: raw.hangers.map((w) => (w ? dress(w) : null)),
        strip: raw.strip?.map((f) => ({ ...f, wear: dress(f.wear) })) ?? null,
        nurture,
      };
    }
    return { ...raw, nurture };
  }
  return {
    load,
    reset: () => platform.removeStorageSync(key),
    update(revision, change) {
      const before = load();
      if (before.revision !== revision) {
        throw new Error('花园存档已变化，请重新读取。');
      }
      const after = JSON.parse(JSON.stringify(before));
      change(after);
      after.revision++;
      if (!validate(after)) {
        throw new Error('花园状态有误，请重新读取。');
      }
      after.nurture = normalizeNurture(after.nurture);
      platform.setStorageSync(key, after);
      return after;
    },
  };
}
function settle(save) {
  if (!save.round || nextHint(save.round) !== -1) {
    throw new Error('关卡还未完成');
  }
  const id = save.round.id,
    reward = save.cleared.includes(id) ? 0 : 3;
  if (reward) {
    save.cleared.push(id);
    save.dew += reward;
  }
  save.round = null;
  return reward;
}
function buy(save, id) {
  const item = items.find((v) => v.id === id);
  if (!item || save.owned.includes(id) || save.dew < item.cost) {
    throw new Error('请核对露珠和收纳中的摆件。');
  }
  save.dew -= item.cost;
  save.owned.push(id);
}
function place(save, id, slot) {
  if (
    !save.owned.includes(id) ||
    !Number.isInteger(slot) ||
    slot < 0 ||
    slot >= save.slots.length
  ) {
    throw new Error('请选择已拥有的摆件和位置。');
  }
  save.slots = save.slots.map((v) => (v === id ? null : v));
  save.slots[slot] = id;
}
module.exports = { initial, createStore, settle, buy, place };
