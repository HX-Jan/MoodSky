# Beta Blog #2 | 0.8.0 Main-Link Field Test: Four-Tier Permissions, Cloud Sill & Native Back

&gt; Authors: Zhifeng Dai (Member B, black-box / real-device / case matrix) + Yifan Ji (Member A, source review / automation / minor fixes) | Baseline 0.8.0 @ a87de20 (tag v0.8.0) | Status: both members complete, pending Xiang Hong's review and archiving

## What we test this phase

Beta Phase 2 focuses on the **core journaling main link**. 0.8.0 landed three changes at once:

| PR   | Topic                                             | Key change                                                                                                                                            |
| ---- | ------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------- |
| #303 | Journal-weather-card four-tier permission linkage | The "Who can see" option in the journal editor expanded from two tiers to four (only me / all friends / selected friends / selected friends excluded) |
| #305 | Today-page cloud-sill re-entry guard              | `navigateOnce` lock added to the sill's four shortcuts — rapid double-taps no longer open duplicate pages                                             |
| #307 | Native back for the journal second-level page     | Custom back button removed; unified on WeChat's native back arrow                                                                                     |

Before testing, prepare three mutually-friended accounts (A / B / C) — otherwise the four "Who can see" tiers simply cannot be fully covered. This phase I ran the full closed loop on a real account **Dzzz (ID 88888888, 3 friends: Qha / Elio / 西红柿不炒鸡蛋)** in the WeChat DevTools simulator.

Member A (Yifan Ji) owns source and fault-tolerance review; I (Member B) walk the whole link case by case across demo, cloud, and real-device modes — 12 cases in total (REC-01 ~ REC-12), 38 rows in the matrix.

## How we test without missing anything

I kept two rules established in the Alpha phase:

1. **Expectations before execution** — the `expected` column of the case matrix is written from requirements before any page is touched; after the run we only fill in `actual` and `match`, preventing "write the expectation after seeing the result."
2. **Layered labels, no faking** — anything passing in demo/simulator is marked PASS; anything that genuinely requires the three cloud accounts or a physical phone is honestly marked `PENDING-CLOUD` / `PENDING-NATIVE`. Nothing unexecuted is ever filled in as passed.

Full matrix: `docs/beta2/zhifeng-dai/rec-matrix.csv`; every row carries an evidence reference (file/line or screenshot filename).

## Coverage at a glance

| Case range                   | Total  | PASS   | PENDING-CLOUD | PENDING-NATIVE | PARTIAL |
| ---------------------------- | ------ | ------ | ------------- | -------------- | ------- |
| REC-01 Save mood             | 1      | 1      | 0             | 0              | 0       |
| REC-02 Journal main link     | 3      | 2      | 1             | 0              | 0       |
| REC-03 Four-tier permissions | 8      | 7      | 1             | 0              | 0       |
| REC-04 Edit linkage          | 3      | 2      | 1             | 0              | 0       |
| REC-05 History & backfill    | 3      | 2      | 1             | 0              | 0       |
| REC-06 Delete & retract      | 2      | 1      | 1             | 0              | 0       |
| REC-07 Friend lookup         | 2      | 1      | 1             | 0              | 0       |
| REC-08 Review calendar       | 3      | 2      | 0             | 1              | 0       |
| REC-09 Tag management        | 3      | 3      | 0             | 0              | 0       |
| REC-10 Boundary input        | 3      | 3      | 0             | 0              | 0       |
| REC-11 Cloud sill            | 4      | 3      | 0             | 1              | 0       |
| REC-12 Second-level back     | 3      | 2      | 0             | 0              | 1       |
| **Total**                    | **38** | **29** | **6**         | **2**          | **1**   |

&gt; 29 rows pass on real device / demo; 9 rows remain pending on B/C accounts, a physical phone, or a supplementary branch — this is the phase's true coverage, not 100%.

## What we actually saw

- **Saving a mood no longer says "stamp it"**: the save copy on the Today page is unified to "Save mood", explicitly labeled "only visible to me", and does not auto-generate a friend-visible weather card.
- **Four tiers, no body leakage**: the card surface exposes only weather, date and check-in place; body text and tags always stay in one's own review. With no friends, picking "selected friends" tiers surfaces an "Add friends" entry that correctly navigates to `pages/me/section/index?section=friends&add=1`.
- **Cloud-sill draft survives**: after petting the cloud's head/cheek/belly/feet in close-up and tapping "back to the sill", the date and unsaved weather draft stay intact; all four shortcuts carry correct parameters (wardrobe includes `from=sill&room=wardrobe`); rapidly double-tapping "Write a few lines" does not open two pages (the #305 re-entry guard works).
- **Pure native back on second-level pages**: Friends / Messages / Tag-management pages have no redundant custom back button — no overlap, no absence.

