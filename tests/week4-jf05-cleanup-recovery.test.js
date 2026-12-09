// W4 JF05 follow-up: optional source-only collections, legacy job guard fields
// and retryable failed jobs. Synthetic local doubles only.
const test = require('node:test');
const assert = require('node:assert/strict');
const { createHash } = require('node:crypto');
const { databaseFixture } = require('./helpers/w2-database');
const { createProductionCleanup } = require('../cloudfunctions/moodsky/production/cleanup');
const {
  createAccountTransactions,
} = require('../cloudfunctions/moodsky/stores/account-transaction');
const { createAccountDomain } = require('../cloudfunctions/moodsky/services/account-candidate');
const { createProductionDatabase } = require('../cloudfunctions/moodsky/production/database');
const { withOfflineWxDatabase } = require('./helpers/offline-wx-database');

const OWNER = 'synthetic_cleanup_recovery_owner';
const JOB = 'synthetic_cleanup_recovery_job';

function jobIdFor(owner) {
  return createHash('sha256')
    .update(JSON.stringify(['cleanup-job', owner]))
    .digest('hex')
    .slice(0, 32);
}

function seed(overrides = {}) {
  return {
    ['accounts:' + OWNER]: {
      _id: OWNER,
      identityKind: 'wechat-hmac-v1',
      status: 'disabled',
      journalLayout: 'deterministic-days-v1',
      operationFence: 0,
      exportEpoch: 0,
    },
    ['cleanup_jobs:' + JOB]: {
      _id: JOB,
      ownerId: OWNER,
      state: 'pending',
      exportAccessRevoked: true,
      progress: {},
    },
    ...overrides,
  };
}

function dbWithMissing(seedValue, missing, code = -502005) {
  const f = databaseFixture(seedValue);
  return {
    f,
    db: {
      ...f.db,
      collection: (name) => {
        if (name === missing) {
          const error = new Error('Database collection not exist: ' + name);
          error.code = code;
          throw error;
        }
        return f.db.collection(name);
      },
      runTransaction: (work) =>
        f.db.runTransaction((tx) => work({ collection: (name) => tx.collection(name) })),
    },
  };
}

async function drain(cleanup, jobId) {
  let result;
  for (let count = 0; count < 30; count += 1) {
    result = await cleanup.step(jobId);
    if (result.state === 'completed') {
      return result;
    }
  }
  assert.fail('Cleanup did not complete: ' + JSON.stringify(result));
}

test('a target without the source-only place_checkins collection still completes cleanup', async () => {
  const { f, db } = dbWithMissing(
    seed({
      ['journals:synthetic_journal']: {
        _id: 'synthetic_journal',
        ownerId: OWNER,
        text: 'synthetic',
      },
    }),
    'place_checkins',
  );
  const result = await drain(createProductionCleanup({ db }), JOB);
  assert.equal(result.state, 'completed');
  assert.deepEqual(result.progress, { journals: 1 });
  assert.equal(f.inspect()['journals:synthetic_journal'], undefined);
});

test('a missing non-optional collection still aborts cleanup instead of being skipped', async () => {
  const { db } = dbWithMissing(seed(), 'request_receipts');
  await assert.rejects(createProductionCleanup({ db }).step(JOB), { code: -502005 });
});

test('an optional collection access error cannot mark cleanup complete', async () => {
  const { f, db } = dbWithMissing(seed(), 'place_checkins', 'PERMISSION_DENIED');
  await assert.rejects(createProductionCleanup({ db }).step(JOB), { code: 'PERMISSION_DENIED' });
  assert.equal(f.inspect()['cleanup_jobs:' + JOB].state, 'pending');
});

for (const [shape, legacy] of [
  ['missing fields', {}],
  ['null progress', { exportAccessRevoked: true, progress: null }],
]) {
  test('a pending job with ' + shape + ' is repaired before disabling the account', async () => {
    const owner = OWNER;
    const jobId = jobIdFor(owner);
    const f = databaseFixture({
      ['accounts:' + owner]: {
        _id: owner,
        identityKind: 'wechat-hmac-v1',
        status: 'active',
        journalLayout: 'deterministic-days-v1',
        operationFence: 0,
        exportEpoch: 0,
      },
      ['cleanup_jobs:' + jobId]: { _id: jobId, ownerId: owner, state: 'pending', ...legacy },
    });
    const domain = createAccountDomain({
      store: {},
      transactions: createAccountTransactions(f.db),
      issueCleanupReceipt: () => 'synthetic_receipt',
      readCleanupJob: async () => null,
    });
    const closed = await domain.handle({
      action: 'account.close',
      payload: { confirm: 'CLOSE' },
      actor: { accountId: owner },
      requestId: 'req_cleanup_recovery',
    });
    assert.equal(closed.cleanup.jobId, jobId);
    const repaired = f.inspect()['cleanup_jobs:' + jobId];
    assert.equal(repaired.exportAccessRevoked, true);
    assert.deepEqual(repaired.progress, {});
    const result = await drain(createProductionCleanup({ db: f.db }), jobId);
    assert.equal(result.state, 'completed');
  });
}

