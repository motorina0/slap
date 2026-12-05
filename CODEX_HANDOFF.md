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

The [gallery](docs/screenshots/README.md) contains 19 captures. It includes the welcome screen, channel and DM timelines, Activity, Later, search, channel management, desktop and phone threads, a tablet viewport, both themes and live screen sharing. Review found cramped invitation fields, a mobile thread header spacing problem and inconsistent DM styling. Those changes were applied and the gallery was regenerated. Captures contain generated test identities and fictional conversations.

## Browser and native checks

The related browser suite exercised authentication, reconnects, clipboard attachments, layouts and themes. Four failures came from a Linux-only paste shortcut or a stale Anagram label. The corrected cases passed on macOS, including simulated iOS keyboard and safe-area behavior. The macOS Rust check and unsigned debug binary build passed with the installed stable toolchain and locked dependencies. The prescribed Nix shell on this Mac cannot load its Linux WebKitGTK dependency. Signed packages, native UI operation, hardware media devices and mobile push delivery remain unverified.

## Membership, reminders and channel alerts

Concurrent local directory changes are guarded. Retrying group membership changes preserves newer notes, topics, pins and other directory fields, and checks for incompatible roster changes before publishing. Archive operations verify their account and team again after asynchronous reads. Onboarding offers bulk review of delivered group invitations linked by the accepted workspace directory.

Channel notes, author-edited task checklists, per-thread drafts, saved-message reminders and channel alert rules use the existing encrypted formats. Availability and quiet mode remain separate from incoming calls. The web and Android message paths honor mention-only and muted channels. Only the opaque channel identifiers and delivery rules are mirrored locally for startup notifications. Eight workspace and screenshot browser scenarios passed, including rotation after removal, archived history, bulk invitations, encrypted files, reminder persistence and applying alerts across a team. All 1,567 unit cases passed at the notification milestone. Three Android JVM tests passed for direct and relay-hinted profile mentions.


## Scheduled messages, unread markers and custom status

The device-local scheduling queue encrypts text and recipient details with the account signer. Tabs claim a due message in an IndexedDB transaction. A changed channel epoch, lost posting permission or uncertain publication leaves it for manual review. The active account must have the workspace open and online. Regular message delivery uses the existing NIP-17 sender. A two-tab browser scenario covered cancellation, reload, single delivery and holding a send after channel archiving.

Personal unread markers and opt-in status text travel in the existing encrypted formats. The sidebar, message menu and keyboard shortcuts expose the markers. In two separate WebKit sessions a teammate saw the owner's custom status in their shared channel and saw it disappear when the owner switched to Hidden. The same test verified that removing the teammate rotated the channel epoch and that the next message remained private.

## Retained files and backup recovery

Offline access on a file stores authenticated ciphertext in an account-specific IndexedDB database. The archive can optionally include up to 64 MiB of retained channel files. WebKit private contexts required storing ciphertext as an ArrayBuffer. File keys and names stay out of the byte cache. A local HTTPS fixture now receives actual Blossom request bytes on Chromium and WebKit. Both engines decrypted the original file after the remote and local copies were removed and an earlier encrypted backup was restored. WebKit verified direct transfer to a second account and the two-tab scheduling case.

## Release verification and next priorities

The scheduling and retention milestone passed 1,570 unit tests. All 23 production PWA scenarios passed together, including three live synthetic-device call scenarios. The package check and build used Node 24.15.0. The submission includes the source and 19 real application screenshots. The local development web entry is http://127.0.0.1:5190. See the [development guide](docs/development.md) for installing browser binaries and running an isolated Iroh relay.

Outstanding work includes cross-device reconciliation of concurrent directory and preference edits, history-scale search indexing, cross-device Activity read synchronization, recurring notification schedules, finer owner/admin capabilities, and real-device validation. Decide on a canonical public HTTPS origin before distributing native builds with Slap message links. Set `APP_PUBLIC_ORIGIN` for that build. The fork has no production deployment configured by this work.


## Connection status and Activity

More → Connection status reads the configured app servers and the existing reconnect runtime. The offline browser scenario saw the disconnected state, reconnected, invoked manual synchronization and sent another message. Workspace dialogs update their accessible name when the displayed task changes.

