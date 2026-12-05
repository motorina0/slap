# Slap in use

These images come from the running app with generated identities, a fictional North Studio workspace and local test relays. The active huddle uses an Iroh connection between two Chromium clients with synthetic media. The phone and tablet images use browser viewports.

| View | Capture |
| --- | --- |
| Getting started | [Sign-in and account creation](slap-sign-in.png) · [Workspace chooser](slap-onboarding.png) · [Workspace home](slap-welcome.png) |
| Channel | [Conversation](slap-channel.png) · [Thread](slap-thread.png) · [Light theme](slap-light.png) |
| Messaging and organization | [Direct messages](slap-dm.png) · [Search](slap-search.png) · [Activity](slap-activity.png) · [Later](slap-later.png) |
| Workspace management | [Invitations](slap-invite.png) · [Create channel](slap-create-channel.png) · [Channel settings](slap-settings.png) |
| Account settings | [Desktop, dark](slap-account-settings.png) · [Tablet, light](slap-tablet-account-settings.png) · [Phone, dark](slap-mobile-account-settings.png) |
| Huddles | [Start a huddle](slap-huddle.png) · [Live screen sharing](slap-huddle-live.png) |
| Smaller screens | [Tablet welcome, light theme](slap-tablet-onboarding.png) · [Tablet channel](slap-tablet.png) · [Phone welcome](slap-mobile-onboarding.png) · [Phone home](slap-mobile-home.png) · [Phone conversation](slap-mobile.png) · [Phone thread](slap-mobile-thread.png) |

Regenerate the workspace images with `SLAP_PREVIEW=docs/screenshots npm run test:e2e:local -- e2e/slap-preview.spec.ts`. Regenerate the welcome and account settings screens with `SLAP_PREVIEW=docs/screenshots npm run test:e2e:local -- e2e/workspace-welcome.spec.ts`. The live image requires the Iroh test relay and `ANAGRAM_LIVE_CALL_TEST=1` with `e2e/calls.spec.ts`.
