#!/usr/bin/env node
/*
 * C4-XY 最终生命周期结果表：读取三套本地证据，核对每条结论引用的用例都通过，
 * 再输出 final-lifecycle-results.csv。证据不匹配时直接失败，不静默降级。
 *
 * 用法：
 *   node tools/alpha-xy/c4-final.cjs --dir docs/alpha/xiang-yu/c4-20261129
 */
'use strict';

const fs = require('fs');
const path = require('path');

const REPO = path.resolve(__dirname, '..', '..');

function parseArgs(argv) {
  const args = { dir: path.join(REPO, 'docs', 'alpha', 'xiang-yu', 'c4-20261129') };
  for (let i = 2; i < argv.length; i += 1) {
    if (argv[i] === '--dir') {
      args.dir = argv[i + 1];
      i += 1;
    } else {
      throw new Error(`未知参数：${argv[i]}`);
    }
  }
  args.dir = path.resolve(args.dir);
  return args;
}

function splitCsvLine(line) {
  const cells = [];
  let cell = '';
  let quoted = false;
  for (let i = 0; i < line.length; i += 1) {
    const ch = line[i];
    if (quoted) {
      if (ch === '"' && line[i + 1] === '"') {
        cell += '"';
        i += 1;
      } else if (ch === '"') {
        quoted = false;
      } else {
        cell += ch;
      }
    } else if (ch === '"') {
      quoted = true;
    } else if (ch === ',') {
      cells.push(cell);
      cell = '';
    } else {
      cell += ch;
    }
  }
  cells.push(cell);
  return cells;
}

function readCsv(file) {
  const lines = fs
    .readFileSync(file, 'utf8')
    .split(/\r?\n/)
    .filter((line) => line.trim() !== '');
  const header = splitCsvLine(lines[0]);
  return lines.slice(1).map((line) => {
    const cells = splitCsvLine(line);
    const row = {};
    header.forEach((key, index) => {
      row[key] = cells[index];
    });
    return row;
  });
}

