import { expect, test } from '@playwright/test';
import path from 'node:path';
import { createWorkspaceRoom } from './fixtures/workspace';
import { expectAudible } from './fixtures/call-audio';
import {
  acceptFirstRequest,
  bootstrapUser,
  disposeUsers,
  openRequests,
  TEST_ACCOUNTS,
} from './parity/helpers';

test.use({
  launchOptions: {
    executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH,
    args: [
      '--ignore-certificate-errors',
      '--use-fake-device-for-media-stream',
      '--use-fake-ui-for-media-stream',
      `--use-file-for-fake-audio-capture=${path.resolve('e2e/fixtures/call-tone.wav')}`,
    ],
  },
});

test('two teammates join a channel huddle, minimize it to chat and leave', async ({ browser }) => {
  test.skip(process.env.ANAGRAM_LIVE_CALL_TEST !== '1', 'Requires an isolated Iroh relay');
  const owner = await bootstrapUser(browser, TEST_ACCOUNTS['Mara Pop'], { callMedia: true });
  const guest = await bootstrapUser(browser, TEST_ACCOUNTS['Alex Marin'], { callMedia: true });
  const p = owner.page,
    q = guest.page;
  try {
    await createWorkspaceRoom(p, 'workspace', 'North Studio');
    const id = p.url().split('/').pop()!;
    await p.getByRole('button', { name: 'Invite people', exact: true }).click();
    await p.getByRole('textbox', { name: 'Members', exact: true }).fill(guest.session.npub);
    await p.getByRole('button', { name: 'Send invitations' }).click();
    await expect(p.getByRole('dialog')).toBeHidden();
    await openRequests(q, { publicKey: id });
    await acceptFirstRequest(q, { publicKey: id });
    await p.getByRole('button', { name: 'Huddle', exact: true }).click();
    await p.getByRole('button', { name: 'Start audio huddle' }).click();
    await q.locator('a.room-link').click();
    await q.getByTestId('room-join-audio').click();
    await expectAudible(q, `[data-testid="room-audio-${owner.session.publicKey}"]`);
    await p.getByTestId('room-minimize').click();
    await p.getByTestId('message-composer-input').fill('I have the review notes ready.');
    await p.getByTestId('message-send-button').click();
    await q.getByTestId('room-minimize').click();
    await expect(
      q.getByText('I have the review notes ready.', { exact: true }).first(),
    ).toBeVisible();
    await q.getByTestId('room-restore').click();
    await q.getByTestId('room-leave').click();
    await p.getByTestId('room-restore').click();
    await expect(p.getByTestId(`room-peer-${guest.session.publicKey}`)).toHaveCount(0);
    await p.getByTestId('room-leave').click();
    expect([...owner.browserErrors, ...guest.browserErrors]).toEqual([]);
  } finally {
    await disposeUsers(owner, guest);
  }
});
