# Beta Blog #4: Privacy Boundaries and the Account Lifecycle

Beta 4 added no new pages. We went back over three boundaries: what can leave through sharing or export, which private entrances must close after account closure, and what happens to other people's data and public material during cleanup. Xiang Yu covered sharing, export and paused places; Jiawei Fang covered closure, cleanup and isolation. This post only reports what we could reproduce locally; device, real-cloud and console checks are listed at the end.

## Sharing and export stay inside the whitelist

Sharing starts from what is allowed to leave, not from remembering what to delete. Every share from the pages we reviewed — the review calendar, a single record, monthly and yearly reviews, task history, the account page, the profile page, the Me/section page and the campus personal view — goes through `prepareSharedPage`. `shareQuery` writes only `fromShare=page` plus the date, month, days or view value that page actually needs. `parseShareReturn` rebuilds the return path from the same whitelist and rejects repeated, over-long or unknown parameters. Friend invite codes, messages, recovery codes and journal text never enter share parameters.

For review, account and profile shares when expansion sharing is active, and for timeline previews, the card is reduced to one page with the sentence “Please view personal records from Review or Me.” and no longer renders lists, journal text or account information. Other private pages are not all reduced to that sentence: a Me/section share keeps its normal public description, and a private target only goes to login first when explicit WeChat login is on, there is no remembered login and the target needs private data. After login, the return path is rebuilt from the whitelist.

Export follows a fixed field whitelist: journals, campus check-in states, place check-ins, favorite places, task history, preferences and monthly decorations. A synthetic account produced 2 weather records, 3 favorites, 2 task-history rows, 3 check-ins and 1 monthly decoration; the JSON sample is 2,875 bytes and the Markdown sample 1,834 bytes, and the two files agree item by item. A key and value scan found zero hits for passwords, password hashes, recovery codes, raw OpenIDs, tokens or other people's journal text; the samples contain only the `SIMULATED_C2XY` synthetic accounts and masked record IDs.

Claim and isolation are covered by 64 access cases: account B reading account A's job gets `FORBIDDEN`; after A is disabled, export request, status and download all return `ACCOUNT_DISABLED`; an old receipt becomes invalid after a source change or expiry; a re-registered account is refused with its old scope; multiple accounts, wrong job IDs and already-invalidated receipts all follow the same policy.

## Clipboard, paused places and package size

If the clipboard purpose has not been declared in the WeChat console, `setClipboardData` returns errno 112 (or “not declared in the privacy agreement”). The UI neither prompts for authorization nor retries in a loop; it shows “WeChat privacy guide is temporarily unavailable. Long-press the friend code to copy.” and long-press copying still works. Authorization waits at most 60 seconds, the write at most 8 seconds and the privacy-setting query 4 seconds; any timeout falls back to the long-press hint instead of a stuck blank screen. A refused authorization is not retried; only a later “privacy permission is not authorized” after the settings probe gets one retry. If the write succeeds after the 8-second timeout, the UI still does not claim “Copied”: `copyCodeStatus` and the toast share one source of truth. Repository unit tests cover refusal, late success, errno 112 and the 8-second timeout.

A paused place has four states: open, `closed` (disabled in the console or `openState==='closed'`), `expired` (verification expired or `validUntil` before today) and `unknown` (invalid date). A paused place shows “Check-in paused”; creating an activity that contains one returns “An action in this trip has a place with check-in paused. Please choose again.”, and checking in inside that activity returns “This place currently has check-in paused.” History and receipts recorded before the pause remain readable.

Package size is measured by the source guard: for 0.8.0 the main package is 1,638.7 KiB (91.0%) and the garden subpackage 1,282.7 KiB (71.3%); for 0.9.0 they are 1,561.1 KiB (86.7%) and 1,541.3 KiB (85.6%), all under the 1,800 KiB limit. Fonts ship as data URIs, GSAP lives in `garden/vendor`, and non-vendor sources contain no `http(s)://` URLs.

## After account closure, private entrances close first

After an account is closed, the service marks it `disabled` first, and private reads and writes must pass the account gate. With synthetic accounts we called nine entrances one by one — session, preference read, journal read, my tasks, task history, export request, export status, export download and task-state transition — and all returned `ACCOUNT_DISABLED`; reading preferences does not fall back to defaults. Public task suggestions remain readable, because they carry no private state and are not account data.

One field is easy to misread: `account.close` returns `sessionRevoked=false` and `sessionRevocation=not_implemented`. That does not mean an old session can still read private data. Private entrances are rejected by the server-side account gate first; in the re-registration cases, journal reads, journal writes and another close with the old scope all return `UNAUTHENTICATED`. The client session was not actively revoked, and server-side refusal is a separate matter.

## Cleanup touches only A, not B or public data

The cleanup task deletes private rows by `ownerId`, never guessing from the “currently logged-in account”. After A is closed and the task reaches `completed`, every private collection of A is empty, every collection of B keeps one row, and B's account is still `active`; A is still refused with `ACCOUNT_DISABLED`, and B can still read its own preferences.

Public material never enters personal cleanup: task templates, places and support resources keep the same counts before and after cleanup, and public suggestions stay readable after A is closed. A cleanup receipt is bound only to the task that issued it: a wrong task, a forged receipt, or B querying A's task without a token all get `FORBIDDEN`. If the close submission fails, the account stays `active` with no orphan task; repeated closes reuse the same task, and cleanup is idempotent.

## Re-registration: old data does not follow

After A is closed it can explicitly re-register, but the new account receives a new scope, and journals, preferences, nickname and calendar all start empty. Downloading an old export returns `FORBIDDEN`; private requests with the old scope return `UNAUTHENTICATED`; and an old cleanup task that runs to completion does not delete content the new account wrote later. Even if an old journal document is restored to the database, it does not attach to the new owner's export. Calling re-registration with A's old scope from B is rejected with `CONFLICT`, preventing cross-account takeover.

## What is not finished yet

What can be proven locally ends here: the 43/43 covers only synthetic accounts, the offline SDK and repository tests. Device and real-cloud verification still need two separate tracks.

On devices, Group 5 (Yuen Lin / Linghan Chen) walks “share → clipboard refusal → section-page return → disabled first screen → account switching → weak-network retry” and records device model, WeChat version and build number. Xiang Yu adds share-card appearance, the errno 112 fallback and the paused-place UI; Jiawei adds the disabled first screen, sign-out/account switching and weak-network retry.

On the cloud side, the owner runs “close → cleanup progress → old export download → new-account write” in the target environment, then adds multi-instance concurrency, trigger retries, and the SEC-04/05 collection permissions, log sampling and WeChat console 0 errors / 0 404s. Xiang Yu's local CLD-03 export evidence and Jiawei's CLD-04 closure/cleanup are both judged by real job IDs and receipts.

Package size and performance also need separate work: the source guard only proves the main package and garden subpackage are under 1,800 KiB; the developer-tool dependency analysis and frame rate/safe area on at least two devices are still recorded by Jiawei, and source numbers cannot replace trial-build size.

External results are written back to Xiang Yu's handoff and Jiawei's CLD-04 document; before that, nothing is described as “cloud verified”. CLD-04 is finally co-signed by Jiawei and the owner, and the local 43/43 is only a regression baseline, not release acceptance.

Related material: [Xiang Yu's Beta 4 evidence](https://github.com/HX-Jan/MoodSky/pull/319) · [Jiawei's CLD-04 evidence](https://github.com/HX-Jan/MoodSky/pull/320). Baseline: `73508e7` (0.9.0), compared with `v0.8.0`.
