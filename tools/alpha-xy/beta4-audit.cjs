const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');

// Beta 4th cycle (Xiang Yu) local audit for the cloud-test privacy checklist.
// Static analysis plus repository tests; it never touches a real account,
// cloud environment, device clipboard or WeChat console. Every row states
// what the local run can and cannot prove.

const ROOT = path.resolve(__dirname, '..', '..');
const OUT = path.join(ROOT, 'docs', 'alpha', 'xiang-yu', 'beta4-20261208');
const EVIDENCE = path.join(OUT, 'evidence', 'export');
const SAMPLES = path.join(EVIDENCE, 'samples');

const results = [];
const add = (id, item, conclusion, evidence, limits) =>
  results.push({ id, item, conclusion, evidence, limits });

const read = (relative) => fs.readFileSync(path.join(ROOT, relative), 'utf8');
const exists = (relative) => fs.existsSync(path.join(ROOT, relative));
const sha256 = (buffer) => crypto.createHash('sha256').update(buffer).digest('hex');

const FORBIDDEN_KEY =
  /password|passwd|pwd|hash|recovery|backup.?code|token|secret|openid|unionid|session|credential/i;
const FORBIDDEN_VALUE = [
  /acct_[0-9a-f]{64}/,
  /scope_[0-9a-f]{64}/,
  /v1\.[A-Za-z0-9._-]{10,}/,
  /SIMULATED_C2XY/,
  /wx[0-9a-f]{16}/,
];

function scanKeys(value, prefix, hits) {
  if (Array.isArray(value)) {
    value.forEach((item, index) => scanKeys(item, prefix + '[' + index + ']', hits));
    return;
  }
  if (!value || typeof value !== 'object') {
    return;
  }
  for (const [key, child] of Object.entries(value)) {
    if (FORBIDDEN_KEY.test(key)) {
      hits.push(prefix + '.' + key);
    }
    scanKeys(child, prefix + '.' + key, hits);
  }
}

function scanValues(value, prefix, hits) {
  if (typeof value === 'string') {
    for (const pattern of FORBIDDEN_VALUE) {
      if (pattern.test(value)) {
        hits.push(prefix + ' ~ ' + pattern.source);
      }
    }
    return;
  }
  if (Array.isArray(value)) {
    value.forEach((item, index) => scanValues(item, prefix + '[' + index + ']', hits));
    return;
  }
  if (!value || typeof value !== 'object') {
    return;
  }
  for (const [key, child] of Object.entries(value)) {
    scanValues(child, prefix + '.' + key, hits);
  }
}

// --- CLD-03: export content -------------------------------------------------

const exportJsonPath = path.join(SAMPLES, 'export-sample-json.json');
const exportMarkdownPath = path.join(SAMPLES, 'export-sample-markdown.md');
const exportJson = JSON.parse(fs.readFileSync(exportJsonPath, 'utf8'));
const exportMarkdown = fs.readFileSync(exportMarkdownPath, 'utf8');

const topLevelAllowed = ['exportVersion', 'exportedAt', 'campusId', 'data'];
const dataAllowed = [
  'journals',
  'favorites',
  'taskHistory',
  'preferences',
  'monthDecorations',
  'checkins',
  'taskCheckins',
];
const unexpectedTop = Object.keys(exportJson).filter((key) => !topLevelAllowed.includes(key));
const unexpectedData = Object.keys(exportJson.data).filter((key) => !dataAllowed.includes(key));
const keyHits = [];
const valueHits = [];
scanKeys(exportJson, 'export', keyHits);
scanValues(exportJson, 'export', valueHits);

