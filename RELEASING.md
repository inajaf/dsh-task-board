# Releasing Task Board

The package is published as `@inajaf/dsh-task-board` and discovered through the GitHub topic
`dsh-plugin` plus `marketplace/index.json`.

## Before publishing

- Change the development checkout the private development checkout, not the public copy.
- Sync runtime files into this repository; preserve the public package metadata, README, screenshots
  and `LICENSE`.
- Remove every real workspace name, `/Users/...` path, task, screenshot or credential. Use sample
  data only.
- Run from this directory:

```sh
node host/selftest.mjs
npm run release:check
npm pack --dry-run
```

## Version and repository

- Bump `package.json` SemVer: fix = patch, feature = minor, breaking = major.
- Commit and push `main`.
- Tag and release:

```sh
git tag vX.Y.Z
git push origin vX.Y.Z
npm pack --pack-destination /tmp
gh release create vX.Y.Z "/tmp/inajaf-dsh-task-board-X.Y.Z.tgz" \
  --title "Task Board X.Y.Z" --notes "<release notes>"
```

## npm

```sh
npm publish --access public
```

The owner's npm account uses 2FA. Complete the browser/OTP challenge in the terminal; never paste a
password or OTP into an agent message.

Verify:

```sh
npm view @inajaf/dsh-task-board version
dsh plugin --profile release-smoke add @inajaf/dsh-task-board
dsh --profile release-smoke --dump-config | grep -A3 task-board
```

Remove `release-smoke` afterwards. Keep the user's `desktop` profile unchanged during smoke tests.

## Discover index and dsh-plugin.org

- Set the new version in `marketplace/index.json`, source `{ "type": "npm" }`, and a fresh
  `publishTimestamp`.
- Commit the index and update the pinned jsDelivr URL in README.
- Keep the required listing authorization line, category (`Workflow & Automation`), install command,
  compatibility, MIT and sample screenshots.
- dsh-plugin.org rescans the public repository; update the existing submission issue only for
  metadata changes, do not open duplicates.

## Finish

Install the published version in the user's profile and verify the visible capability. Report the
npm URL, release URL, test result and any remaining review status (dsh-plugin.org is community and
may show `unconfirmed` until reviewed).
