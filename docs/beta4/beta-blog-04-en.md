# Beta Blog #4: Privacy Boundaries and the Account Lifecycle

## Opening

Beta 4 added no new pages. Instead, we walked the same three boundaries once more: what content may leave through sharing or export, which entrances must close after account deletion, and what happens to other people's data and public material during cleanup. Xiang Yu covered sharing, export and paused places; Jiawei Fang covered deletion, cleanup and isolation. Both of us only report results that can be reproduced locally, and list device and cloud checks separately.

## 1. Sharing, Export and Paused Places (Xiang Yu)

### Sharing must not carry private content

Every share from the review calendar, a single record, monthly or yearly reviews, task history, the account-and-data page, the profile page, the friends/messages/settings section under “Me”, and the campus personal view first goes through `prepareSharedPage`. When `fromShare=page` hits a private page, the share is reduced to a single page: the card shows only the sentence “Please view personal records from Review or Me.” and no longer renders lists, journal text or account information. On the parameter side we do not rely on remembering to delete things: `shareQuery` writes only `fromShare=page` plus the four whitelisted date, month, days and view keys, while `parseShareReturn` accepts only those keys and drops repeated, over-long or unknown parameters. Friend invite codes, messages, recovery codes and journal text never appear in share parameters. Share targets that need a login go to the login page first and return to the original page afterwards, with the return path rebuilt from the whitelist.

### When copying a friend code fails, do not pretend it worked

If the clipboard purpose has not been declared in the WeChat console, `setClipboardData` returns errno 112 (or reports “not declared in the privacy agreement”). The UI then neither prompts for authorization nor retries in a loop; it shows “WeChat privacy guide is temporarily unavailable. Long-press the friend code to copy.” and long-press copying still works. Authorization waits at most 60 seconds, the write at most 8 seconds and the privacy-setting query 4 seconds; any timeout falls back to the long-press hint instead of a stuck blank screen. A refused authorization is retried once only, so prompts cannot loop, and if the write succeeds after the 8-second timeout the UI still does not claim “Copied” — `copyCodeStatus` and the toast share one source of truth. Repository unit tests cover refusal, late success, errno 112 and the 8-second timeout.

### Export, paused places and package size

Export still follows a fixed whitelist: weather records (journals), favorite places, task history, preferences, monthly decorations and place check-ins. A synthetic account produced 2 weather records, 3 favorites, 2 task-history rows, 3 check-ins and 1 monthly decoration; the JSON sample is 2,875 bytes and the Markdown sample 1,834 bytes, and the two files agree item by item. A key and value scan found zero hits for passwords, password hashes, recovery codes, raw OpenIDs, tokens or other people's journal text; the samples contain only the `SIMULATED_C2XY` synthetic accounts and masked record IDs.

Claim and isolation are covered by 64 access cases: account B reading account A's job gets `FORBIDDEN`; after A is disabled, export request, status and download all return `ACCOUNT_DISABLED`; an old receipt becomes invalid after a source change or expiry; a re-registered account is refused with its old scope; multiple accounts, wrong job IDs and already-invalidated receipts all follow the same policy.

A paused place has four states: open, `closed` (disabled in the console or `openState==='closed'`), `expired` (verification expired or `validUntil` before today) and `unknown` (invalid date). A paused place shows “Check-in paused”; creating an activity that contains one returns “An action in this trip has a place with check-in paused. Please choose again.”, and checking in inside that activity returns “This place currently has check-in paused.” History and receipts recorded before the pause remain readable.

Package size is measured by the source guard: for 0.8.0 the main package is 1,638.7 KiB (91.0%) and the garden subpackage 1,282.7 KiB (71.3%); for 0.9.0 they are 1,561.1 KiB (86.7%) and 1,541.3 KiB (85.6%), all under the 1,800 KiB limit. Fonts ship as data URIs, GSAP lives in `garden/vendor`, and non-vendor sources contain no `http(s)://` URLs.

## 2. After Account Closure, Private Entrances Close First (Jiawei)