Activity stores personal read decisions alongside downloaded rows on this device. These markers stay out of signed message metadata. A new reaction makes the item unread again. The rail badge counts conversations with unread DMs or unseen reactions using existing summaries. Opening Later, Activity or a full-screen thread preserves the underlying conversation's unread status. On desktop a split thread keeps its channel visible.

The final Activity milestone passed all 1,571 unit tests across 181 files, plus both workspace bot tests. Fourteen multi-user workspace, account synchronization, delivery and gallery scenarios passed together. Eleven more scenarios covered all nine inherited live calls, the workspace huddle and a repeat of the gallery on the live-call configuration.

## Sign-in and recovery

The sign-in card now follows the app's plum palette and its saved light or dark theme. The account creation action uses the same dark green as the workspace. The English recovery flow explains how to keep access to the account. The downloadable secret retains its established format and filename. The gallery includes the signed-out entry screen and a teammate invitation with a fictional suggested contact. All 22 application, account, gallery and theme scenarios passed together. They included account recovery, a 20,000-message history, 1,200 conversations and desktop, mobile and keyboard interactions. The production PWA suite passed all 23 cases again with the updated account entry screen.

For the live browser checks, run the existing Iroh relay on loopback port 7003. Playwright starts the test TLS proxy on port 7004 for the development suite. For the production PWA suite, start that proxy separately and build a test copy with its loopback URL.

```sh
ANAGRAM_LIVE_CALL_TEST=1 npm run test:e2e:local -- e2e/calls.spec.ts e2e/parity/calls.spec.ts e2e/workspace-huddles.spec.ts
# In an isolated test checkout, with node scripts/iroh-test-proxy.cjs running
APP_IROH_RELAY_URL=https://127.0.0.1:7004/ npm run build
ANAGRAM_LIVE_CALL_TEST=1 npm run test:e2e:pwa
```

## Workspace welcome and retired starters

Freshly signed-in users land on a full-width Slap welcome screen with workspace creation, joining, encrypted backup restoration and account settings. Selecting a workspace opens its channels and navigation. Returning accounts reopen their selected workspace on this device. The incoming group ticket can identify a channel or an independent group before its encrypted directory arrives. Slap opens a team automatically only after the accepted group resolves to a workspace. Direct message requests remain pending in the messenger.

New accounts receive no example bot or public-group membership. The version 6 IndexedDB upgrades remove only recognizable unused starter records. A bot chat with stored messages or customized metadata survives. A previously visited, customized, rejoined or cached public room also survives. The independent workspace bot and other integrations remain available. The screenshot gallery includes the welcome screen in desktop, tablet and phone layouts.

Run `npm run test:e2e:local -- e2e/workspace-welcome.spec.ts e2e/workspaces.spec.ts` with Node 24 for the landing page and multi-user invitation flow. The inherited messenger tests explicitly select the account’s All chats preference in their fixtures. Production users reach that preference through More inside a workspace.

Node 24.15.0 passed type checking and the production build. Chromium passed 38 distinct scenarios across authentication, workspace onboarding, multi-user messaging, invitation and membership changes, search, starter removal and legacy messenger compatibility. Seven of the 38 ran against the production PWA. Desktop and phone captures use the dark theme. The tablet capture uses the light theme.

All 1,579 unit cases across 182 files passed with the default test timeout and two workers. During concurrent browser runs, two audio cases timed out. A public-room test also observed its worker’s final inbox read during the idle check. The test now waits for that final empty read before asserting that polling stops.

## Account settings

Account settings share the welcome screen’s Slap colors in light and dark mode. All settings routes use a single Close link in the header. Opening settings from a channel and choosing Close returns to that channel. Opening the settings URL directly returns to the account’s home when closed. On phones, Back to settings opens the list of categories. The account’s chosen accent still applies to controls.

The gallery includes desktop, tablet and phone captures from the running app. Regenerate them with `SLAP_PREVIEW=docs/screenshots npm run test:e2e:local -- e2e/workspace-welcome.spec.ts`.

Node 24.15.0 passed type checking with zero warnings, the production build and all 1,579 unit cases. Chromium verified all seven settings categories, both themes, custom accent persistence and returning to a selected workspace channel. The three browser suites covered 22 distinct scenarios. The checklist scenario timed out during the first run while the development server was reloading changes. It passed in the final eight-case rerun.