test('a failed job with an active owner is reset by a retried close', async () => {
  const owner = OWNER;
  const jobId = jobIdFor(owner);
  const f = databaseFixture({
    ['accounts:' + owner]: {
      _id: owner,
      identityKind: 'wechat-hmac-v1',
      status: 'active',
      journalLayout: 'deterministic-days-v1',
      operationFence: 0,
      exportEpoch: 0,
    },
    ['cleanup_jobs:' + jobId]: {
      _id: jobId,
      ownerId: owner,
      state: 'failed',
      exportAccessRevoked: true,
      progress: {},
    },
  });
  const domain = createAccountDomain({
    store: {},
    transactions: createAccountTransactions(f.db),
    issueCleanupReceipt: () => 'synthetic_receipt',
    readCleanupJob: async () => null,
  });
  const closed = await domain.handle({
    action: 'account.close',
    payload: { confirm: 'CLOSE' },
    actor: { accountId: owner },
    requestId: 'req_cleanup_failed_retry',
  });
  assert.equal(closed.cleanup.jobId, jobId);
  assert.equal(f.inspect()['cleanup_jobs:' + jobId].state, 'pending');
  const result = await drain(createProductionCleanup({ db: f.db }), jobId);
  assert.equal(result.state, 'completed');
});

test('failed jobs back off until their retry window, then drain on the next tick', async () => {
  const fixed = new Date('2026-12-09T01:00:00.000Z');
  const cases = [
    ['2026-12-09T00:00:00.000Z', { examined: 1, completed: 1, retry: 0 }],
    ['2026-12-09T00:59:00.000Z', { examined: 0, completed: 0, retry: 0 }],
  ];
  for (const [updatedAt, expected] of cases) {
    await withOfflineWxDatabase(
      seed({
        ['cleanup_jobs:' + JOB]: {
          _id: JOB,
          ownerId: OWNER,
          state: 'failed',
          exportAccessRevoked: true,
          progress: {},
          updatedAt,
        },
      }),
      async ({ nativeDb }) => {
        const result = await createProductionCleanup({
          db: createProductionDatabase(nativeDb),
          now: () => fixed,
        }).tick();
        assert.deepEqual(result, expected);
      },
      { nativeDatabase: true, productionMaintenanceReads: true },
    );
  }
});

test('an unavailable retry query does not prevent a pending job from completing', async () => {
  await withOfflineWxDatabase(
    seed(),
    async ({ nativeDb, inspect }) => {
      const production = createProductionDatabase(nativeDb);
      const db = {
        ...production,
        collection(name) {
          const collection = production.collection(name);
          if (name !== 'cleanup_jobs') {
            return collection;
          }
          return {
            ...collection,
            where(query) {
              if (query.state === 'failed') {
                throw new Error('Synthetic failed-job lookup unavailable');
              }
              return collection.where(query);
            },
          };
        },
      };
      await assert.rejects(createProductionCleanup({ db }).tick(), /failed-job lookup unavailable/);
      assert.equal(inspect()['cleanup_jobs:' + JOB].state, 'completed');
    },
    { nativeDatabase: true, productionMaintenanceReads: true },
  );
});

test('cleanup retry logs use fixed codes and leave error details in memory', async () => {
  await withOfflineWxDatabase(
    seed(),
    async ({ nativeDb }) => {
      const production = createProductionDatabase(nativeDb);
      const db = {
        ...production,
        collection(name) {
          if (name === 'place_checkins') {
            throw Object.assign(new Error('Synthetic error details'), {
              code: 'SYNTHETIC_PRIVATE_VALUE',
            });
          }
          return production.collection(name);
        },
      };
      const warnings = [];
      const cleanup = createProductionCleanup({
        db,
        logger: { warn: (line) => warnings.push(line) },
      });
      assert.deepEqual(await cleanup.tick(), { examined: 1, completed: 0, retry: 1 });
      assert.deepEqual(warnings.map(JSON.parse), [
        { event: 'moodsky-cleanup-retry', count: 1, codes: ['UNKNOWN'] },
      ]);
    },
    { nativeDatabase: true, productionMaintenanceReads: true },
  );
});

test('a failed cleanup job with a disabled owner is retried by the worker', async () => {
  const f = databaseFixture(
    seed({
      ['cleanup_jobs:' + JOB]: {
        _id: JOB,
        ownerId: OWNER,
        state: 'failed',
        exportAccessRevoked: true,
        progress: {},
      },
      ['journals:synthetic_journal']: {
        _id: 'synthetic_journal',
        ownerId: OWNER,
        text: 'synthetic',
      },
    }),
  );
  const result = await drain(createProductionCleanup({ db: f.db }), JOB);
  assert.equal(result.state, 'completed');
  assert.deepEqual(result.progress, { journals: 1 });
});
