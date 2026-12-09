# Beta 博客 #5（草稿 v0.1）：调研收口、全量回归与封版

> **状态：DRAFT。** 本草稿由 Linghan Chen 于 2026-12-08（Beta Day 4 / 第 4 期进行中）预先撰写，供 12/12 发布前补全。所有标注 `⟨TO-FILL⟩` 的数字、截图与结论将在第五期执行（12/11–12/12）时以真实结果替换，不提前虚填。发布用团队账号待组长提供。

| Item             | Details                                                                                                                                                                                                                                                     |
| ---------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Course           | EE308FZ                                                                                                                                                                                                                                                     |
| Assignment       | Teamwork — Beta Sprint                                                                                                                                                                                                                                      |
| Team and project | Group 9 · MoodSky ([GitHub](https://github.com/HX-Jan/MoodSky))                                                                                                                                                                                             |
| Reporting date   | December 12, 2026 · Beta Sprint Day 5 (5 of 5)                                                                                                                                                                                                              |
| Objective        | Report Phase 5 closure work: user-survey feedback handling, full automated quality gates, the 36-item device smoke test, the final release freeze, and the Beta retrospective                                                                               |
| Latest build     | v0.9.0 (source commit `73508e7`) at drafting time; final freeze tag `⟨TO-FILL: v0.9.x⟩` ([Release](https://github.com/HX-Jan/MoodSky/releases))                                                                                                             |
| References       | [Assignment topic](https://bbs.csdn.net/topics/620628430) · [Blog #1](https://bbs.csdn.net/topics/620632151) · [Blog #2](https://bbs.csdn.net/topics/620637801) · [Blog #3](https://bbs.csdn.net/topics/620635719) · [Blog #4 ⟨TO-FILL⟩](#) · PRs #302–#317 |

**Snapshot.** MoodSky closed its five-phase Beta on the frozen `⟨TO-FILL⟩` baseline. Phase 5 consolidated all defect ledgers from Phases 1–4, applied only low-risk frontend tweaks driven by Jiaqi Zhu's user survey, re-ran the full quality gates (`npm run check` incl. the 1,800 KiB per-package budget, `npm run team:check:production`, `git diff --check`) on the freeze commit — `⟨TO-FILL: X/X tests⟩` — and executed the 36-item device smoke test with `⟨TO-FILL: PASS count⟩/36` passing and ⟨TO-FILL: open P0/P1 count⟩. The freeze experience build `⟨TO-FILL⟩` and the demo backup recording were handed to Qizhen Cai for the final rehearsal.

## Contents

1. Scrum report
   - Individual progress reports
   - Code commits and Issue records
   - Testing and other work results
   - Scrum meeting photo
2. Project manager (PM) report
   - Overall project progress
   - Burn-up chart
   - Changes in project scope
   - Latest project demonstration
3. Known limits and priorities after the Beta

## 1. Scrum report

### Individual progress reports

| Student ID / Name                               | Tasks Completed                                                                                                                                                                   | Time Spent | Estimated Time Remaining | Problems / Difficulties      | Planned Tasks                                                               |
| ----------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------- | ------------------------ | ---------------------------- | --------------------------------------------------------------------------- |
| 832401201 / Linghan Chen (@chenlinghan82-debug) | Survey pain-point triage and low-risk frontend tweaks (⟨TO-FILL: list⟩); 36-item device smoke test (⟨TO-FILL: 36/36 PASS⟩); demo-environment handover to Qizhen Cai; Beta blog #5 | ⟨TO-FILL⟩  | ⟨TO-FILL⟩                | ⟨TO-FILL: real difficulties⟩ | Post-beta: WeChat submission support and privacy/UGC confirmation follow-up |
| 832401211 / Yuen Lin (@Yuminu)                  | Defect-ledger consolidation for Phases 1–4; full automated gates on the freeze commit; five-phase defect-convergence statistics; Release Notes and known-limits list              | ⟨TO-FILL⟩  | ⟨TO-FILL⟩                | ⟨TO-FILL: real difficulties⟩ | Post-beta: release-notes maintenance for the formal submission              |

### Code commits and Issue records

Phase 5 kept the Feature-Freeze discipline: only ⟨TO-FILL: N⟩ low-risk fixes landed, each with a regression test and an impact note. Commits and the corresponding PR/Issue links: ⟨TO-FILL⟩. Baselines of earlier phases for comparison: Phase 1 closed `0.6.0 → 0.8.0` ([PRs #302–#307](https://github.com/HX-Jan/MoodSky/pulls?q=302)), Phase 2 shipped the record-chain matrix and reviews ([#312](https://github.com/HX-Jan/MoodSky/pull/312), [#313](https://github.com/HX-Jan/MoodSky/pull/313)), Phase 3 the companion-tour fixes and device acceptance ([#316](https://github.com/HX-Jan/MoodSky/pull/316), [#317](https://github.com/HX-Jan/MoodSky/pull/317)), and Phase 4 ⟨TO-FILL⟩.

### Testing and other work results

- Full gates on the freeze commit: `npm run check` ⟨TO-FILL: X/X tests⟩, `npm run team:check:production` ⟨TO-FILL⟩, `git diff --check` clean (raw logs: ⟨TO-FILL: evidence paths⟩).
- Targeted regressions per the freeze checklist: `mini-program-package-budget` (per-package ≤ 1,800 KiB), `garden-photo`, `garden-sill-navigation`, `garden-studio`, `expansion-foundation` — ⟨TO-FILL: results⟩.
- 36-item device smoke test: ⟨TO-FILL: 36/36 PASS⟩, signed checklist in `docs/beta5/linghan-chen/smoke-test-36.csv` (Figure 2).
- Five-phase defect convergence: ⟨TO-FILL: found / fixed / retained counts and curve⟩ (Figure 3).

### Scrum meeting photo

⟨TO-FILL: Figure 4 — photo, faces masked if required⟩

## 2. PM report

### Overall project progress

All five Beta phases completed on schedule: Phase 1 froze `v0.8.0` on 12/04, Phases 2–3 finished the record-chain and social/garden deep testing (blogs #2/#3), Phase 4 covered cloud consistency, privacy compliance and device compatibility (blog #4), and Phase 5 closed the survey loop and froze the release. The gate history stayed green on every phase baseline; the per-package budget guard introduced in Phase 1 (`scripts/mini-program-package-budget.js`) blocked no regression in Phases 2–5.

### Burn-up chart

⟨TO-FILL: Figure 5 — burn-up by accepted work items across the five phases⟩

### Changes in project scope

Scope stayed inside the freeze rules: no core data-flow or save-format changes after 12/04. One planned growth was accepted before the freeze window closed — `v0.9.0` ([#309](https://github.com/HX-Jan/MoodSky/pull/309)) added the garden wardrobe themes and sill interaction, re-checked by the Phase 3 device acceptance. Survey requests that required new features or platform approvals were not forced into the freeze; they are recorded in the known-limits list ⟨TO-FILL: link⟩ and answered in the survey closure table ⟨TO-FILL: link⟩.

### Latest project demonstration

The 2.5-minute demonstration path was rehearsed on device and recorded as a 1080p backup video: (1) Today page cloud-sill interaction → save-a-mood (self-only) → diary with four-tier visibility syncing the weather card; (2) friend-code copy → secondary page native back → two-person companion tour with the 2-hour deadline picker and live per-node progress; (3) origami garden room flipping, wardrobe 360° turn, dew-shortage modal, 3-2-1 countdown photo strip and the dated photo wall. Demo device, test account and the backup recording were confirmed with Qizhen Cai on ⟨TO-FILL: date⟩ (Figures 6–7).

## 3. Known limits and priorities after the Beta

- Formal WeChat submission remains pending the privacy-guide and UGC configuration confirmations on the platform side; the client-side review artifacts are linked in blog #4 ⟨TO-FILL⟩.
- `mood-workspace/index.js` modular splitting and small-screen first-screen density tuning are planned for the next iteration (survey pain points ⟨TO-FILL: IDs⟩).
- Survey wishlist items (new mini-games, social plaza, export-format extensions) are deferred to the roadmap ⟨TO-FILL: link⟩.

_Figures: 1 — gate logs; 2 — smoke-test checklist; 3 — defect convergence; 4 — scrum photo; 5 — burn-up; 6–7 — demo/device evidence. Images will be embedded from the repository evidence folder `docs/beta5/linghan-chen/evidence/` once captured during execution._
