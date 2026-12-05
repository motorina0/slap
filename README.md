# Slap

An independent team chat application based on [LNbits Anagram](https://github.com/lnbits/anagram/tree/f4ab68217ad5864b1b2a8f63807d37fe5b950743). The web app is the first release target. Keep the MIT license and upstream attribution when distributing it.

[See Slap on desktop, tablet and phone](docs/screenshots/README.md) · [Slack feature matrix](docs/slack-parity.md) · [Development handoff](CODEX_HANDOFF.md)

![Channel conversation and open thread in the fictional North Studio workspace](docs/screenshots/slap-thread.png)

## Run locally

Use Node 24.

```sh
npm ci
npm run dev
```

Open [Slap](http://127.0.0.1:5190). Sign in with a test Nostr identity. Choose **Create a workspace**, save the group recovery phrase, then add channels and invite teammates under **Manage workspace**. Teammates can share their invitation address under **Join a workspace**. Accepting a workspace invitation on the welcome screen opens that team as its directory syncs. Members can then review their channel invitations together. Both parties need a shared reachable relay. **More → All chats** inside a workspace opens the inherited messenger. Return through **Chat options → Workspaces**.

## Deploy the web app

Run `npm run build` and serve the contents of `build/` at the root of a dedicated HTTPS origin. Preserve static files and route missing application paths to `index.html`. A separate origin isolates browser storage and the installed PWA from Anagram. Existing users can sign in with the same Nostr identity. The two apps can then see the same network messages. Each device maintains its own downloaded history.

See [features and limitations](docs/workspaces.md) and [optional automation bot](bot-example/workspace/README.md). The bot runs separately and requires its own identity. Review relay, media and bot settings before using real team data.

## Checks

```sh
npm run quality:all
npm run test:unit
npm run test:e2e:local -- e2e/workspaces.spec.ts
npm run build
```

Browser tests require Playwright Chromium or PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH. Native sources, other docs and release tooling are inherited from Anagram. Native builds require separate signing, packaging review and device validation. Upstream release workflows are disabled in this fork.
