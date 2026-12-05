# Slap development handoff

Slap is an independent, web/PWA-first team chat application based on LNbits Anagram at `f4ab68217ad5864b1b2a8f63807d37fe5b950743`. Preserve the MIT license, upstream attribution and Tauri entry points. Use existing Anagram NIPs and transports. Avoid NIP-29, new infrastructure and proprietary services. Keep tests on generated identities and isolated relays.

## Restore milestone

`main` advanced from `ba5a921` to `6e82eb2` by fast-forward. The verified implementation is on [motorina0/slap](https://github.com/motorina0/slap). The ZIP is retained locally. Push only to this fork. Workspace directories are group-signed, epoch-encrypted NIP-78 events. Private messages use NIP-17/59 and private groups use Anagram’s NIP-171 draft. Preferences are self-encrypted. Calls use Iroh and files use Blossom.

## Develop and verify

Use Node 24, run `npm ci`, then `npm run dev`. The app listens on http://127.0.0.1:5190. Run `npm run check`, `npm run test:unit` and `npm run build`. Playwright starts its own loopback relays. Run `npm run test:e2e:local -- e2e/workspaces.spec.ts`. Set `SLAP_PREVIEW` to a directory to enable the preview scenario. The standalone workspace bot uses its own lockfile and `npm ci && npm test` in bot-example/workspace. For live calls point the test build at the isolated Iroh relay and set `ANAGRAM_LIVE_CALL_TEST=1`. Physical-device validation is separate.

## Restore results and priorities

The restored commit passed type checking, two bot checks and all four workspace/preview browser scenarios on Node 24. Baseline unit testing exposed a generated TypeScript config race during package installation and a macOS temporary-path alias in the AppImage test. Chromium requires a process-launch permission on this host. See [the feature matrix](docs/slack-parity.md) for audited behavior, limits, priorities and tests. The milestones below record subsequent implementation and verification.

## Node 24 verification

The root and workspace bot use the patched ws 8.23.1 dependency. Fresh installation and type checking succeeded. All 1,560 baseline unit tests pass with a standalone SvelteKit sync and canonical temporary paths on macOS. Historical example bots retain their upstream lockfiles.

## Private files

Workspace DMs now use the same encrypt-before-upload envelope as channels for the composer, drop and paste paths. The selected conversation and identity are checked again after encryption/upload. Four workspace browser tests passed, including a download on a separate recipient identity and a post-removal refresh.

## Live calls

All nine live Chromium call scenarios passed across a suite run and a targeted rerun. Two and three generated identities exchanged decoded audio, video and shared screens over a local Iroh relay. Tests cover muting, camera selection, mobile and landscape controls, minimized calls, unanswered calls, playback recovery and leaving a room. The decoded-audio check reads the current MediaStream and verifies nonzero samples. The input devices and shared screen were synthetic. Physical devices and signed native packages still need verification.

## Workspace continuity and daily use

The account-scoped offline directory cache keeps signed ciphertext and applies the same checks as relay deliveries. A browser test disconnects both test relay routes, reloads the team and its message history, reconnects and sends again. Updated clients support channel topics, owner-managed bookmarks and reversible archiving. Search includes team participants’ downloaded DMs and file types. Activity includes mentions, replies, reactions and direct messages. Phone navigation and full-screen threads, invitation address sharing, known-person selection and explicit encrypted media previews are implemented. The seven workspace and visual browser scenarios passed, including sharing files, removal, offline reload and restoring an archived channel. Type checking and all 1,561 unit tests passed.

## Production PWA

The production web build and bundled Iroh integrity check passed. All 20 default PWA scenarios passed, including offline navigation, saved private history and signed-out account cleanup. All three opt-in production call scenarios also passed against the isolated Iroh relay, including asymmetric relay lists and missing publish acknowledgements. Social cards now carry Slap branding and load their image from the installation’s own origin. The standalone workspace bot also started successfully with a temporary identity, empty rules and a loopback relay.

## Conversations, links and huddles

Workspace DMs use the same timeline, threads and Later actions as channels. Followed thread roots synchronize in encrypted preferences. Incoming replies to them appear in Activity. Message links carry only an event reference in a URL fragment and resolve against an accepted conversation in the recipient’s downloaded history. The updated two-user gallery test verified a DM reply, save and copied link on the other participant’s device. Activity, Later, Mentions and Threads have dedicated desktop views and full-screen mobile views. The workspace huddle test passed through the channel button, invite link, decoded audio, messaging during the call and departure. All nine inherited live call scenarios also passed with generated identities.

## Visual evidence

The [gallery](docs/screenshots/README.md) contains 18 captures. It includes the welcome screen, channel and DM timelines, Activity, Later, search, channel management, desktop and phone threads, a tablet viewport, both themes and live screen sharing. Review found cramped invitation fields, a mobile thread header spacing problem and inconsistent DM styling. Those changes were applied and the gallery was regenerated. Captures contain generated test identities and fictional conversations.

## Browser and native checks

The related browser suite exercised authentication, reconnects, clipboard attachments, layouts and themes. Four failures came from a Linux-only paste shortcut or a stale Anagram label. The corrected cases passed on macOS, including simulated iOS keyboard and safe-area behavior. The macOS Rust check and unsigned debug binary build passed with the installed stable toolchain and locked dependencies. The prescribed Nix shell on this Mac cannot load its Linux WebKitGTK dependency. Signed packages, native UI operation, hardware media devices and mobile push delivery remain unverified.

## Membership, reminders and channel alerts

Concurrent local directory changes are guarded. Retrying group membership changes preserves newer notes, topics, pins and other directory fields, and checks for incompatible roster changes before publishing. Archive operations verify their account and team again after asynchronous reads. Onboarding offers bulk review of delivered group invitations linked by the accepted workspace directory.

Channel notes, author-edited task checklists, per-thread drafts, saved-message reminders and channel alert rules use the existing encrypted formats. Availability and quiet mode remain separate from incoming calls. The web and Android message paths honor mention-only and muted channels. Only the opaque channel identifiers and delivery rules are mirrored locally for startup notifications. Eight workspace and screenshot browser scenarios passed, including rotation after removal, archived history, bulk invitations, encrypted files, reminder persistence and applying alerts across a team. All 1,567 unit cases passed at the notification milestone. Three Android JVM tests passed for direct and relay-hinted profile mentions.
