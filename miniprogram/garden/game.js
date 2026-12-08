const { getLevel } = require('./catalogue');
const glyphs = { 3: '└', 5: '│', 6: '┌', 9: '┘', 10: '─', 12: '┐' };
const directions = { 1: '上', 2: '右', 4: '下', 8: '左' };
const rotate = (mask) => ((mask << 1) & 15) | (mask >> 3);
function direction(from, to) {
  return { '-4': 1, 1: 2, 4: 4, '-1': 8 }[to - from];
}
function targetMask(path, index) {
  return (
    (index === 0 ? 8 : direction(path[index], path[index - 1])) |
    (index === path.length - 1 ? 2 : direction(path[index], path[index + 1]))
  );
}
function start(id) {
  const level = getLevel(id);
  if (!level) {
    throw new Error('关卡不存在');
  }
  if (level.kind === 'puzzle') {
    return { id, tiles: [false, false, false, false] };
  }
  const tiles = Array(16).fill(0);
  level.path.forEach((cell, i) => {
    let mask = targetMask(level.path, i);
    for (let j = 0; j < 1 + (i % 3); j++) {
      mask = rotate(mask);
    }
    tiles[cell] = mask;
  });
  return { id, tiles };
}
function validRound(round) {
  const level = getLevel(round?.id);
  if (!level || !Array.isArray(round.tiles)) {
    return false;
  }
  if (level.kind === 'puzzle') {
    return round.tiles.length === 4 && round.tiles.every((x) => typeof x === 'boolean');
  }
  return (
    round.tiles.length === 16 &&
    round.tiles.every((mask, i) => {
      const at = level.path.indexOf(i);
      if (at < 0) {
        return mask === 0;
      }
      const original = targetMask(level.path, at);
      return [
        original,
        rotate(original),
        rotate(rotate(original)),
        rotate(rotate(rotate(original))),
      ].includes(mask);
    })
  );
}
function nextHint(round) {
  const level = getLevel(round.id);
  if (level.kind === 'puzzle') {
    return round.tiles.indexOf(false);
  }
  return level.path.find((cell, i) => round.tiles[cell] !== targetMask(level.path, i)) ?? -1;
}
function move(round, slot, piece) {
  if (!Number.isInteger(slot) || slot < 0 || slot >= round.tiles.length) {
    return round;
  }
  const tiles = round.tiles.slice();
  if (getLevel(round.id).kind === 'puzzle') {
    if (slot !== piece || tiles[slot]) {
      return round;
    }
    tiles[slot] = true;
  } else {
    if (!tiles[slot]) {
      return round;
    }
    tiles[slot] = rotate(tiles[slot]);
  }
  return { id: round.id, tiles };
}
function windCells(round) {
  const { path } = getLevel(round.id);
  const firstGap = nextHint(round);
  const reached = firstGap === -1 ? path : path.slice(0, path.indexOf(firstGap));
  return round.tiles.map((mask, i) => ({
    index: i,
    glyph: glyphs[mask] || '·',
    rock: !mask,
    lit: reached.includes(i),
    end: i === path[0] ? '入风' : i === path[path.length - 1] ? '云岛' : '',
    label:
      '第' +
      (Math.floor(i / 4) + 1) +
      '行第' +
      ((i % 4) + 1) +
      '列，' +
      Object.keys(directions)
        .filter((bit) => mask & Number(bit))
        .map((bit) => directions[bit])
        .join('通'),
  }));
}
const growthStages = [
  { minExp: 0, name: '软萌云团' },
  { minExp: 30, name: '棉花糖云' },
  { minExp: 80, name: '软陶晴云' },
  { minExp: 150, name: '星纱舒云' },
  { minExp: 260, name: '流霞天云' },
];
const checkInDew = 3;
const dailyCareLimit = 1;
const careActions = [
  { id: 'sun', name: '晒太阳', icon: '☀', exp: 8, mood: 6, feedback: '小云眯起眼，暖乎乎的。' },
  {
    id: 'dew',
    name: '喂露珠',
    icon: '◈',
    exp: 10,
    mood: 8,
    feedback: '小云咕嘟一声，舔了舔嘴角。',
  },
  {
    id: 'breeze',
    name: '听轻风',
    icon: '♫',
    exp: 6,
    mood: 10,
    feedback: '小云竖起耳朵，听风绕了一圈。',
  },
];

function nonnegative(value, fallback = 0) {
  return Number.isFinite(value) ? Math.max(0, value) : fallback;
}

function count(value) {
  return Number.isSafeInteger(value) && value >= 0 ? value : 0;
}

function localDateKey(now = new Date()) {
  const year = String(now.getFullYear()).padStart(4, '0');
  const month = String(now.getMonth() + 1).padStart(2, '0');
  const day = String(now.getDate()).padStart(2, '0');
  return year + '-' + month + '-' + day;
}

function isDateKey(key) {
  if (typeof key !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(key) || key.startsWith('0000')) {
    return false;
  }
  const day = new Date(key + 'T00:00:00Z');
  return Number.isFinite(day.getTime()) && day.toISOString().slice(0, 10) === key;
}

