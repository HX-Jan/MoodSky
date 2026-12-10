# Group 9 Beta Sprint Log 5: Survey Closure, Full Regression, and the Release Freeze

> **用途说明（发布前删除本段）**：这是 CSDN 发布版底稿（对应仓库定稿 `beta-blog-05.md` v0.8，数据截至 2026-12-10）。正文中【插图 N】处替换为仓库 `docs/beta5/linghan-chen/evidence/` 对应文件的 GitHub 链接（合入 main 后：`https://github.com/HX-Jan/MoodSky/blob/main/docs/beta5/linghan-chen/evidence/...`，点开图片后复制浏览器地址即可贴入 CSDN）。标 ⟨TO-FILL⟩ 的占位只剩 12/12 事项：站会照片、燃起图、冻结 commit 终跑与 tag、演示录屏日期、林予恩工时本人确认、真机机型/iOS/微信版本。发布账号待组长提供。

| Item             | Details                                                                                                                                                                         |
| ---------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Course           | EE308FZ                                                                                                                                                                         |
| Assignment       | Teamwork — Beta Sprint                                                                                                                                                          |
| Team and project | Group 9 · MoodSky (https://github.com/HX-Jan/MoodSky)                                                                                                                           |
| Reporting date   | December 12, 2026 · Beta Sprint Day 5 (5 of 5)                                                                                                                                  |
| Objective        | Report Phase 5 closure work: user-survey feedback handling, full automated quality gates, the 36-item device smoke test, and the release freeze                                 |
| Latest build     | Freeze candidate `fe8bac0` (0.9.0 + Beta 2/3/4 fixes); proposed freeze tag v0.9.1 (to be tagged on the final freeze commit); test builds 0.9.1-beta5-pre1–pre3 uploaded via CLI |
| References       | Assignment topic · Blog 1 · Blog 2 · Blog 3 · Blog 4 · PRs #302–#322, #323                                                                                                      |

**Snapshot**

MoodSky is closing its five-phase Beta on the freeze candidate `fe8bac0` (0.9.0 + Beta 2/3/4 fixes). The full quality gates were run on this candidate twice on December 10 — first by Linghan Chen, then independently re-run by Yuen Lin with identical results: `npm run check` 1,863/1,863 (incl. the 1,800 KiB per-package budget), `npm run team:check:production` 8/8 offline production assemblies, `git diff --check` clean; targeted regressions 36/36. The five-phase defect ledger covers 15 findings (12 fixed, 2 dispositioned, 1 observation) with a convergence chart. Jiaqi Zhu's mid-term survey report (11 valid questionnaires, T1–T6 independent completion 84.3%, campus companion T4 lowest at 6/8) landed on 12/09 and was triaged the same day: SP-01–03 scheduled as immediate low-risk copy/spacing tweaks in the 12/11 window, SP-04 re-verified against #306/#307 first, SP-05 deferred until reproduced on devices. The 36-item device smoke test was executed in two real-device sessions on 12/10 (0.9.0 dev build — PASS items will be retested on the frozen build): 35/36 items executed, **17 PASS, 9 PARTIAL, 9 pending, 1 joint check pending, no P0/P1 defect**. Remaining for 12/12: the freeze-commit gate re-run and v0.9.1 tag, the 9 pending retests (blocked by the WeChat trial-member quota), the demo recording, and hours confirmation by both members.

## Contents

1. Scrum report — Individual progress reports / Code commits / Testing results / Scrum photo
2. PM report — Overall progress / Burn-up / Scope / Demonstration / Device smoke results
3. Known limits and priorities after the Beta

## 1. Scrum report

### Individual progress reports

| Student ID / Name                                                                                         | Tasks Completed                                                                                                                                                                                                                                                                                                                               | Time Spent                                                                                                | Estimated Time Remaining                                             | Problems / Difficulties                                                                                                                                                                                         | Planned Tasks                                                                                                    |
| --------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------- |
| 832401201 / Linghan Chen (@chenlinghan82-debug)                                                           | Beta blog #5; device smoke in two real-device sessions (35/36 executed: 17 PASS, 9 PARTIAL — incl. two-account friend/companion/publish flows with 林予恩 and 黄俊涵); freeze-candidate packages v0.9.1-beta5-pre1–pre3 (cloud-disabled / full-feature, uploaded via CLI); PR #323 review fixes (evidence re-verification, count corrections) | ~9h (Dec 8 prep 3.5h; Dec 10 gates/packaging/triage materials 3h; two device sessions and materials 2.5h) | Dec 12: demo support; retest the 9 pending items on the frozen build | The deployed cloud function version is unknown (Phase 4 did not touch the real cloud), so first cloud verification may hit version mismatches; the WeChat trial-member quota blocked experience-QR distribution | 12/11–12: SP-01–03 tweaks as separate commits (per triage boundary); pending retests; demo and recording support |
| 832401211 / Yuen Lin (@Yuminu) (hours are task-based estimates, subject to the member's own confirmation) | Independent gate re-run on fe8bac0 (36/36 targeted, check 1,863/1,863, team:check 8/8 — identical to the pre-run); five-phase defect ledger (15 findings) with convergence charts; survey triage SP-01–05; PR #323 formal review (3 must-fix items, all applied); Release Notes v0.2 candidate                                                | ~4h (Dec 10, estimate pending confirmation)                                                               | Dec 12: final gate re-run, tag and demo consistency check            | The gate checklist lacked environment-prep commands (npm ci / cloud SDK deps), failing the first re-run (now in the README); the plan baseline said 0.8.0 while the real baseline is fe8bac0 (clarified)        | Final re-run and sign-off; Release Notes finalization; demo version-consistency check                            |

### Code commits and Issue records

Phase 5 kept the Feature-Freeze discipline: **no product-code commits so far** — everything landed as docs/evidence only. Phase 5 prep materials went in through PR #318 (merged with the Phase 4 integration #322); execution materials (gate logs, defect ledger and convergence charts, survey triage, Release Notes draft, the 36-item checklist and both device sessions' evidence, this blog) are in the open docs PR #323. Per the survey-triage boundary agreed in the #323 review, the SP-01–03 low-risk copy/spacing tweaks are deliberately kept out of the docs PR and will land as separate product commits in the 12/11 window, each with a regression test. Baselines: Phase 1 closed 0.6.0 → 0.8.0 (PRs #302–#307), Phase 2 shipped the record-chain matrix (#312/#313), Phase 3 the companion-tour fixes (#316/#317), Phase 4 the privacy/account-lifecycle review and cleanup hardening (#319–#321, integrated as #322).

### Testing and other work results

- Full gates on fe8bac0, run twice with identical results: `npm run check` 1,863/1,863; `npm run team:check:production` 8/8; `git diff --check` clean (raw logs in docs/beta5/yuen-lin/evidence/). A final re-run on the actual freeze commit is scheduled for 12/12.
- Targeted regressions: package budget (main 1,561.3 KiB / garden 1,541.3 KiB ≤ 1,800 KiB), garden-photo, garden-sill-navigation, garden-studio, expansion-foundation — 36/36.
- Device smoke (two sessions, Dec 10, 0.9.0 dev build — not the frozen experience version): 35/36 executed — 17 PASS, 9 PARTIAL, 9 pending, 1 joint check pending, no P0/P1. Session 1 (17:02–17:08, single account): login with the native privacy prompt, cloud-sill, saved record + diary editor with visibility, calendar/archive/review, campus places. Session 2 (19:23–19:31, two accounts with 林予恩 and 黄俊涵): friend-code page + add friend + received applications (通过/拒绝) + friend management (解除/屏蔽 menu), companion invitation with the 2-hour deadline picker (今天 20:00 前), pending/accepted states on both devices, in-progress tour with per-node check-in and 结束, ended/expired history with per-node progress (我 1/3), place publishing with 撤回, photo studio with 3 dated captures and wall-mount entry, garden check-in with growth (Lv.1, 成长 18/30).
- Five-phase defect convergence: 15 findings — 12 fixed, 2 dispositioned by review, 1 visual observation deferred to device checks (chart below). Phase 5 additions will be appended after the pending retests close.
- Survey closure: the mid-term pain-point report was triaged into SP-01–05 with per-item disposition; the formal full report (due 12/11 18:00) will only confirm numbers.

【插图1】gate logs / defect convergence chart

### Scrum meeting photo

⟨TO-FILL — added after the December 12 rehearsal⟩

## 2. PM report

### Overall project progress

All five Beta phases are completing on schedule: Phase 1 froze v0.8.0 on 12/04; Phases 2–3 finished the record-chain and social/garden deep testing; Phase 4 covered cloud consistency, privacy compliance and device compatibility; Phase 5 closes the survey loop and freezes the release (12/11–12). The gate history stayed green on every phase baseline; the per-package budget guard introduced in Phase 1 (scripts/mini-program-package-budget.js) blocked no regression in Phases 2–5.

### Burn-up chart

⟨TO-FILL — burn-up by accepted work items across the five phases⟩

### Changes in project scope

Scope stayed inside the freeze rules: no core data-flow or save-format changes after 12/04. One planned growth was accepted before the freeze window closed — v0.9.0 (#309) added the garden wardrobe themes and sill interaction, re-checked by the Phase 3 device acceptance. Survey requests that required new features or platform approvals were not forced into the freeze: SP-01–03 go in as the planned low-risk tweaks, SP-04 is re-verified first, and the wishlist items (new mini-games, social plaza, export-format extensions) are deferred to the roadmap in the Release Notes known-limits list.

### Device smoke results (two sessions, Dec 10)

Session 1 (17:02–17:08, single account): login with the native privacy prompt, cloud-sill on Today, saved record + diary editor with visibility, calendar/archive/review, campus places, garden entry, wardrobe, games — 22 items with evidence.

Session 2 (19:23–19:31, two accounts with 林予恩 and 黄俊涵): friend code page + add friend + received applications (通过/拒绝) + friend management (解除/屏蔽 menu), companion invitation with the 2-hour deadline picker (今天 20:00 前), pending/accepted states on both devices, in-progress tour with per-node 打卡 buttons and 结束, ended/expired history with per-node progress (我 1/3), place publishing form + published place with 撤回, photo studio with 3 dated captures and wall-mount entry, garden check-in with growth (Lv.1, 成长 18/30).

Totals: **17 PASS, 9 PARTIAL, 9 pending, 1 joint check pending — no P0/P1 defect.** The 9 pending items (dew-shortage modal, weather-card tab, leave-guard capture, legacy-save injection, export/closure with a dedicated test account, etc.) need the frozen experience build — currently blocked by the WeChat trial-member quota (owner action) — and will be retested on 12/11–12.

【插图2】device evidence: `device-01-login-privacy-prompt.jpg` / `device-18-companion-in-progress.jpg` / `device-26-wardrobe-interaction.jpg` / `device-30-photo-strip-dates.jpg`

### Latest project demonstration

The 2.5-minute demonstration path was rehearsed on device and will be recorded as a 1080p backup video on 12/12 with the final frozen build: (1) Today page cloud-sill interaction → save-a-mood (self-only) → diary with four-tier visibility syncing the weather card; (2) friend-code copy → secondary page native back → two-person companion tour with the 2-hour deadline picker and live per-node progress; (3) origami garden room flipping, wardrobe 360° turn, dew-shortage modal, 3-2-1 countdown photo strip and the dated photo wall. Demo device, test account and the backup recording will be confirmed with Qizhen Cai (the presenter) on 12/12.

【插图3】rehearsal evidence

## 3. Known limits and priorities after the Beta

- Formal WeChat submission remains pending the privacy-guide and UGC configuration confirmations on the platform side; client-side review artifacts are in Blog 4 and the Release Notes draft (proposed tag: v0.9.1).
- 9 smoke items remain pending until the frozen experience build is distributable (WeChat trial-member quota — owner action); all PASS items will be retested on the frozen build.
- mood-workspace/index.js modular splitting (survey pain SP-03) and small-screen first-screen density tuning (SP-05, after device reproduction) are planned for the next iteration.
- Survey wishlist items (new mini-games, social plaza, export-format extensions) are deferred to the roadmap; the deferred visual observation in the defect ledger stays open until reproduced on devices.

Notes

- Device smoke was executed on a 0.9.0 dev build from the freeze candidate fe8bac0 (not the final frozen experience version); PASS items will be retested on the frozen build and the final numbers filled in the Release Notes on December 12.
- Device: iPhone, ⟨TO-FILL: model / iOS / WeChat version⟩. Diary/record text in the evidence is synthetic test content only.
- Hours are real task-based estimates recorded by each member; Yuen Lin's hours await his own confirmation.
