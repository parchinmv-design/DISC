# Client account settings implementation

Completed October 27, 2026. Scope: `client/**` plus this report. Existing dirty changes were retained. No server/shared changes, Git commits, package-version changes, external publication, browser automation or alternate browser surface were performed by this executor.

## Delivered behavior

- `/settings` uses profile, appearance and privacy sections, with sidebar navigation, a `Настройки профиля` action on the owner's profile and a return link. Russian labels follow the approved wording, including `Конфиденциальность`, `Сохранить изменения` and `Вернуть исходные настройки`.
- Registration sends email, username and password. Normal login sends email/password. An explicit legacy-account toggle switches login to username/password. Private email appears only in account settings, with a current-password form for legacy email binding. The auth/session token storage, verification and stale-session guards remain in place.
- `AppContext.user` is `AccountUser`; `updateUser` only replaces the matching current account. Profile saving updates that context. Bio is limited to 300 characters. Rename availability shows the server's exact next date/time in the viewer's locale, refreshes availability while the form is open, and handles `USERNAME_COOLDOWN` details. An unchanged legacy name is omitted using the raw equality comparison before normalization, preserving names containing surrounding whitespace when only the bio is edited.
- `ApiError` preserves optional server code and error details. Incorrect email-binding passwords (`401 INVALID_PASSWORD`) leave the verified session intact and permit retry; actual expired-session 401 responses still clear the matching session.
- Public profile metadata loads before section requests. `loadProfileSections` requests only permitted personal statistics, achievements/rank, reflexions and interlocutors, while the owner sees all sections. Hidden sections have explanatory states. Observations remain available. Reflexions link to their observations. Profile email is never rendered. Accepted/pending relationship state comes from `PublicProfile.relationship`, independently from interlocutor visibility, so hiding the interlocutor list does not remove the accepted-dialog action. Existing self-interlocutor dialog loading is unchanged.
- Privacy saves are explicit, use `{version,privacy}`, support all visibility flags and invitation permission, and validate a 1–50 daily limit. The quota message explains midnight UTC and separately displays the equivalent local reset time.

## Appearance and storage

- Six theme IDs are supported: sage, carmine, violet, sand, north and forest. Sage, sand and north are light; carmine, violet and forest are true dark palettes with `color-scheme: dark`. Display names include `Ночная сирень` and `Тёмный лес`. Sage retains the editorial green direction. Existing styles for the feed, reading, editor, profile, forms, authentication and dialogs now use semantic color roles.
- Font choices are author, Golos Text, Manrope, Onest, Montserrat, Noto Sans and Noto Serif. Author keeps Golos Text/Lora/Manrope, including the existing Lora italic. All font files are local; extra choices load their local stylesheet on first selection. The 16 Latin/Cyrillic WOFF2 assets total **450,680 bytes**, with seven upstream OFL licenses and acquisition provenance in `client/public/fonts/README.md`. Google font requests were removed.
- Integer controls use −100…100. Main text maps to .85…1.4, headings to .85…1.3, interface to .9…1.2, with zero exactly preserving the base multiplier. Main text covers reading, reflexions, messages and composition. Headings cover page and card headings. Interface scaling covers navigation, buttons and feed descriptions/metadata. Weight applies a relative ±200 delta to each base weight and clamps CSS weight to 300…700.
- `AppearanceProvider` applies theme/font/size tokens across the app and exposes live preview, rollback, reload and session-bound saving. Appearance settings include reading, reflexion, message and editable composition samples. Reset restores the shared appearance defaults as an unsaved preview; saving persists them. Leaving the section or route rolls the preview back to the latest saved appearance.
- Cache keys are `disc_appearance_v1:<userId>`. Only normalized appearance data is persisted. Logout/account changes clear the previous account's cache and reset the model. Account-generation checks reject late responses; version checks also reject an older settings read after a newer save in the same account. A cross-tab cache event updates the saved baseline and revalidates server settings while retaining an active local draft.
- Explicit saves use CAS `{version,appearance}` or `{version,privacy}`. Failure retains form values and preview. A settings conflict offers a clearly labelled reload that replaces the edited form only when the user chooses it. Reload failure retains the draft. A newer saved version rebases untouched fields while retaining all locally changed fields and showing an update status.

## Accessibility and responsive implementation

- Controls have visible labels, native radio/checkbox/range/number semantics, keyboard focus indicators, inline error/status messages and reduced-motion handling. Settings actions wrap; palette choices reflow to two columns; panels shrink; long content wraps; modal content scrolls within the viewport. Small-screen top navigation shows the current page and allows wrapping instead of squeezing the long desktop label. Service typography has a 12px floor. Interactive controls and the previously undersized request/chat/navigation actions have a 44px target floor.
- A mathematical test verifies ten important foreground/background combinations in each of the six palettes at **4.5:1 or better**. This covers primary and secondary text, accents/actions, sidebar text and error states; it does not replace rendered accessibility evaluation.