function prevDateKey(key) {
  // The key already names a local calendar day. Shift the label in UTC to avoid DST gaps.
  const day = new Date(key + 'T00:00:00Z');
  day.setUTCDate(day.getUTCDate() - 1);
  return day.toISOString().slice(0, 10);
}

function normalizeNurture(state) {
  const lastCheckInDate = isDateKey(state?.lastCheckInDate) ? state.lastCheckInDate : '';
  const log = state?.careLog;
  const careLog = { date: isDateKey(log?.date) ? log.date : '', sun: 0, dew: 0, breeze: 0 };
  if (careLog.date) {
    for (const { id } of careActions) {
      careLog[id] = Math.min(dailyCareLimit, count(log[id]));
    }
  }
  return {
    exp: nonnegative(state?.exp),
    moodValue: Math.min(100, nonnegative(state?.moodValue, 70)),
    careCount: count(state?.careCount),
    lastCheckInDate,
    checkInStreak: lastCheckInDate ? count(state.checkInStreak) : 0,
    totalCheckIns: count(state?.totalCheckIns),
    careLog,
  };
}

function getGrowthStage(exp) {
  const xp = nonnegative(exp);
  const nextIndex = growthStages.findIndex(({ minExp }) => xp < minExp);
  const level = nextIndex === -1 ? growthStages.length : nextIndex;
  const { name, minExp } = growthStages[level - 1];
  const nextExp = growthStages[level]?.minExp ?? null;
  const progressPct =
    nextExp === null ? 100 : Math.floor(((xp - minExp) / (nextExp - minExp)) * 100);
  return { level, name, title: 'Lv.' + level + ' · ' + name, minExp, nextExp, progressPct };
}

function currentStreak(nurture, dateKey) {
  const last = nurture.lastCheckInDate;
  return last && (last === dateKey || last === prevDateKey(dateKey)) ? nurture.checkInStreak : 0;
}

function dailyCheckIn(save, dateKey = localDateKey()) {
  const nurture = normalizeNurture(save.nurture);
  const alreadyCheckedIn = dateKey === nurture.lastCheckInDate && !!dateKey;
  if (!isDateKey(dateKey) || dateKey < nurture.lastCheckInDate || alreadyCheckedIn) {
    const feedback = alreadyCheckedIn ? '今天已经陪过小云啦。' : '请核对本机日期后再签到。';
    return { save, alreadyCheckedIn, reward: null, feedback };
  }

  const checkInStreak = currentStreak(nurture, dateKey) + 1;
  const reward = { exp: 18 + Math.min(12, (checkInStreak - 1) * 4), dew: checkInDew };
  const exp = nurture.exp + reward.exp;
  const stage = getGrowthStage(exp);
  return {
    save: {
      ...save,
      dew: save.dew + reward.dew,
      nurture: {
        ...nurture,
        exp,
        moodValue: Math.min(100, nurture.moodValue + 5),
        lastCheckInDate: dateKey,
        checkInStreak,
        totalCheckIns: nurture.totalCheckIns + 1,
      },
    },
    alreadyCheckedIn: false,
    reward,
    feedback: '小云留了 ' + reward.dew + ' 颗云露给你。',
    stage,
    leveledUp: stage.level > getGrowthStage(nurture.exp).level,
  };
}

function nurtureCloud(save, actionKey, dateKey = localDateKey()) {
  const nurture = normalizeNurture(save.nurture);
  const before = getGrowthStage(nurture.exp);
  const action = careActions.find(({ id }) => id === actionKey);
  const unchanged = { save, leveledUp: false, stage: before, limited: false };
  if (!action) {
    return { ...unchanged, feedback: '挑一种方式陪陪小云吧。' };
  }
  if (!isDateKey(dateKey) || dateKey < nurture.careLog.date) {
    return { ...unchanged, feedback: '请核对本机日期后再照料。' };
  }

  const careLog =
    nurture.careLog.date === dateKey
      ? nurture.careLog
      : { date: dateKey, sun: 0, dew: 0, breeze: 0 };
  if (careLog[actionKey] >= dailyCareLimit) {
    return { ...unchanged, feedback: '今天已经' + action.name + '啦。', limited: true };
  }

  careLog[actionKey]++;
  const exp = nurture.exp + action.exp;
  const stage = getGrowthStage(exp);
  return {
    save: {
      ...save,
      nurture: {
        ...nurture,
        exp,
        moodValue: Math.min(100, nurture.moodValue + action.mood),
        careCount: nurture.careCount + 1,
        careLog,
      },
    },
    feedback: action.feedback,
    leveledUp: stage.level > before.level,
    stage,
    limited: false,
  };
}

module.exports = {
  start,
  validRound,
  nextHint,
  move,
  windCells,
  careActions,
  checkInDew,
  dailyCareLimit,
  localDateKey,
  isDateKey,
  normalizeNurture,
  getGrowthStage,
  currentStreak,
  dailyCheckIn,
  nurtureCloud,
};
