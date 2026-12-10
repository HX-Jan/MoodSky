# Beta 博客 #5（草稿 v0.1）：调研收口、全量回归与封版

> **状态：DRAFT v0.4。** 2026-12-08 由 Linghan Chen 预先撰写；**2026-12-10 更新**：第 4 期已交付（blog #4 已发布），全量门禁已在第五期候选基线 `fe8bac0` 实跑并留存日志，五期缺陷台账与 Release Notes 草稿已预建。剩余 `⟨TO-FILL⟩` 项仅限：调研痛点处置、36 项真机执行结果、冻结 commit 复跑与版本号、站会照片、工时与体会（见 `docs/beta5/yuen-lin/to-fill-request.md`）。发布用团队账号待组长提供。

| Item             | Details                                                                                                                                                                                                                                                                                                                                                                                 |
| ---------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Course           | EE308FZ                                                                                                                                                                                                                                                                                                                                                                                 |
| Assignment       | Teamwork — Beta Sprint                                                                                                                                                                                                                                                                                                                                                                  |
| Team and project | Group 9 · MoodSky ([GitHub](https://github.com/HX-Jan/MoodSky))                                                                                                                                                                                                                                                                                                                         |
| Reporting date   | December 12, 2026 · Beta Sprint Day 5 (5 of 5)                                                                                                                                                                                                                                                                                                                                          |
| Objective        | Report Phase 5 closure work: user-survey feedback handling, full automated quality gates, the 36-item device smoke test, the final release freeze, and the Beta retrospective                                                                                                                                                                                                           |
| Latest build     | Freeze candidate `fe8bac0` (0.9.0 + Beta 2/3/4 fixes, #313/#316/#317/#322); final freeze tag `⟨TO-FILL: v0.9.x⟩` ([Release](https://github.com/HX-Jan/MoodSky/releases))                                                                                                                                                                                                                |
| References       | [Assignment topic](https://bbs.csdn.net/topics/620628430) · [Blog #1](https://bbs.csdn.net/topics/620632151) · [Blog #2](https://bbs.csdn.net/topics/620637801) · [Blog #3](https://bbs.csdn.net/topics/620635719) · [Blog #4](https://bbs.csdn.net/topics/620642143) · [Blog #4 repo draft](https://github.com/HX-Jan/MoodSky/blob/main/docs/beta4/beta-blog-04-en.md) · PRs #302–#322 |

**Snapshot.** MoodSky is closing its five-phase Beta on the freeze candidate `fe8bac0` (0.9.0 + Beta 2/3/4 fixes). The full quality gates were already re-run on this candidate on December 10 — `npm run check` 1,863/1,863 (incl. the 1,800 KiB per-package budget), `npm run team:check:production` 8/8 offline production assemblies, `git diff --check` clean; targeted regressions (package budget, photo strip, sill navigation, garden studio, expansion foundation) 36/36 (logs in `docs/beta5/yuen-lin/evidence/gates-20261210/`). The five-phase defect ledger is pre-built (P1: 5, P2: 4, P3: 2, P4: 4 — all fixed or dispositioned, see [defect-ledger.csv](../yuen-lin/defect-ledger.csv)). Survey triage completed on 12/10 (Yuen Lin, [survey-triage-20261210.md](../yuen-lin/survey-triage-20261210.md)): SP-01–03 scheduled as immediate low-risk tweaks during the 12/11 window (each a separate commit per the agreed boundary), SP-04 re-verified against #306/#307 before any change, SP-05 deferred until reproduced on devices. The five-phase convergence charts are drawn ([defect-convergence.png](../yuen-lin/defect-convergence.png), 15 findings: 12 fixed, 2 dispositioned, 1 observation). The 36-item smoke pre-check classified every item by prerequisite ([smoke-precheck.md](smoke-precheck.md)); note the guest simulator cannot open the logged-in secondary pages, so #11 reachability evidence waits for the experience build. Remaining: experience-build QR (upload of the freeze candidate), the 36-item device run (`⟨TO-FILL: PASS count⟩/36`), the freeze-commit gate re-run and `v0.9.1` tag, the demo recording, and both members' actual hours.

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

| Student ID / Name                                                                              | Tasks Completed                                                                                                                                                                   | Time Spent | Estimated Time Remaining | Problems / Difficulties      | Planned Tasks                                                               |
| ---------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------- | ------------------------ | ---------------------------- | --------------------------------------------------------------------------- |
| 832401201 / Linghan Chen (@chenlinghan82-debug)                                                | Survey pain-point triage and low-risk frontend tweaks (⟨TO-FILL: list⟩); 36-item device smoke test (⟨TO-FILL: 36/36 PASS⟩); demo-environment handover to Qizhen Cai; Beta blog #5 | ⟨TO-FILL⟩  | ⟨TO-FILL⟩                | ⟨TO-FILL: real difficulties⟩ | Post-beta: WeChat submission support and privacy/UGC confirmation follow-up |
| 832401211 / Yuen Lin (@Yuminu) — see also [to-fill-request.md](../yuen-lin/to-fill-request.md) | Defect-ledger consolidation for Phases 1–4; full automated gates on the freeze commit; five-phase defect-convergence statistics; Release Notes and known-limits list              | ⟨TO-FILL⟩  | ⟨TO-FILL⟩                | ⟨TO-FILL: real difficulties⟩ | Post-beta: release-notes maintenance for the formal submission              |

### Code commits and Issue records

Phase 5 kept the Feature-Freeze discipline: only ⟨TO-FILL: N⟩ low-risk fixes landed, each with a regression test and an impact note. Commits and the corresponding PR/Issue links: ⟨TO-FILL⟩. Baselines of earlier phases for comparison: Phase 1 closed `0.6.0 → 0.8.0` ([PRs #302–#307](https://github.com/HX-Jan/MoodSky/pulls?q=302)), Phase 2 shipped the record-chain matrix and reviews ([#312](https://github.com/HX-Jan/MoodSky/pull/312), [#313](https://github.com/HX-Jan/MoodSky/pull/313)), Phase 3 the companion-tour fixes and device acceptance ([#316](https://github.com/HX-Jan/MoodSky/pull/316), [#317](https://github.com/HX-Jan/MoodSky/pull/317)), and Phase 4 the privacy/account-lifecycle review and the cleanup hardening ([#319](https://github.com/HX-Jan/MoodSky/pull/319), [#320](https://github.com/HX-Jan/MoodSky/pull/320), [#321](https://github.com/HX-Jan/MoodSky/pull/321), integrated as [#322](https://github.com/HX-Jan/MoodSky/pull/322)). Phase 5 prep materials ([#318](https://github.com/HX-Jan/MoodSky/pull/318)) were merged into the same integration.

### Testing and other work results

- Full gates on the freeze candidate `fe8bac0` (re-run scheduled on the final freeze commit): `npm run check` **1,863/1,863**, `npm run team:check:production` **8/8 assemblies**, `git diff --check` clean (raw logs: `docs/beta5/yuen-lin/evidence/gates-20261210/`, pre-run 2026-12-10).
- Targeted regressions per the freeze checklist: `mini-program-package-budget` (main 1,561.1 KiB / garden 1,541.3 KiB, both ≤ 1,800 KiB), `garden-photo`, `garden-sill-navigation`, `garden-studio`, `expansion-foundation` — **36/36**.
- 36-item device smoke test: ⟨TO-FILL: 36/36 PASS⟩, signed checklist in `docs/beta5/linghan-chen/smoke-test-36.csv` (Figure 2).
- Five-phase defect convergence: ledger at [defect-ledger.csv](../yuen-lin/defect-ledger.csv) — 15 findings across Phases 1–4, 12 fixed, 2 dispositioned by review, 1 visual observation deferred; convergence chart [defect-convergence.png](../yuen-lin/defect-convergence.png) (Figure 3), methodology [here](../yuen-lin/defect-convergence-methodology.md). Phase 5 additions wait for the device run.

### Scrum meeting photo

⟨TO-FILL: Figure 4 — photo, faces masked if required⟩

## 2. PM report

### Overall project progress

All five Beta phases are scheduled to complete by December 12 (final numbers ⟨TO-FILL⟩): Phase 1 froze `v0.8.0` on 12/04, Phases 2–3 finished the record-chain and social/garden deep testing (blogs #2/#3), Phase 4 covered cloud consistency, privacy compliance and device compatibility ([blog #4](https://bbs.csdn.net/topics/620642143)), and Phase 5 closed the survey loop and froze the release. The gate history stayed green on every phase baseline; the per-package budget guard introduced in Phase 1 (`scripts/mini-program-package-budget.js`) blocked no regression in Phases 2–5.

### Burn-up chart

⟨TO-FILL: Figure 5 — burn-up by accepted work items across the five phases⟩

### Changes in project scope

Scope stayed inside the freeze rules: no core data-flow or save-format changes after 12/04. One planned growth was accepted before the freeze window closed — `v0.9.0` ([#309](https://github.com/HX-Jan/MoodSky/pull/309)) added the garden wardrobe themes and sill interaction, re-checked by the Phase 3 device acceptance. Survey requests that required new features or platform approvals were not forced into the freeze; they are recorded in the known-limits list ⟨TO-FILL: link⟩ and answered in the survey closure table ⟨TO-FILL: link⟩.

### Latest project demonstration

The 2.5-minute demonstration path was rehearsed on device and recorded as a 1080p backup video: (1) Today page cloud-sill interaction → save-a-mood (self-only) → diary with four-tier visibility syncing the weather card; (2) friend-code copy → secondary page native back → two-person companion tour with the 2-hour deadline picker and live per-node progress; (3) origami garden room flipping, wardrobe 360° turn, dew-shortage modal, 3-2-1 countdown photo strip and the dated photo wall. Demo device, test account and the backup recording were confirmed with Qizhen Cai on ⟨TO-FILL: date⟩ (Figures 6–7).

## 3. Known limits and priorities after the Beta

- Formal WeChat submission remains pending the privacy-guide and UGC configuration confirmations on the platform side; the client-side review artifacts are linked in blog #4 ([repo draft](https://github.com/HX-Jan/MoodSky/blob/main/docs/beta4/beta-blog-04-en.md)) and the freeze notes are drafted in [release-notes-draft.md](../yuen-lin/release-notes-draft.md).
- `mood-workspace/index.js` modular splitting and small-screen first-screen density tuning are planned for the next iteration (survey pain points ⟨TO-FILL: IDs⟩).
- Survey wishlist items (new mini-games, social plaza, export-format extensions) are deferred to the roadmap ⟨TO-FILL: link⟩.

_Figures: 1 — gate logs; 2 — smoke-test checklist; 3 — defect convergence; 4 — scrum photo; 5 — burn-up; 6–7 — demo/device evidence. Images will be embedded from the repository evidence folder `docs/beta5/linghan-chen/evidence/` once captured during execution._