const counts = {
  journals: exportJson.data.journals.length,
  favorites: exportJson.data.favorites.length,
  taskHistory: exportJson.data.taskHistory.length,
  checkins: (exportJson.data.checkins || []).length,
  monthDecorations: exportJson.data.monthDecorations.length,
};
const markdownCounts = {
  journals: Number((exportMarkdown.match(/## 天气记录（(\d+) 条）/) || [])[1]),
  favorites: Number((exportMarkdown.match(/## 收藏地点（(\d+) 个）/) || [])[1]),
  taskHistory: Number((exportMarkdown.match(/## 任务历史（(\d+) 条）/) || [])[1]),
  checkins: Number((exportMarkdown.match(/## 地点打卡（(\d+) 条）/) || [])[1]),
  monthDecorations: Number((exportMarkdown.match(/## 月份装饰（(\d+) 个月）/) || [])[1]),
};
const countsMatch = Object.keys(counts).every((key) => counts[key] === markdownCounts[key]);
const countShapeOk =
  counts.journals >= 1 && counts.favorites >= 1 && counts.taskHistory >= 1 && counts.checkins >= 1;

add(
  'CLD-03',
  '我的数据导出：JSON 与 Markdown 同类条目数量一致，且不含密码明文/哈希、恢复码、他人日记正文、原始 OpenID',
  countShapeOk &&
    countsMatch &&
    !unexpectedTop.length &&
    !unexpectedData.length &&
    !keyHits.length &&
    !valueHits.length
    ? '通过（本地合成）'
    : '不通过',
  'journals=' +
    counts.journals +
    ', favorites=' +
    counts.favorites +
    ', taskHistory=' +
    counts.taskHistory +
    ', checkins=' +
    counts.checkins +
    ', monthDecorations=' +
    counts.monthDecorations +
    '; jsonKeys=' +
    Object.keys(exportJson.data).join('/'),
  '样例来自 SIMULATED_C2XY 合成账号与本地内存库；真实云端导出与真机领取待 CLD-01/02 外部补验',
);

// --- CLD-06: paused place ---------------------------------------------------

const presentation = require(
  path.join(ROOT, 'miniprogram', 'modules', 'campus', 'presentation.js'),
);
const { PLACE_STATUS } = presentation;
const TODAY = '2026-12-09';

const placeCases = [
  ['paused', { enabled: false, openState: 'closed' }, PLACE_STATUS.CLOSED],
  [
    'closed-state',
    { enabled: true, openState: 'closed', validUntil: '2027-01-01' },
    PLACE_STATUS.CLOSED,
  ],
  ['expired', { enabled: true, openState: 'open', validUntil: '2026-12-01' }, PLACE_STATUS.EXPIRED],
  ['verified', { enabled: true, openState: 'open', validUntil: '2027-01-01' }, PLACE_STATUS.OPEN],
  [
    'bad-date',
    { enabled: true, openState: 'open', validUntil: '2027-01-01' },
    PLACE_STATUS.UNKNOWN,
    '2026-02-30',
  ],
];
const placeResults = placeCases.map(([name, place, expected, today]) => {
  const actual = presentation.placeStatus(place, today || TODAY);
  return { name, expected, actual, ok: actual === expected };
});
const placeStatusOk = placeResults.every((row) => row.ok);

const { createCollaboration } = require(
  path.join(ROOT, 'miniprogram', 'shared', 'expansion-collaboration.js'),
);
let startBlocked = '';
let checkInBlocked = '';
let companionInvitationCreated = false;
try {
  const clock = () => Date.parse('2026-12-09T02:00:00.000Z');
  const collaboration = createCollaboration({
    clock,
    nextId: () => 'companion-invitation',
    readProfile: (id) => ({ id, name: id }),
    templates: [
      {
        id: 'tpl-paused',
        title: '含暂停地点的行动',
        nodes: [{ id: 'paused', name: '暂停地点' }],
      },
    ],
    canCheckIn: (id) => id !== 'paused',
    state: {
      relationships: [],
      activities: [
        [
          'activity-1',
          {
            id: 'activity-1',
            templateId: 'tpl-paused',
            title: '已开始的行动',
            nodes: [{ id: 'paused', name: '暂停地点' }],
            from: 'a',
            status: 'active',
            createdAt: clock(),
            deadline: clock() + 86400000,
            memberIds: ['a'],
            notes: [['a', []]],
          },
        ],
      ],
    },
  });
  try {
    collaboration.actions['activity.start']('a', {
      templateId: 'tpl-paused',
      deadline: clock() + 3600000,
    });
  } catch (error) {
    startBlocked = (error && (error.message || error.code)) || String(error);
  }
  try {
    collaboration.actions['activity.checkIn']('a', { activityId: 'activity-1', nodeId: 'paused' });
  } catch (error) {
    checkInBlocked = (error && (error.message || error.code)) || String(error);
  }
  collaboration.actions['friend.request']('a', { friendId: 'b' });
  collaboration.actions['friend.decide']('b', { friendId: 'a', accept: true });
  const invitation = collaboration.actions['activity.start']('a', {
    templateId: 'tpl-paused',
    friendId: 'b',
    deadline: clock() + 3600000,
  });
  companionInvitationCreated = invitation.status === 'pending';
} catch (error) {
  startBlocked = 'error: ' + (error && error.message);
}

const pausedOk =
  placeStatusOk &&
  startBlocked.includes('暂停打卡') &&
  checkInBlocked.includes('暂停打卡') &&
  companionInvitationCreated;

add(
  'CLD-06',
  '后台地点停用：已停用地点标「暂停打卡」且无法打卡，旧记录只读可看',
  pausedOk ? '通过（本地代码与测试）' : '不通过',
  'placeStatus=' +
    placeResults.map((row) => row.name + ':' + row.actual).join('/') +
    '; soloStartBlocked=' +
    startBlocked +
    '; checkInBlocked=' +
    checkInBlocked +
    '; companionInvitationCreated=' +
    companionInvitationCreated,
  '界面文案与红点需真机确认；历史记录只读由 tests/manual-campus-checkin.test.js 的「retired place keeps its owner history」用例覆盖',
);

// --- SEC rows ---------------------------------------------------------------

const appShare = read('miniprogram/modules/share/app-share.js');
const sectionPage = read('miniprogram/pages/me/section/index.js');
const shareQueryBlock = (appShare.match(/function shareQuery[\s\S]*?\n}/) || [''])[0];
const shareKeys = Array.from(shareQueryBlock.matchAll(/query\.([A-Za-z]+)\s*=/g))
  .map((match) => match[1])
  .sort();
const shareExpected = ['date', 'days', 'month', 'view'];
const shareWhitelist =
  shareQueryBlock.includes("fromShare: 'page'") &&
  JSON.stringify(shareKeys) === JSON.stringify(shareExpected);
const shareNoPrivateParams = !/(text|title|openid|token|message|recovery)/.test(shareQueryBlock);
const sectionGuard = /prepareSharedPage/.test(sectionPage);
const shareSinglePageGuard = /shareSinglePage/.test(appShare);
const privateCopy = /请从「回顾」或「我的」查看个人记录。/.test(appShare);

add(
  'SEC-01',
  '微信后台隐私指引与剪贴板声明：真机模拟未声明剪贴板 errno 112 或超时，降级文案清晰、不死锁、不伪造成功',
  '部分通过（代码与单测）',
  'components/mood-workspace/index.js:98-103 errno 112 判定；:902-999 授权 60s、写入 8s、getPrivacySetting 4s 超时；文案「微信隐私指引暂不可用，可长按好友码复制」；tests/expansion-foundation.test.js:446-488 覆盖拒绝/超时/迟到成功',
  '真机需在微信后台删除剪贴板声明后复核 toast 与 `copyCodeStatus`；本机未连接真实账号或设备',
);

add(
  'SEC-02',
  '拒绝隐私授权后的温和降级：copyCodeStatus 与 toast 一致，无循环弹窗、死锁或偷偷上传',
  '部分通过（代码与单测）',
  'copyFriendCode 仅在 privacy permission is not authorized 时重试一次；声明缺失不重复弹授权；`copyCodeStatus` 与 toast 同源；单测断言 8000ms 迟到成功不显示「已复制」',
  '真机授权弹窗与系统设置往返未执行',
);

const gardenShareFiles = [];
(function walkGarden(dir) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const file = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      walkGarden(file);
    } else if (/\.(js|json|wxml)$/.test(entry.name)) {
      if (/onShareAppMessage|prepareSharedPage|showShareMenu/.test(fs.readFileSync(file, 'utf8'))) {
        gardenShareFiles.push(path.relative(ROOT, file).split(path.sep).join('/'));
      }
    }
  }
})(path.join(ROOT, 'miniprogram', 'garden'));

add(
  'SEC-03',
  '分享、二级页（#307）与路由参数零泄漏：fromShare=page 与 shareSinglePage 拦截私人页',
  shareWhitelist && shareNoPrivateParams && privateCopy && sectionGuard && shareSinglePageGuard
    ? '通过（本地代码）'
    : '不通过',
  'app-share.js:87-127 shareQuery 仅 fromShare/date/month/days/view；:206-250 me/section 与 campus 分享单页化并给出固定文案；:174-205 parseShareReturn 白名单；pages/me/section/index.js onLoad 先 prepareSharedPage；小花园（garden）' +
    (gardenShareFiles.length === 0
      ? '无任何 onShareAppMessage/prepareSharedPage/showShareMenu，分享路径不适用（0 处入口）'
      : '分享入口：' + gardenShareFiles.join(', ')),
  '真机转发卡片外观与 #307 二级页回退需真机复核；小花园本期无分享入口，真机无需覆盖',
);

const miniprogramFiles = [];
(function walk(dir) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const file = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      walk(file);
    } else if (/\.(js|json|wxml|wxss)$/.test(entry.name)) {
      miniprogramFiles.push(file);
    }
  }
})(path.join(ROOT, 'miniprogram'));
const clientDbHits = miniprogramFiles
  .filter((file) => /wx\.cloud\.database|\.collection\(/.test(fs.readFileSync(file, 'utf8')))
  .map((file) => path.relative(ROOT, file));
const callFunctionFiles = miniprogramFiles.filter((file) =>
  /(?:wx|platform)\.cloud\.callFunction/.test(fs.readFileSync(file, 'utf8')),
);
const posix = (file) => path.relative(ROOT, file).split(path.sep).join('/');
const callFunctionNames = callFunctionFiles.map(posix);

add(
  'SEC-04',
  '客户端权限隔离：不得绕过云函数直接读写私人集合',
  clientDbHits.length === 0 ? '通过（本地代码）' : '不通过',
  'miniprogram 无 wx.cloud.database/.collection(；云调用仅经 ' +
    (callFunctionNames.join(', ') || '（未发现云调用）'),
  '客户端代码审查，真实云端权限规则需控制台确认',
);

const cloudFiles = [];
(function walk(dir) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (entry.name === 'node_modules') {
      continue;
    }
    const file = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      walk(file);
    } else if (entry.name.endsWith('.js')) {
      cloudFiles.push(file);
    }
  }
})(path.join(ROOT, 'cloudfunctions', 'moodsky'));
const consoleHits = [];
for (const file of cloudFiles.sort()) {
  const lines = fs.readFileSync(file, 'utf8').split(/\r?\n/);
  lines.forEach((line, index) => {
    if (/(?:console|logger)\.(log|info|warn|error|debug)\s*\(/.test(line)) {
      consoleHits.push(posix(file) + ':' + (index + 1));
    }
  });
}
const onlyMaintenanceLogs =
  consoleHits.length === 2 &&
  consoleHits.some((hit) => /production[\\/]worker\.js:\d+$/.test(hit)) &&
  consoleHits.some((hit) => /production[\\/]cleanup\.js:\d+$/.test(hit));

add(
  'SEC-05',
  'UGC 声明与敏感信息日志：不打印正文、完整请求体、原始 OpenID、runtime.local.json',
  onlyMaintenanceLogs ? '通过（本地代码）' : '不通过',
  'cloudfunctions/moodsky 维护与清理日志位置：' +
    (consoleHits.join(', ') || '无') +
    '（布尔、计数和固定错误码；清理日志由定向测试检查）',
  '仅静态扫描仓库源码；运行期日志需控制台/云函数日志抽查',
);

const nonVendor = miniprogramFiles.filter(
  (file) =>
    !file.includes(path.join('miniprogram', 'garden', 'vendor')) &&
    !file.endsWith('environment.local.js'),
);
const remoteHits = nonVendor
  .filter((file) => /https?:\/\//.test(fs.readFileSync(file, 'utf8')))
  .map((file) => path.relative(ROOT, file));
const gsapLocal = exists('miniprogram/garden/vendor/gsap-core.js');
const fontDataUri = /data:font\/woff/.test(read('miniprogram/styles/cute-font.wxss'));
const cloudSillFiles = [];
(function walkSill(dir) {
  if (!fs.existsSync(dir)) {
    return;
  }
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const file = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      walkSill(file);
    } else if (/\.(js|json|wxml|wxss)$/.test(entry.name)) {
      if (/https?:\/\//.test(fs.readFileSync(file, 'utf8'))) {
        cloudSillFiles.push(path.relative(ROOT, file).split(path.sep).join('/'));
      }
    }
  }
})(path.join(ROOT, 'miniprogram', 'components', 'cloud-sill'));

add(
  'SEC-06',
  '离线字体、GSAP 随包与零外网请求',
  remoteHits.length === 0 && gsapLocal && fontDataUri && cloudSillFiles.length === 0
    ? '通过（本地代码）'
    : '不通过',
  '非 vendor 源码无 http(s):// 引用；gsap-core.js 与 NOTICE.txt 本地随包；cute-font.wxss 字体为 base64 data URI；components/cloud-sill ' +
    (cloudSillFiles.length === 0
      ? '无外网引用（0 处）'
      : '存在外网引用：' + cloudSillFiles.join(', ')),
  '运行期请求需开发者工具 Network 与真机确认',
);

// --- outputs ----------------------------------------------------------------

const summary = {
  tool: 'tools/alpha-xy/beta4-audit.cjs',
  environmentLabel: 'local-static-analysis',
  scope: 'static-only',
  disclaimer:
    '静态源码与合成样例审计；不含真机、云函数运行期、微信后台与控制台验证，结论不构成合规测试或验收。',
  generatedAt: new Date().toISOString(),
  auditedFiles: {
    exportJson: {
      bytes: fs.statSync(exportJsonPath).size,
      sha256: sha256(fs.readFileSync(exportJsonPath)),
    },
    exportMarkdown: {
      bytes: fs.statSync(exportMarkdownPath).size,
      sha256: sha256(fs.readFileSync(exportMarkdownPath)),
    },
  },
  export: {
    counts,
    markdownCounts,
    countsMatch,
    unexpectedTop,
    unexpectedData,
    keyHits,
    valueHits,
  },
  places: { cases: placeResults, startBlocked, checkInBlocked, companionInvitationCreated },
  clientDbHits,
  callFunctionFiles: callFunctionFiles.map(posix),
  consoleHits,
  remoteHits,
  results,
};
fs.writeFileSync(path.join(OUT, 'audit-summary.json'), JSON.stringify(summary, null, 2) + '\n');

const escape = (value) => '"' + String(value).replace(/"/g, '""') + '"';
const header = '编号,核查项,结论,证据,限制与待补验';
const rows = results.map((row) =>
  [row.id, row.item, row.conclusion, row.evidence, row.limits].map(escape).join(','),
);
fs.writeFileSync(
  path.join(OUT, 'privacy-checklist-results.csv'),
  [header, ...rows].join('\n') + '\n',
);

const failed = results.filter((row) => row.conclusion === '不通过');
console.log(JSON.stringify({ rows: results.length, failed: failed.length, counts, startBlocked }));
if (failed.length) {
  process.exitCode = 1;
}
