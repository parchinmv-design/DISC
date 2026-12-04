# Settings server review fix

Completed October 27, 2026.

## Confirmed finding

`PATCH /api/me/profile` trimmed an unchanged legacy username before comparing it with the stored name. Submitting `" legacy-user "` together with a bio returned `403` during the initial 30 days, or silently renamed the account and consumed its cooldown once eligible.

## Changes

- The route preserves the raw username string until `AccountService.updateProfile` compares it with the stored name.
- An exact unchanged name keeps its existing value and rename timestamp. Requested new names still use the existing trim, nonempty, 3–30 character validation before cooldown and uniqueness checks.
- The account store's atomic rename guard and cooldown calculation from registration or the last successful change remain unchanged.
- Added actual HTTP regressions before and at the initial deadline, plus guards for invalid and duplicate names, a normalized eligible rename from a legacy name, and the next exact 30-day boundary.

## Verification

- RED: the two unchanged legacy-name regressions failed on the original implementation (`403` before the deadline; trimmed username at the deadline).
- GREEN: all three new cases passed after the fix.
- `node --import tsx --test server/test/settings.test.ts`: 12 passed.
- `npm run typecheck -w server`: passed.
- Prettier applied to the three touched server files; all were already formatted.
- Self-review: new-name validation occurs before mutation, failed validation and duplicate-name requests do not save the bio or consume cooldown, and unchanged legacy submissions do not alter rename eligibility.

Only `server/src/me.ts`, `server/src/accounts.ts`, `server/test/settings.test.ts`, and this report were edited for this fix. Full server validation is left to the parent task's final validation pass.