**Today page, full real-device view:**

![Today page full layout](https://github.com/HX-Jan/MoodSky/raw/docs/beta2-zhifeng-dai-deliverables/docs/beta2/zhifeng-dai/evidence/today-page-full.jpg)

&gt; Today page: cloud-sill five entries (pet the cloud / flip calendar / write a few lines / change outfit / enter the hut), seven weather options (incl. custom), "Save mood · only visible to me" label, journal entry, today's record list.

## Two cards created, two cards closed

| Card       | Symptom                                                                                                                  | Disposition                                                                                              |
| ---------- | ------------------------------------------------------------------------------------------------------------------------ | -------------------------------------------------------------------------------------------------------- |
| BETA-P2-01 | Tapping any of the four sill entries while logged out "does nothing"                                                     | PR #311 adds toast "Log in to use the cloud sill"; regression passed on my side                          |
| BETA-P2-02 | After saving a journal and returning immediately, the "leaving will lose your draft" confirm dialog occasionally lingers | PR #311 adds a retry to the leave-guard release failure; I ran it three times consecutively — no residue |
| BETA-P2-03 | "The record page has no login-redirect entry"                                                                            | Re-reviewed: login happens before entering the record page; not a defect — closed                        |
| BETA-P2-04 | "Today page bottom is covered by the capsule TabBar"                                                                     | Bottom reserves 196rpx + safe area &gt; the capsule's ~132rpx — no overlap — closed                      |

No P0/P1 blockers this phase — exactly what Feature-Freeze black-box testing is for: the main link holds, and flaws get caught and fixed in time.

---

## Member A's View: Source Review and 1,844 Automated Tests as the Safety Net

&gt; By Yifan Ji (Member A: source review / automation / minor fixes) | Cross-referenced one-to-one with the black-box conclusions above

### How the two minor fixes slipped in: root-cause analysis

- **BETA-P2-01 (silent sill for guests)**: the five-state guards in `openSillShortcut` (busy / inputLocked / isGuest / hidden / detached) were in fact active at the call sites all along. The problem was the isGuest branch — it intercepted and then `return`ed with zero feedback. The guard logic wasn't wrong; **what was missing was user feedback after interception** — a classic "defense written in full, guidance forgotten" case. Fix: both `onSillRoom` interception branches now show the toast "Log in to use the cloud sill". Copy-only, zero risk.
- **BETA-P2-02 (lingering back dialog)**: in `leave-guard.js`, once `disableAlertBeforeUnload` fails, the `cleanupNeeded` flag stays set, but the next `syncLeaveGuard` early-returns because the message is already empty — **the release is never retried**. A state-machine flaw of "failure is terminal". Fix: the fail branch sets `_leaveGuardNeedsSync = true` so the next sync retries the release. A three-line change; fault-tolerance semantics unchanged.

### Formal conclusions of the four review tracks

| Track                                 | Scope                                                     | Conclusion                                                                                                                                                                                                                                                                                          |
| ------------------------------------- | --------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Sill navigation & draft consistency   | sill-navigation / cloud-sill / today / mood-workspace     | Pass. All five guards present; the draft double-gate (`_recordChangedDate` triggers a reload only on confirmed change + `refreshIfClean()`) and the stageRecordDraft/takeRecordDraft staging loop hold — drafts survive returning from close-up                                                     |
| Leave protection                      | leave-guard / mood-workspace / custom-tab-bar             | Pass (incl. this phase's P2-02 fix). Dirty computation covers all four permission tiers + selected friends; back-button interception is sequence-guarded against late callbacks; tab switches carry no guard, but the record page renders no capsule and tab pages aren't destroyed — no draft loss |
| Weak-network retry & data consistency | outbox / workspace-client                                 | Pass. Retries reuse the original requestId+payload (different content under the same scope is a CONFLICT); the draft is cleared only after confirmed success; staged drafts are session-bound and cannot cross accounts; failure messages are fully in Chinese                                      |
| WXML/WXSS & second-level pages        | me/section / cloud-sill / tab-bar / record & today styles | Pass. Second-level pages use pure native back (no double back buttons); bottom reserves 196rpx + safe area &gt; the capsule's ~132rpx — no overlap; touch targets ≥44px                                                                                                                             |

Full review write-ups with code excerpts: `docs/beta2/yifan/01-04.md`.

### The automation landscape

All six stages of `npm run check` (lint / format / structure / docs / typecheck / test) are green — **1,844 tests, 0 failures**. Highlights:

- One new test this phase: `task outbox clear rejects a mismatched request and keeps the pending evidence` — filling the only branch of the outbox without a direct assertion (clearing with a request that differs from the staged one must be rejected, with evidence preserved).
- structure check: main package 1,638.8 KiB / garden 1,282.7 KiB — both within the 1,800 KiB budget.
- The two fixes add zero new test burden: P2-01 is a pure toast; P2-02 rides the existing leave-guard test matrix (all passing).

### Cross-validation with the black-box conclusions

- **Re-entry guard**: source-level `navigateOnce` lock released only on show + 160ms touch debounce in the component ↔ real-device "double-tapping Write-a-few-lines opens one page only" (REC-11) — consistent.
- **Leave protection**: guard + staging mechanism ↔ "save → back → re-enter with no lingering dialog" (REC-12 + P2-02 regression) — consistent.
- **Draft protection**: double-gate + staging loop ↔ "draft intact after petting the cloud and returning to the sill" (REC-11) — consistent.
- **Honest boundaries agree**: the PARTIAL row in Zhifeng's matrix — the "Add friends return-refresh" path — matches the source conclusion: the entry renders only when `wx:if="{{!friends.length}}"` (zero friends), so a zero-friend account is needed to trigger it, and the source confirms this branch has no staging protection (see handoff notes below).

### Code-side notes for Group 3

1. After PR #311 merges, main moves forward; if Group 3's cases touch today/record/me, re-run the affected paths against the new commit.
2. The "Add friends" link (appears only with zero friends): the source confirms `openAddFriend` uses `switchTab`, which destroys the record page, and **does not stageRecordDraft first** — a draft-loss risk. Prepare a zero-friend account to verify; if reproduced, fix by mirroring the `openDay` staging pattern — a low-risk minor fix.
3. B/C-perspective visibility checks (REC-02/03/04/06's counterpart views) require the three cloud accounts; local demo data cannot substitute.

---

## REC-01 Saving a mood: the full 0-to-1 loop

Today page → pick Sunny → tap "Save mood" → "Today's records" goes from 0 to 1; the 20:08 entry carries **no** weather-card badge (only visible to me, as expected). Key checks:

- After saving, the "Save mood" button returns to disabled state (prevents duplicate submit)
- The new list item's weather icon matches the selection (Sunny = sun)
- The item shows **no** "Weather card · xxx" badge below it (no card is published for a only-me save)

![Records go from 0 to 1 after saving](https://github.com/HX-Jan/MoodSky/raw/docs/beta2-zhifeng-dai-deliverables/docs/beta2/zhifeng-dai/evidence/REC01-saved-1-record.jpg)

&gt; REC-01: mood saved at 20:08, one record added, no weather-card badge (only visible to me).

## REC-02/03 Four-tier permissions: run end-to-end on a real device this phase

The most worrying item — four-tier permission linkage — I ran as a complete loop on a real account in the simulator, not by inferring from source:

1. **ALL_FRIENDS (visible to all friends)**: journal → "visible to all friends" → save → the 20:10 entry auto-labeled "Weather card · all friends".
2. **FRIENDS_INCLUDE (visible to selected friends)**: "visible to selected friends" → friend list expands (Qha / Elio / 西红柿不炒鸡蛋) → check Qha only → save → the 20:20 entry labeled "Weather card · selected friends".
3. **FRIENDS_EXCLUDE (hidden from selected friends)**: "hidden from selected friends" → hint "selected friends won't see this card" → check Qha → save → the 20:22 entry labeled "Weather card · hidden from selected friends".

Four records side by side (20:08 no card / 20:10 all friends / 20:20 selected / 20:22 excluded) — badges map strictly to tiers, and the card surface leaks no body text.

**Four-tier permissions, real-device records:**

![Journal page full layout](https://github.com/HX-Jan/MoodSky/raw/docs/beta2-zhifeng-dai-deliverables/docs/beta2/zhifeng-dai/evidence/REC02-write-journal-page.jpg)

&gt; REC-02: the journal page — seven weather options, ten tags (incl. custom), optional body text, and the "Who can see" permission row.

![Four-tier permission dialog](https://github.com/HX-Jan/MoodSky/raw/docs/beta2-zhifeng-dai-deliverables/docs/beta2/zhifeng-dai/evidence/REC03-audience-4-options.jpg)

&gt; Permission dialog: only me / all friends / selected friends / hidden from selected friends — all four tiers present.

![Selected friends: only Qha checked](https://github.com/HX-Jan/MoodSky/raw/docs/beta2-zhifeng-dai-deliverables/docs/beta2/zhifeng-dai/evidence/REC03-include-checked-qha-only.jpg)

&gt; FRIENDS_INCLUDE: friend list expanded, only Qha checked.

![Excluded friends: Qha checked](https://github.com/HX-Jan/MoodSky/raw/docs/beta2-zhifeng-dai-deliverables/docs/beta2/zhifeng-dai/evidence/REC03-exclude-qha-checked-ready.jpg)

&gt; FRIENDS_EXCLUDE: hint "selected friends won't see this card", Qha checked.

![Four weather cards with different permissions, side by side](https://github.com/HX-Jan/MoodSky/raw/docs/beta2-zhifeng-dai-deliverables/docs/beta2/zhifeng-dai/evidence/REC03-all-4-audience-cards-saved.jpg)

&gt; Four records compared: from bottom to top — "Weather card · hidden from selected friends", "Weather card · selected friends (Qha only)", "Weather card · all friends", and "no card (only-me mood save)" — badges map strictly to tiers.

## REC-04 Edit linkage: permission retraction + weather sync

The four tiers aren't the end. On the same real device I also cleared the items previously marked "pending-cloud/real-device" — editing, deletion, and second-level back:

### Change permission → card badge retracts in real time

Open the "selected friends (Qha only)" journal for editing, change permission to "only me", save. In the list, the 20:20 entry's badge **retracts in real time from "Weather card · selected friends" to "Weather card · only me"**, and the friend-checkbox list collapses. This is the real-device proof of "turn a published journal back to only-me → its weather card retracts automatically".

![Edit permission: selected friends → only me](https://github.com/HX-Jan/MoodSky/raw/docs/beta2-zhifeng-dai-deliverables/docs/beta2/zhifeng-dai/evidence/REC04-audience-changed-to-self.jpg)

&gt; Editor: the permission row changes from "selected friends ›" to "only me ›"; the friend-checkbox list collapses.

### Change weather → card weather syncs, permission untouched

Then open the 20:20 journal's editor, change weather from Sunny to Cloudy → save. The list updates in real time: the icon turns from sun to cloud, the title "晴天"→"多云", the edit-button copy becomes "edit the cloudy journal" — while the badge stays "only me". **Changing the weather only touches the card's weather, never the permission tier.**

![Edit weather: sunny → cloudy](https://github.com/HX-Jan/MoodSky/raw/docs/beta2-zhifeng-dai-deliverables/docs/beta2/zhifeng-dai/evidence/REC04-weather-synced-cloudy.jpg)

&gt; REC-04 weather sync: the 20:20 entry's icon changes from sun to cloud, title "晴天"→"多云", edit-button copy updates accordingly, while the "only me" badge stays unchanged.

## REC-06 Delete & retract: the card disappears with the journal

Delete the 20:22 "hidden from selected friends" journal — a confirm dialog first: "Delete this journal? **Its linked weather card will also be deleted.**" → after confirmation the entry and its badge vanish from the list (4→3). Deletion and card invalidation are strongly bound; no orphan cards.

![Delete confirm dialog](https://github.com/HX-Jan/MoodSky/raw/docs/beta2-zhifeng-dai-deliverables/docs/beta2/zhifeng-dai/evidence/REC06-delete-confirm-dialog.jpg)

> REC-06 delete & retract: the dialog explicitly says "Delete this journal? **Its linked weather card will also be deleted.**"

![After deletion: 20:22 entry gone, list 4 → 3](https://github.com/HX-Jan/MoodSky/raw/docs/beta2-zhifeng-dai-deliverables/docs/beta2/zhifeng-dai/evidence/REC06-deleted-record-gone.jpg)

> Post-delete evidence: the 20:22 "hidden from selected friends" entry and its badge are gone; list count 4 → 3; no orphan card remains.

## REC-12 Second-level native back: seamless in and out

From "Me", tap into the "My Friends" second-level page (the native back arrow ‹ visible at top; invite code / add-friend / 3-friend list all expand normally), then tap the back arrow to return to "Me" seamlessly — no double back buttons, no lingering guard dialog.

![My Friends second-level page (with native back arrow)](https://github.com/HX-Jan/MoodSky/raw/docs/beta2-zhifeng-dai-deliverables/docs/beta2/zhifeng-dai/evidence/REC12-friends-page-enter.jpg)

> REC-12 second-level in/out: the "My Friends" page shows the native back arrow (‹) at top; invite code / add-friend / 3-friend list expand normally.

![Native back: returned to "Me" page, no lingering dialog](https://github.com/HX-Jan/MoodSky/raw/docs/beta2-zhifeng-dai-deliverables/docs/beta2/zhifeng-dai/evidence/REC12-native-return-back.jpg)

> Post-return: tapping the native back arrow drops us cleanly onto the "Me" page — no double back buttons, no leftover leave-guard confirm dialog.

### A source-level finding worth noting: the "Add friends" entry is not always rendered

When picking "visible to selected friends" while writing a journal, I expected an "Add friends" entry (the execution plan says so). On the real device, the friend-checkbox list expanded normally but no entry appeared. Checking the source — [mood-workspace/index.wxml:178](miniprogram/components/mood-workspace/index.wxml#L177-L181) — revealed why:

```xml
<button wx:if="{{!friends.length}}" bindtap="openAddFriend" class="workspace-audience-empty-hint">
  去添加好友 ›
</button>
```

The entry is gated behind `wx:if="{{!friends.length}}"` — it only renders when the account has **zero** friends. My test account Dzzz already has three friends (Qha / Elio / 西红柿不炒鸡蛋), so the entry is correctly hidden. This is not a bug; it is the expected behavior with a non-zero friend count.

![Friend picker expanded with 3 friends; no "Add friends" entry rendered](https://github.com/HX-Jan/MoodSky/raw/docs/beta2-zhifeng-dai-deliverables/docs/beta2/zhifeng-dai/evidence/REC12-friend-picker-open-no-add-entry.jpg)

> With 3 friends on file, the picker expands normally but the "去添加好友 ›" hint is correctly hidden — matches the `wx:if="{{!friends.length}}"` gate.

This means the "Add friends return-refresh" sub-row of REC-12 stays **PARTIAL** on my side: to trigger the entry, a zero-friend account is required. Member A's source review confirms this branch also lacks staging protection (see Group 3 handoff above) — Group 3 can pick it up with a fresh zero-friend account.

---

## Honest boundaries — what we did NOT cover this phase

To keep the matrix truthful, these rows remain open:

- **B/C-perspective visibility** (REC-02/03/04/06 counterpart views): the four-tier logic was only verified from Account A's save-and-see side. We have not logged in as Qha / Elio to confirm "B sees the all-friends card but C's excluded card is hidden" — that requires two more cloud accounts online at once.
- **Physical-phone first screen** (REC-08 cross-month pull-down, REC-11 small-screen sill): simulator window size does not reproduce the device viewport; these rows stay `PENDING-NATIVE` until a real device run.
- **"Add friends" return-refresh** (REC-12 PARTIAL): needs a zero-friend account to trigger the entry.

We are not going to inflate these to PASS. Group 3 (Junhan / Qinghan) picks them up next phase.

---

## Authors and next steps

- **Zhifeng Dai (Member B)** — black-box / real-device / case matrix / this blog's B-side.
- **Yifan Ji (Member A)** — source review / automation / minor fixes (PR #311).
- **Deliverables**:
  - Case matrix: `docs/beta2/zhifeng-dai/rec-matrix.csv`
  - Bug cards: `docs/beta2/zhifeng-dai/bug-cards.md`
  - This blog: `docs/beta2/zhifeng-dai/beta-blog-02.md`
  - Real-device evidence: `docs/beta2/zhifeng-dai/evidence/` (28 screenshots)
  - Source review write-ups: `docs/beta2/yifan/01-04.md`
  - PR #311 (minor fixes), PR #312 (this test deliverable)

Pending: Xiang Hong's review and archiving; Group 3 pick-up on the honest-boundary rows above.
