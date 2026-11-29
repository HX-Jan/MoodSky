const test = require('node:test');
const assert = require('node:assert/strict');
const { withLocalWorld } = require('../tools/week6-qc/local-world.cjs');
const { DEFAULT_TASKS } = require('../miniprogram/shared/task-catalogue');
const { PLACES } = require('../miniprogram/shared/campus-checkins');
const [walk, read] = DEFAULT_TASKS.map((row) => row._id);
const placeId = PLACES[0].placeId;
const select = (w, taskId) =>
  w.call(w.request('tasks.transition', { taskId, transition: 'select' }));

test('walking and reading can each check in at the same place on the same day', async () => {
  await withLocalWorld(
    async (w) => {
      await w.login();
      await select(w, walk);
      const request = w.request('campus.checkIn', { placeId, taskId: walk });
      const first = await w.call(request);
      assert.equal(first.data.taskId, walk);
      await w.call(w.request('tasks.transition', { taskId: walk, transition: 'complete' }));
      await select(w, read);
      assert.deepEqual(
        (await w.call(w.request('campus.checkins', { taskId: read }))).data.items,
        [],
      );
      const second = await w.call(w.request('campus.checkIn', { placeId, taskId: read }));
      assert.equal(second.data.taskId, read);
      const repeat = await w.call(w.request('campus.checkIn', { placeId, taskId: read }));
      assert.equal(repeat.data.completedAt, second.data.completedAt);
      assert.equal(w.rows('place_checkins').length, 2);
      assert.equal((await w.call(request)).data.replayed, true);
      const history = await w.call(w.request('campus.checkinHistory'));
      assert.equal(history.data.total, 2);
      assert.deepEqual(new Set(history.data.items.map((row) => row.taskId)), new Set([walk, read]));
      for (const format of ['json', 'markdown']) {
        const job = await w.call(w.request('account.requestExport', { format }));
        const file = await w.call(w.request('account.downloadExport', { jobId: job.data.jobId }));
        if (format === 'json') {
          const visits = JSON.parse(file.data.content).data.checkins;
          assert.equal(visits.length, 2);
          assert.deepEqual(new Set(visits.map((x) => x.taskId)), new Set([walk, read]));
        } else {
          const section = file.data.content
            .split('## 地点打卡')[1]
            .split('\n## ')[0]
            .replaceAll('\\', '');
          assert.match(section, new RegExp(walk));
          assert.match(section, new RegExp(read));
        }
      }
    },
    { campusWritesPaused: false },
  );
});

test('plain visits remain separate; original task receipts survive midnight and accounts stay isolated', async () => {
  await withLocalWorld(
    async (w) => {
      await w.login();
      await w.call(w.request('campus.checkIn', { placeId }));
      await select(w, walk);
      assert.deepEqual(
        (await w.call(w.request('campus.checkins', { taskId: walk }))).data.items,
        [],
      );
      const original = w.request('campus.checkIn', { placeId, taskId: walk });
      w.fault = { action: 'campus.checkIn', kind: 'after' };
      await assert.rejects(w.call(original), { code: 'NETWORK_ERROR' });
      await Promise.all(
        [1, 2].map(() => w.call(w.request('campus.checkIn', { placeId, taskId: walk }))),
      );
      assert.equal(w.rows('place_checkins').length, 2);
      const ownerA = w.rows('place_checkins')[0].ownerId;
      w.now = new Date('2026-11-18T16:00:01Z');
      assert.equal((await w.call(original)).data.date, '2026-11-18');
      await assert.rejects(w.call(w.request('campus.checkIn', { placeId, taskId: walk })), {
        code: 'INVALID_INPUT',
      });
      await select(w, walk);
      await w.call(w.request('campus.checkIn', { placeId, taskId: walk }));
      assert.equal(w.rows('place_checkins').length, 3);
      w.who = 'b';
      await w.login();
      await select(w, walk);
      await w.call(w.request('campus.checkIn', { placeId, taskId: walk }));
      const ownerB = w.rows('place_checkins').find((x) => x.ownerId !== ownerA).ownerId;
      assert.equal(w.rows('place_checkins').filter((x) => x.ownerId === ownerB).length, 1);
      const historyB = await w.call(w.request('campus.checkinHistory'));
      assert.equal(historyB.data.total, 1);
      w.who = 'a';
      assert.equal((await w.call(w.request('campus.checkinHistory'))).data.total, 3);
    },
    { campusWritesPaused: false },
  );
});

test('task-scoped writes cannot use another account selection or replay a request under a different task', async () => {
  await withLocalWorld(
    async (w) => {
      await w.login();
      await assert.rejects(w.call(w.request('campus.checkIn', { placeId, taskId: walk })), {
        code: 'INVALID_INPUT',
      });
      await select(w, walk);
      const request = w.request('campus.checkIn', { placeId, taskId: walk });
      await w.call(request);
      await select(w, read);
      await assert.rejects(w.call({ ...request, payload: { placeId, taskId: read } }), {
        code: 'CONFLICT',
      });
      w.who = 'b';
      await w.login();
      await assert.rejects(w.call(w.request('campus.checkIn', { placeId, taskId: walk })), {
        code: 'INVALID_INPUT',
      });
      assert.equal(w.rows('place_checkins').length, 1);
    },
    { campusWritesPaused: false },
  );
});