After an account is closed, the service marks it `disabled` first, and private reads and writes must pass the account gate. With synthetic accounts we called nine entrances one by one — session, preference read, journal read, my tasks, task history, export request, export status, export download and task-state transition — and all returned `ACCOUNT_DISABLED`; reading preferences does not fall back to defaults. Public task suggestions remain readable, because they carry no private state and are not account data.

One field is easy to misread: `account.close` returns `sessionRevoked=false` and `sessionRevocation=not_implemented`. That does not mean an old session can still read private data. Private entrances are rejected by the server-side account gate first; in the re-registration cases, journal reads, journal writes and another close with the old scope all return `UNAUTHENTICATED`. The client session was not actively revoked, and server-side refusal is a separate matter.

## 3. Cleanup Only Touches A, Not B or Public Data (Jiawei)

The cleanup task deletes private rows by `ownerId`, never guessing from the “currently logged-in account”. After A is closed and the task reaches `completed`, every private collection of A is empty, every collection of B keeps one row, and B's account is still `active`; A is still refused with `ACCOUNT_DISABLED`, and B can still read its own preferences.

Public material never enters personal cleanup: task templates, places and support resources keep the same counts before and after cleanup, and public suggestions stay readable after A is closed. A cleanup receipt is bound only to the task that issued it: a wrong task, a forged receipt, or B querying A's task without a token all get `FORBIDDEN`. If the close submission fails, the account stays `active` with no orphan task; repeated closes reuse the same task, and cleanup is idempotent.

## 4. Re-registration: Old Data Does Not Follow (Jiawei)

After A is closed it can explicitly re-register, but the new account receives a new scope, and journals, preferences, nickname and calendar all start empty. Downloading an old export returns `FORBIDDEN`; private requests with the old scope return `UNAUTHENTICATED`; and an old cleanup task that runs to completion does not delete content the new account wrote later. Even if an old journal document is restored to the database, it does not attach to the new owner's export. Calling re-registration with A's old scope from B is rejected with `CONFLICT`, preventing cross-account takeover.

## 5. What Is Not Finished Yet (Joint)

What can be proven locally ends here: the 43/43 covers only synthetic accounts, the offline SDK and repository tests. Device and real-cloud verification still need two separate tracks.

On devices, Group 5 (Yuen Lin / Linghan Chen) walks “share → clipboard refusal → section-page return → disabled first screen → account switching → weak-network retry” and records device model, WeChat version and build number. Xiang Yu adds share-card appearance, the errno 112 fallback and the paused-place UI; Jiawei adds the disabled first screen, sign-out/account switching and weak-network retry.

On the cloud side, the owner runs “close → cleanup progress → old export download → new-account write” in the target environment, then adds multi-instance concurrency, trigger retries, and the SEC-04/05 collection permissions, log sampling and WeChat console 0 errors / 0 404s. Xiang Yu's CLD-03 export claim and Jiawei's CLD-04 close/cleanup are both judged by real job IDs and receipts.

Package size and performance also need separate work: the source guard only proves the main package and garden subpackage are under 1,800 KiB; the developer-tool dependency analysis and frame rate/safe area on at least two devices are still recorded by Jiawei, and source numbers cannot replace trial-build size.

External results are written back to Xiang Yu's handoff and Jiawei's CLD-04 document; before that, nothing is described as “cloud verified”. CLD-04 is finally co-signed by Jiawei and the owner, and the local 43/43 is only a regression baseline, not release acceptance.

## 6. Materials

- Xiang Yu: `docs/alpha/xiang-yu/beta4-20261208/` ([PR #319](https://github.com/HX-Jan/MoodSky/pull/319))
- Jiawei Fang: `docs/alpha/jiawei-fang/beta4-20261208/` ([PR #320](https://github.com/HX-Jan/MoodSky/pull/320))
- Privacy rules: `docs/privacy-development-rules.md`
- Baseline: `73508e7` (0.9.0), compared with `v0.8.0`

## Authors

- Xiang Yu: Section 1
- Jiawei Fang: Sections 2–4
