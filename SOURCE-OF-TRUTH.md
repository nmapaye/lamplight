# Wellspring source of truth

Start from [nmapaye/lamplight on main](https://github.com/nmapaye/lamplight/tree/main).
The Expo app, Firestore rules, website source and widget live under `application/`.

**Release HOLD.** The December 18 candidate is 1.0.0 (6) from
[bf1d383](https://github.com/nmapaye/lamplight/commit/bf1d38325e3592d8d1a6f2dd1df55f868a7e298e).
Changes merged after that commit require a new build before they can ship.
Check the live version and selected build in App Store Connect before submission.

Record the results of these release checks.

- Verify the exact release commit includes #19. With the owner, confirm the
  production Firebase project, required Firestore indexes and rules and any
  applicable migration and recovery procedures. Photos use Firestore.
- Verify signing and test the exact signed candidate on an iPhone. Save a check-in
  with three photos, reopen it and confirm all three load. Delete only a disposable
  Wellspring account. Keep the Apple ID intact. Record account deletion and
  Sign in with Apple token revocation separately.
- Verify the public privacy and support pages, reviewer access, privacy
  disclosures and content rights.

Nathan decides whether to lift the hold after these checks pass. Keep the
CocoaPods CDN investigation paused. This PR does not authorize website deployment,
upload or submission.

## Why this repository

At the December 16, 2026 inventory, GitHub's default branch and remote HEAD both pointed
to [4430464](https://github.com/nmapaye/lamplight/commit/4430464af566364f18929c5cb4074aa2d2295488).
All 20 pull requests targeted `main`. Its history includes the Wellspring redesign
and moderation (#5), separate photos (#8), Bible search (#10), review and deletion
fixes (#11 and #13), the migration test (#15), membership history and the app icon
(#19), and agent instructions (#20). The older checkout at `321f61d` lacks #19 and #20.
The [December 7 handoff](docs/HANDOFF.md) describes the earlier model.

## Preserved work

Keep these sources available for comparison. A squash creates a new commit ID.
Compare trees or patches before counting a branch's work as missing from main.

| Source at inventory | Disposition |
| --- | --- |
| `claude/app-store-ready` at `6a244ba` | The entire tree matches #5 at `8b2f6c0`, including the heads of #3 and #4 in its history. |
| `claude/factory-operator-rule` at `b558b2e` | The tree matches #20 at `4430464`. |
| Dependabot patch branch at `cac63e5` | The patch matches #12 at `321f61d`. Leave the older, closed #7 separate. |
| [#6](https://github.com/nmapaye/lamplight/pull/6) at `4d7e427` | Keep open for separate review. Its four-photo proposal differs from the three-photo, seven-day model on main. The Bible picker also overlaps #10. |
| [#18](https://github.com/nmapaye/lamplight/pull/18) at `6f96f72` | Open at inventory. This consolidation PR includes its friend search and Activity filters with corrections for hidden filters and ineligible selections. Review the changes here and avoid merging #18 separately. |
| `handoff/wellspring-release-audit` at `a618197` | Preserve as audit notes. It identifies shared main and lists outstanding work. |
| [Home landscape](archive/home-landscape/README.md) | Historical artwork and code retained by #19. |
| Local review fixes, release snapshot, other development worktrees and backups | Keep originals and backup refs in place. Source comparison and backup coverage remain incomplete. Keep the file inventory and any patches private. |

## Names and compatibility

Use **Wellspring** for the app, widget display name, site and product documentation.
Keep the existing App Store Connect record, its name **Wellspring: Read Together**
and the bundle ID **`com.nmapaye.lamplight`**. No rename is needed.

| Keep unchanged | Why |
| --- | --- |
| `com.nmapaye.lamplight.widget`, `group.com.nmapaye.lamplight`, widget target and kind, team and signing configuration | The extension and the app share entitlements and stored data. Changing identifiers can break provisioning and existing widgets. |
| `lamplight://`, published URLs, Firebase identifiers and hosting domains | Existing invites, reminders and widget links must keep resolving. A different project can route authentication and data elsewhere. |
| `lamplight.prefs`, `lamplight.reminder`, `lamplight.pendingInvite` and `lamplight:scripture:` keys | Renaming storage keys can strand personal settings, invites, notes and highlights. |
| The repository's name and address | Links, clones and the app's history point to it. |
| Existing SKU and store record | Product naming leaves release metadata intact. |

David asked on December 18, 2026 for the old name to go everywhere else: the package, lockfile and
Expo slug, the emulator test projects (`demo-wellspring`), the widget's source file, comments and
the license's contributors line now say Wellspring.

## Workflow for David and agents

1. Read [the repository rules](CLAUDE.md). Check the remote URL, fetch `origin/main`
   and record the exact starting SHA. Create a fresh branch in a clean checkout or
   separate worktree. Keep one topic per pull request.
2. For older work, record the base, branch tip, staged, unstaged and untracked files.
   Preserve commits and verify private copies of uncommitted work separately. Compare
   each change against its base and current main. Record what landed, what is proposed
   and what stays archived with a reason. Stop on unresolved differences. Keep private
   snapshots out of GitHub. Obtain Nathan's approval for any removal.
3. From `application/`, run `npm ci`, `npm run check` and `npm run test:emulator`
   with Java 21. Run the secret scan and record counts, failures and skipped checks
   against the exact revision. Keep emulator tests on demo projects.
4. Reconcile the remaining local changes before opening the single consolidation
   draft. Require independent review of the exact diff and green required CI.
   This work grants no merge authority. Follow the existing review and merge rules.
5. Stop for unknown Firebase identity, unclear signing, a Mac password, Apple login
   or a submission decision. No production changes, uploads or release under this hold.