function csvCell(value) {
  const text = String(value ?? '');
  return /[",\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
}

function main() {
  const args = parseArgs(process.argv);
  const evidence = path.join(args.dir, 'evidence');
  const c2Rows = readCsv(path.join(evidence, 'c2', 'export-access-results.csv'));
  const c2ById = new Map(c2Rows.map((row) => [row['编号'], row]));
  const cleanup = JSON.parse(fs.readFileSync(path.join(evidence, 'cleanup', 'run.json'), 'utf8'));
  const receipts = fs.readFileSync(
    path.join(evidence, 'c1', 'samples', 'format-receipts.md'),
    'utf8',
  );
  const sampleJson = fs.statSync(path.join(evidence, 'c2', 'samples', 'export-sample-json.json'));
  const sampleMarkdown = fs.statSync(
    path.join(evidence, 'c2', 'samples', 'export-sample-markdown.md'),
  );

  if (c2Rows.length !== 64) {
    throw new Error(`C2 用例数应为 64，实际 ${c2Rows.length}`);
  }
  const c2Failed = c2Rows.filter((row) => row['结论'] !== '通过');
  if (c2Failed.length > 0) {
    throw new Error(`C2 存在未通过用例：${c2Failed.map((row) => row['编号']).join(',')}`);
  }
  if (cleanup.summary.passed !== 14 || cleanup.summary.failed !== 0) {
    throw new Error(`清理工具应 14/14，实际 ${JSON.stringify(cleanup.summary)}`);
  }
  if (!receipts.includes('R9') || !receipts.includes('ACCOUNT_DISABLED')) {
    throw new Error('C1 回执文件缺少停用用例');
  }

  const rows = [];
  const add = (id, stage, item, expected, actual, verdict, evidenceRef, c2Refs = []) => {
    for (const ref of c2Refs) {
      if (!c2ById.has(ref)) {
        throw new Error(`${id} 引用了不存在的用例 ${ref}`);
      }
    }
    const refs = c2Refs.map((ref) => `c2:${ref}`).join(' ');
    rows.push({
      序号: id,
      阶段: stage,
      检查项: item,
      预期结果: expected,
      实际结果: actual,
      结论: verdict,
      证据来源: [refs, evidenceRef].filter(Boolean).join('；'),
    });
  };

  add(
    'L01',
    '申请',
    'A 通过生产入口申请 JSON 导出',
    'ok，state=ready，format=json',
    'ready/json，jobId 为合成值',
    '通过（本地）',
    'c2 证据',
    ['C02'],
  );
  add(
    'L02',
    '申请',
    'A 申请并领取 Markdown',
    `state=ready；extension=md；byteLength=${sampleMarkdown.size}`,
    'extension=md，正文可解析',
    '通过（本地）',
    'c2:样本',
    ['C13'],
  );
  add(
    'L03',
    '领取',
    '本人领取 JSON 正文',
    `返回 content/extension/byteLength（样例 ${sampleJson.size} 字节）`,
    '返回正文与字节数，JSON 可解析',
    '通过（本地）',
    'c2 证据',
    ['C03', 'C04'],
  );
  add(
    'L04',
    '归属',
    '正文只含本人业务字段',
    '顶层仅 exportVersion/exportedAt/data；无 ownerId/openid；不含 B 内容',
    '与预期一致',
    '通过（本地）',
    'c2 证据',
    ['C05', 'C06', 'C11'],
  );
  add(
    'L05',
    '归属',
    '公共地点只出现 placeId',
    'checkins 行含 placeId/date/completedAt，无地点名称回填',
    '与预期一致',
    '通过（本地）',
    'c2 证据',
    ['C10'],
  );
  add(
    'L06',
    '访问边界',
    'B 用 A 的 jobId 查询',
    'FORBIDDEN，文案与 CONFLICT 相同（不泄露存在性）',
    'FORBIDDEN',
    '通过（本地）',
    'c2 证据',
    ['C15'],
  );
  add(
    'L07',
    '访问边界',
    'B 用 A 的 jobId 领取',
    'FORBIDDEN，不返回正文',
    'FORBIDDEN',
    '通过（本地）',
    'c2 证据',
    ['C16'],
  );
  add(
    'L08',
    '访问边界',
    '未知 jobId 查询',
    'FORBIDDEN，与真实任务同文案',
    'FORBIDDEN',
    '通过（本地）',
    'c2 证据',
    ['C17'],
  );
  add(
    'L09',
    '访问边界',
    'payload 夹带归属字段',
    'INVALID_REQUEST「身份与权限由服务端确定。」',
    'INVALID_REQUEST',
    '通过（本地）',
    'c2 证据',
    ['C19'],
  );
  add(
    'L10',
    '旧回执',
    '记录改动后查询旧导出',
    'state=expired',
    'expired',
    '通过（本地）',
    'c2 证据',
    ['C24', 'C26'],
  );
  add(
    'L11',
    '旧回执',
    '记录改动后领取旧导出',
    'CONFLICT，不返回正文',
    'CONFLICT',
    '通过（本地）',
    'c2 证据',
    ['C27'],
  );
  add(
    'L12',
    '旧回执',
    '偏好改动后查询旧导出',
    'state=expired',
    'expired',
    '通过（本地）',
    'c2 证据',
    ['C30'],
  );
  add(
    'L13',
    '到期',
    'readyAt + 24h − 1ms',
    'state=ready，可领取',
    'ready',
    '通过（注入时钟）',
    'c2 证据',
    ['C34'],
  );
  add(
    'L14',
    '到期',
    'readyAt + 24h 起',
    'state=expired；领取 CONFLICT',
    'expired / CONFLICT',
    '通过（注入时钟）',
    'c2 证据',
    ['C35', 'C36'],
  );
  add(
    'L15',
    '停用',
    '停用后状态、申请、领取',
    '三动作均 ACCOUNT_DISABLED',
    'ACCOUNT_DISABLED',
    '通过（本地）',
    'c2 证据',
    ['C41', 'C42', 'C43'],
  );
  add(
    'L16',
    '停用',
    '停用 A 不影响 B',
    'B 仍可查询与领取',
    'B ready 且可领取',
    '通过（本地）',
    'c2 证据',
    ['C44'],
  );
  add(
    'L17',
    '注销',
    'close 返回清理任务与一次性回执',
    'cleanup.jobId 与 receipt 返回，回执不落盘',
    'jobId 返回；回执仅登记长度 151',
    '通过（本地）',
    'c1:R8 / c2:C40',
    ['C40'],
  );
  add(
    'L18',
    '清理',
    '分批清理至完成',
    '每批 ≤10 行；11 批；累计 30 行；completed',
    '11 批、30 行、completed',
    '通过（本地）',
    'cleanup:S10 + cleanup-batches.csv',
    [],
  );
  add(
    'L19',
    '清理',
    '清理后范围与恢复',
    'A 不可复活；B 逐字节不变；公共未触碰',
    'A ACCOUNT_DISABLED；B 不变；公共未动',
    '通过（本地）',
    'cleanup:S10/S11',
    [],
  );
  add(
    'L20',
    '回执',
    '凭回执查询清理进度',
    'completed，progress 总数 30',
    'completed / 30',
    '通过（本地）',
    'cleanup:S12',
    [],
  );
  add(
    'L21',
    '重新注册',
    '旧 scope 重放',
    'UNAUTHENTICATED「登录范围已变化，请重新登录。」',
    'UNAUTHENTICATED',
    '通过（本地）',
    'c2 证据',
    ['C49'],
  );
  add(
    'L22',
    '重新注册',
    '新代数账号读取旧 jobId',
    'FORBIDDEN，旧数据不可见',
    'FORBIDDEN',
    '通过（本地）',
    'c2 证据',
    ['C50'],
  );
  add(
    'L23',
    '领取凭证',
    'planClaim / authorizeRead 策略',
    '他人凭证、过期、改源均拒绝；策略不签发 token',
    '按契约拒绝；生产未接入',
    '通过（策略，生产未接入）',
    'c2 证据',
    ['C53', 'C56', 'C60', 'C61'],
  );
  add(
    'L24',
    '泄露',
    '样例与回执不含真实身份/凭证',
    '无 openid/acct_ 原值、无 v1. 回执 token',
    '掩码后无原值',
    '通过（本地）',
    'c2 样本 / c1 日志',
    [],
  );

  const header = ['序号', '阶段', '检查项', '预期结果', '实际结果', '结论', '证据来源'];
  const body = rows.map((row) => header.map((key) => csvCell(row[key])).join(','));
  fs.writeFileSync(
    path.join(args.dir, 'final-lifecycle-results.csv'),
    [header.join(','), ...body].join('\n') + '\n',
  );

  const summary = {
    rows: rows.length,
    passed: rows.filter((row) => row['结论'].startsWith('通过')).length,
    c2Cases: c2Rows.length,
    cleanupScenarios: cleanup.summary.scenarios,
    cleanupPassed: cleanup.summary.passed,
    sampleBytes: { json: sampleJson.size, markdown: sampleMarkdown.size },
  };
  fs.writeFileSync(path.join(args.dir, 'c4-summary.json'), JSON.stringify(summary, null, 2) + '\n');
  console.log(JSON.stringify(summary));
}

main();