## Verification completed

- Behavioral tests were written first for normalization, asymmetric scale endpoints, relative weight, cache data/account isolation and preview rollback/stale-account rejection. The first run failed because the implementation did not exist, followed by a passing run after implementation.
- Additional same-account version-race regression was run red (`true !== false`) and then green after version rejection was implemented.
- Incorrect email-binding-password session regression was run red (session unexpectedly cleared) and then green after the narrow `INVALID_PASSWORD` exception was added. Existing expiry and cross-tab session regressions still pass.
- Added tests for permitted profile endpoint selection, default email/legacy auth payloads, CAS update shape/error details, every local WOFF2 artifact/reference, Latin/Cyrillic subset declarations, absence of external font URLs and palette contrast.
- `npm run test -w client`: **39 passing**, no failures.
- `npm run typecheck -w client`: passed.
- `npm run build -w client`: passed. Vite output approximately 93 KB CSS and 406 KB JavaScript before gzip (15.3 KB / 125 KB gzip).
- Static self-review checked semantic colors, size/weight coverage, stale-account paths, hidden-section requests, private-email placement, native form constraints, long text wrapping, responsive rules and local font reference integrity. Formatter run only on client implementation/test assets.

## Remaining validation for integration

**Browser QA was not performed.** The parent executor reported an explicit browser-tool policy rejection; no alternative surface, CDP, Playwright or other bypass was attempted. Actual rendered layout at 320–1920px, browser zoom 200%, keyboard traversal, focus behavior and font switching must therefore be treated as unverified visually.

The initial 39 tests did not include DOM components. The parent executor subsequently added five real StrictMode ReactDOM/JSDOM checks for save-failure preservation, preview rollback on route/section exit, conflict reload, independent appearance controls and stale-session commits. The follow-up below extends these tests. JSDOM does not navigate pages, execute page scripts or load external resources; these checks do not claim browser layout verification. Full client/server integration remains the parent executor's responsibility.

## Final integration review follow-up: two P2 findings

1. **Successful saves could be lost locally after form unmount.** The previous form awaited `api.updateSettings` and accepted its result only while that form remained alive. A completed save after route/section exit therefore left the provider baseline, cache and CAS version stale. Merely moving the old `commit` call outside that guard would also have rolled back a newer mounted preview.

   The provider now owns `saveSettings`: it captures the originating account ID and generation before the request, and validates both before accepting the successful response. Acceptance updates the saved appearance, server version, settings state and that account's appearance-only cache independently of the originating form's lifetime. It deliberately preserves the active draft. Form state updates remain guarded by `alive`. A newer provider version rebases each untouched form field and the CAS version, retaining every locally edited field and displaying a status. An actual racing CAS409 retains edited controls and permits retry after the earlier response rebases the version; explicit conflict reload remains available.

   Regression coverage includes completion after route exit without an extra GET, completion while an edited privacy form is mounted, completion while a newer appearance draft is mounted, untouched-field rebasing, rollback to the newly saved baseline, retry using the new version, CAS409 during the response race, a different current account, and switching away/back to the same ID with a different generation.

2. **Sidebar note hover text lost contrast in dark palettes.** The actual `.sidebar-note a:hover` rule used `--on-accent` against `--sidebar`, producing approximately 1.05:1, 1.07:1 and 1.19:1 in the three dark themes. It now uses `--sidebar-text`. The added regression reads that production selector's actual foreground token and resolves it against each dark palette's sidebar background, requiring at least 4.5:1, rather than testing only a hypothetical token pair.

### RED / GREEN evidence and scope

- Before the fix, the existing five DOM tests remained green. Three added behavioral regressions failed: route-exit baseline `sage !== violet`, section-transition baseline `sage !== violet`, and untouched appearance size `0 !== 40`. The actual selector contrast regression failed at **1.05:1**. The account-generation proof was also added to ensure the correction did not broaden acceptance to stale sessions.
- After the fix and the additional CAS409 race check: `npx tsx --test tests/settings-components.test.ts tests/themes.test.ts` from `client/` passed **12/12**: ten DOM tests and two theme tests. `npm run typecheck` from `client/` passed.
- The whole workspace suite/build was intentionally left to the parent executor's final integration run. No package, server, shared contract, database, running server session, browser surface or Git commit was changed by this follow-up.
