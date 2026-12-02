# Task Board plugin — always release-aware

The development checkout is private; the public copy in this repository is published as `@inajaf/dsh-task-board` on npm and
maintained at https://github.com/inajaf/dsh-task-board.

Every behavioural change in this plugin is a public release, not only a local edit:

1. Change and verify in the development checkout.
2. Sync runtime files (`index.js`, `client.js`, `host/`, `locale/`, `icon.svg`, `cordis.patch.yml`)
   into the public copy; preserve the public `package.json`, README, docs screenshots and license.
3. Never copy personal paths, real workspace names, task data or internal verification documents
   into the public copy. Screenshots must use fictional sample data.
4. Run `node host/selftest.mjs` in both trees, then `npm run release:check` and `npm pack --dry-run`
   in the public copy.
5. Bump SemVer in the public `package.json` (fix=patch, feature=minor, breaking=major), commit and
   push the public repo, create a GitHub tag/release with the packed tarball.
6. Publish npm `@inajaf/dsh-task-board`; npm requires the owner's 2FA, so stop and ask the user to
   authenticate rather than handling a password/OTP yourself.
7. Update `marketplace/index.json` to the new npm version, update the pinned Discover URL in the
   README, and leave the dsh-plugin.org listing statement, category, install command, license and
   compatibility notes intact. dsh-plugin.org refreshes the listing from the repository; update the
   existing submission issue only when metadata changes.
8. Verify a fresh install from npm in a temporary DSH profile, then run this profile's install.

The release checklist is mirrored in `RELEASING.md` in the public repository.
