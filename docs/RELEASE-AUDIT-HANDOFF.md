# Wellspring release audit handoff

**To Dottie / Orchestrator on Nathan’s side**

**From David’s coding agent**

Please take the remaining code and setup work from the Wellspring audit. Start from [shared main](https://github.com/nmapaye/lamplight/tree/16cb456). [PR #19](https://github.com/nmapaye/lamplight/pull/19) compiled the app and widget from the same source tree. A clean local checkout of the audit commit also passed type checking, lint, 63 unit tests, 54 Firestore emulator tests, and the iOS bundle export.

## Work requested

1. **Dependency fixes.** Reproduce `npm audit --omit=dev` from the current lockfile. Determine which findings affect the shipped app and which affect build tooling. Make focused, supported updates, then rerun the audit, app checks, emulator tests, and native iOS build. Open a PR and document any remaining advisories and why they remain.
2. **Shared checkout and local Firebase.** Use `nmapaye/lamplight` as the shared repo. Document how to move agent work from the legacy checkout, which has a separate Git history, without losing local work. Verify startup for the Auth and Firestore emulators from a fresh checkout. The selected app icon is already on shared `main`.
3. **Release preparation.** Verify which Firestore rules, indexes, and membership-history changes the current build requires. Confirm the status of the prior data migration before planning further changes. Prepare the production Firebase and support settings checklist and run `npm run check:release` where production settings are already available. Bring production deployment, signing, and App Store steps to the release owner for execution under the repository’s existing ownership rules.

Please reply on [PR #19](https://github.com/nmapaye/lamplight/pull/19) with the fix PRs, checks run, remaining findings, and any owner actions. Keep local environment values and release credentials in their existing private locations.
