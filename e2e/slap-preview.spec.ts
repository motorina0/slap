import { createWorkspaceRoom } from './fixtures/workspace';
import { useTestFileServer } from './fixtures/workspace-files';
import { test, expect, type Page } from '@playwright/test';
import { generateSecretKey, getPublicKey } from 'nostr-tools';
import {
  bootstrapUser,
  disposeUsers,
  TEST_ACCOUNTS,
  confirmGroupBackup,
  acceptFirstRequest,
  openRequests,
  reactToMessage,
} from './parity/helpers';
const button = (p: Page, name: string) => p.getByRole('button', { name, exact: true });
test('Slap desktop and phone preview with local test accounts', async ({ browser }) => {
  test.skip(!process.env.SLAP_PREVIEW, 'Optional screenshot run');
  test.setTimeout(240000);
  const dir = process.env.SLAP_PREVIEW!;
  const a = await bootstrapUser(browser, TEST_ACCOUNTS['Mara Pop'], { surface: 'workspace', testFiles: true });
  const b = await bootstrapUser(browser, TEST_ACCOUNTS['Alex Marin'], { testFiles: true });
  const p = a.page,
    q = b.page;
  const shot = async (name: string) => {
    await p.mouse.move(2, 2);
    expect(await p.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(
      true,
    );
    await p.screenshot({ path: dir + '/' + name + '.png', animations: 'disabled' });
  };
  const send = async (page: Page, text: string) => {
    await page.getByTestId('message-composer-input').fill(text);
    await button(page, 'Send message').click();
    await expect(p.getByText(text, { exact: true }).first()).toBeVisible();
  };
  try {
    const welcome = await browser.newContext({ viewport: { width: 1440, height: 900 } });
    try {
      const landing = await welcome.newPage();
      await landing.goto('/');
      await expect(landing.getByTestId('auth-create-account-button')).toBeVisible();
      await landing.screenshot({ path: dir + '/slap-sign-in.png', animations: 'disabled' });
    } finally {
      await welcome.close();
    }
    await p.setViewportSize({ width: 1440, height: 900 });
    // Capture only the chooser. No account or group recovery material appears in previews.
    await expect(button(p, 'Create a workspace')).toBeVisible();
    await shot('slap-onboarding');
    await createWorkspaceRoom(p, 'workspace', 'North Studio');
    await expect(p.getByText('Welcome to #general')).toBeVisible();
    await shot('slap-welcome');
    for (const name of ['announcements', 'engineering', 'random', 'product-design']) {
      await button(p, '＋ New channel').click();
      await p.getByLabel('Name', { exact: true }).fill(name);
      if (name === 'engineering') await shot('slap-create-channel');
      if (name === 'product-design')
        await p
          .getByLabel('Description', { exact: true })
          .fill('Design reviews and product decisions');
      await button(p, 'Continue').click();
      await confirmGroupBackup(p);
      await button(p, 'Create group').click();
      await expect(p.getByRole('dialog')).toBeHidden({ timeout: 35000 });
    }
    await p.locator('.ws.rail .grow').filter({ hasText: 'product-design' }).click();
    const id = p.url().split('/').pop()!;
    await button(p, 'Invite people').click();
    await p.getByRole('textbox', { name: 'Members', exact: true }).fill(b.session.npub);
    await button(p, 'Send invitations').click();
    await expect(p.getByRole('dialog')).toBeHidden({ timeout: 80000 });
    await openRequests(q, { publicKey: id });
    await acceptFirstRequest(q, { publicKey: id });
    const kickoff = 'Morning! Can we review the new sign-up flow before the demo?';
    await send(p, kickoff);
    await expect(q.getByText(kickoff, { exact: true }).first()).toBeVisible();
    await reactToMessage(q, kickoff);
    await expect(p.getByRole('button', { name: /thumbs up reaction/i }).first()).toBeVisible();
    const kickoffRow = p.locator('article.message-row').filter({ hasText: kickoff }).first();
    await kickoffRow.hover();
    await kickoffRow.getByRole('button', { name: 'Save', exact: true }).click();
    await useTestFileServer(p);
    await button(p, 'Encrypted file').click();
    await p.getByLabel('File', { exact: true }).setInputFiles({
      name: 'Usability session notes.md',
      mimeType: 'text/markdown',
      buffer: Buffer.from('Ask the participant to create a channel and invite a teammate.'),
    });
    await button(p, 'Encrypt and send').click();
    await expect(p.getByRole('button', { name: /Download encrypted file/ })).toBeVisible();
    await send(q, 'Yes. I tried it on my phone. The first screen is much clearer now.');
    const root =
      'Should we ask people to invite teammates during setup or after they create their first channel?';
    await send(q, root);
    const row = p.locator('article.message-row').filter({ hasText: root }).first();
    await row.hover();
    await row.getByRole('button', { name: 'Thread', exact: true }).click();
    await p
      .getByPlaceholder('Reply in thread')
      .fill('After the first channel. That gives them somewhere to welcome the team.');
    await button(p, 'Reply in thread').click();
    await expect(p.getByRole('dialog')).toContainText('somewhere to welcome');
    await button(p, 'Close dialog').click();
    await send(q, 'I’ll update the invite screen and make the skip button easier to find.');
    await send(p, 'Thanks! Let’s test it with two new users this afternoon.');
    await send(q, 'I can run the first session at 2 pm. Can you take the second one?');
    await p.getByTestId('message-composer-input').fill('Yes, I can do 3 pm.');
    await shot('slap-channel');
    await row.hover();
    await row.getByRole('button', { name: 'Thread', exact: true }).click();
    await expect(p.getByRole('dialog')).toContainText('somewhere to welcome');
    await button(p, 'Follow thread').click();
    await expect(button(p, 'Unfollow thread')).toBeVisible();
    await shot('slap-thread');
    await p.setViewportSize({ width: 390, height: 844 });
    const phoneThread = p.getByRole('dialog', { name: 'Thread' });
    await expect(phoneThread).toBeVisible();
    const phoneBox = await phoneThread.boundingBox();
    expect(phoneBox!.height).toBeGreaterThanOrEqual(840);
    await shot('slap-mobile-thread');
    await p.setViewportSize({ width: 1440, height: 900 });
    await button(p, 'Close dialog').click();
    const nav = p.getByRole('navigation', { name: 'Workspace shortcuts' });
    await nav.getByRole('button', { name: 'Later' }).click();
    await expect(p.getByRole('dialog')).toContainText(kickoff);
    await shot('slap-later');
    await button(p, 'Close dialog').click();
    await nav.getByRole('button', { name: 'Activity' }).click();
    await expect(p.getByRole('dialog')).toContainText(kickoff);
    await p.getByLabel('Show activity').selectOption('Reaction');
    await expect(p.getByRole('dialog')).toContainText(kickoff);
    await shot('slap-activity');
    await button(p, 'Mark results as read').click();
    await expect(button(p, 'Mark activity as unread').first()).toBeVisible();
    await p.reload();
    await nav.getByRole('button', { name: 'Activity' }).click();
    await p.getByLabel('Show activity').selectOption('Reaction');
    await p.getByLabel('Unread only on this device').check();
    await expect(p.getByText('No unread activity matches these filters.')).toBeVisible();
    await p.getByLabel('Unread only on this device').uncheck();
    await button(p, 'Mark activity as unread').first().click();
    await p.getByLabel('Unread only on this device').check();
    await expect(p.getByRole('dialog')).toContainText(kickoff);
    await button(p, 'Close dialog').click();
    await p.locator('.omnisearch').click();
    await p.getByPlaceholder('Search downloaded messages').fill('Usability');
    await p.getByText('Filters', { exact: true }).click();
    await p.getByLabel('File type').selectOption('document');
    await p.getByRole('dialog').getByRole('button', { name: 'Search', exact: true }).click();
    await expect(p.getByRole('dialog')).toContainText('Usability session notes.md');
    await shot('slap-search');
    await button(p, 'Close dialog').click();
    await p.locator('.omnisearch').click();
    await expect(button(p, 'Usability')).toBeVisible();
    await button(p, 'Close dialog').click();
    await button(p, 'Huddle').click();
    await expect(button(p, 'Start audio huddle')).toBeVisible();
    await shot('slap-huddle');
    await button(p, 'Close dialog').click();
    await p.getByLabel('Settings for product-design').click();
    await shot('slap-settings');
    await button(p, 'Close dialog').click();
    await nav.getByRole('button', { name: 'DMs', exact: true }).click();
    await p.locator('.person-row').filter({ hasText: 'Alex Marin' }).click();
    await expect(p.getByTestId('chat-thread')).toHaveAttribute(
      'data-chat-public-key',
      b.session.publicKey,
    );
    await send(p, 'Can you share the research notes before our Thursday check-in?');
    await openRequests(q);
    await acceptFirstRequest(q, { publicKey: a.session.publicKey });
    await expect(q.getByTestId('chat-thread')).toHaveAttribute(
      'data-chat-public-key',
      a.session.publicKey,
    );
    await send(q, 'Yes, I’ll send the highlights after today’s interviews.');
    await shot('slap-dm');
    const direct = p
      .locator('article.message-row')
      .filter({ hasText: 'Yes, I’ll send the highlights' });
    await direct.hover();
    await direct.getByRole('button', { name: 'Thread', exact: true }).click();
    await p.getByPlaceholder('Reply in thread').fill('I’ll put those in the review.');
    await button(p, 'Reply in thread').click();
    await expect(p.getByRole('dialog')).toContainText('I’ll put those in the review.');
    await button(p, 'Close dialog').click();
    await direct.hover();
    await direct.getByRole('button', { name: 'Save', exact: true }).click();
    await expect(direct.getByRole('button', { name: 'Unsave' })).toBeVisible();
    await direct.hover();
    await p.context().grantPermissions(['clipboard-read', 'clipboard-write']);
    await direct.getByRole('button', { name: 'Copy message link' }).click();
    const link = await p.evaluate(() => navigator.clipboard.readText());
    expect(new URL(link).hash).toMatch(/^#message=[a-f0-9]{64}$/);
    await q.goto(link);
    await expect(q.locator('article.highlighted')).toContainText('Yes, I’ll send the highlights');
    await nav.getByRole('button', { name: 'Later' }).click();
    await expect(p.getByRole('dialog')).toContainText('Yes, I’ll send the highlights');
    const summary = 'The interview summary is ready for the team.';
    await q.getByTestId('message-composer-input').fill(summary);
    await button(q, 'Send message').click();
    await expect(q.getByText(summary, { exact: true }).first()).toBeVisible();
    const unread = () => p.evaluate(async (peer) => {
      const { useChatStore } = await import('/src/stores/chatStore.svelte.ts');
      return useChatStore().inboxChats.find((chat) => chat.id === peer)?.unreadCount ?? 0;
    }, b.session.publicKey);
    await expect.poll(unread).toBeGreaterThan(0);
    await expect(nav.getByRole('button', { name: 'Activity' })).toHaveAccessibleDescription(/unread direct messages or reactions/);
    await p.bringToFront();
    await button(p, 'Close dialog').click();
    await expect.poll(unread).toBe(0);
    await nav.getByRole('button', { name: 'Home', exact: true }).click();
    await p.locator('.ws.rail .grow').filter({ hasText: 'product-design' }).click();
    await p.setViewportSize({ width: 820, height: 1180 });
    await shot('slap-tablet');
    await p.setViewportSize({ width: 1440, height: 900 });
    // Apply the application's own saved light-mode preference through a normal reload.
    await p.evaluate(async () => {
      const { saveDarkModePreference } = await import('/src/utils/themeStorage.ts');
      saveDarkModePreference(false);
    });
    await p.reload();
    await expect(p.locator('.app-shell.slap.channel')).toBeVisible();
    await expect(p.locator('body')).not.toHaveClass(/body--dark/);
    await shot('slap-light');
    const candidate = getPublicKey(generateSecretKey());
    await p.evaluate(async (key) => {
      const { useChatStore } = await import('/src/stores/chatStore.svelte.ts');
      await useChatStore().addContact('Jules Harris', key);
    }, candidate);
    await button(p, 'Invite people').click();
    const dialog = p.getByRole('dialog');
    await dialog.getByPlaceholder('Search by name').fill('Jules');
    await expect(dialog.getByRole('checkbox', { name: /Jules Harris/ })).toBeVisible();
    const fits = () =>
      dialog.evaluate((el) =>
        [el, ...el.querySelectorAll('.ws.form')].every(
          (node) => node.scrollWidth <= node.clientWidth,
        ),
      );
    expect(await fits()).toBe(true);
    await shot('slap-invite');
    await p.setViewportSize({ width: 390, height: 844 });
    expect(await fits()).toBe(true);
    await button(p, 'Close dialog').click();
    await p.setViewportSize({ width: 390, height: 844 });
    await expect(button(p, 'Back to chats')).toBeVisible();
    await shot('slap-mobile');
    await button(p, 'Back to chats').click();
    await expect(p.locator('.team-title')).toBeVisible();
    await shot('slap-mobile-home');
    const mobileNav = p.getByRole('navigation', { name: 'Main navigation' });
    await mobileNav.getByRole('button', { name: 'DMs' }).click();
    await expect(p.locator('.ws.rail .add-channel')).toHaveCount(0);
    await expect(p.locator('.person-row').filter({ hasText: 'Alex Marin' })).toBeVisible();
    await mobileNav.getByRole('button', { name: 'Activity' }).click();
    await expect(p.getByRole('dialog', { name: 'Activity' })).toBeVisible();
    expect(a.browserErrors).toEqual([]);
  } finally {
    await disposeUsers(a, b);
  }
});
