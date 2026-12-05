import { test, expect } from '@playwright/test';
import {
  bootstrapUser,
  disposeUsers,
  navigateToChat,
  sendMessage,
  TEST_ACCOUNTS,
} from './parity/helpers';

for (const width of [1440, 820, 390]) {
  test(`workspace welcome offers only workspace actions and settings at ${width}px`, async ({
    browser,
  }) => {
    const user = await bootstrapUser(browser, TEST_ACCOUNTS['welcome' + width], {
      surface: 'workspace',
    });
    const page = user.page;
    try {
      await page.setViewportSize({ width, height: width === 390 ? 844 : 900 });
      if (width === 820) {
        await page.evaluate(async () => {
          const { saveDarkModePreference } = await import('/src/utils/themeStorage.ts');
          saveDarkModePreference(false);
        });
        await page.reload();
        await expect(page.locator('body')).not.toHaveClass(/body--dark/);
      }
      const welcome = page.getByTestId('workspace-welcome');
      for (const reload of [false, true]) {
        if (reload) await page.reload();
        await expect(welcome.getByRole('heading', { name: 'Welcome to Slap' })).toBeVisible();
        await expect(welcome.getByRole('button')).toHaveText([
          'Settings',
          'Create a workspace',
          'Join a workspace',
          'Restore from backup',
        ]);
        await expect(
          page.locator('.sidebar, .nav-rail, .sidebar-resizer, input[type=search]'),
        ).toHaveCount(0);
        await page.keyboard.press('Control+k');
        await expect(page.getByRole('dialog')).toHaveCount(0);
        expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(
          true,
        );
      }
      const defaults = await page.evaluate(async () => {
        const { useChatStore } = await import('/src/stores/chatStore.svelte.ts');
        const { useNostrStore } = await import('/src/stores/nostrStore.svelte.ts');
        let rooms = 0;
        useNostrStore().publicGroups.sidebar.subscribe((state) => {
          rooms = state.rooms.length;
        })();
        return { people: useChatStore().inboxChats.map((c) => c.publicKey), rooms };
      });
      expect(defaults).toEqual({ people: [user.session.publicKey], rooms: 0 });
      if (process.env.SLAP_PREVIEW) {
        const filename =
          width === 390
            ? 'slap-mobile-onboarding'
            : width === 820
              ? 'slap-tablet-onboarding'
              : 'slap-onboarding';
        await page.screenshot({
          path: process.env.SLAP_PREVIEW + '/' + filename + '.png',
          animations: 'disabled',
        });
      }
      for (const [action, title] of [
        ['Join a workspace', 'Join a workspace'],
        ['Restore from backup', 'Open backup'],
        ['Create a workspace', 'New workspace'],
      ]) {
        await welcome.getByRole('button', { name: action }).click();
        await expect(page.getByRole('dialog', { name: title })).toBeVisible();
        await page.keyboard.press('Escape');
      }
      await welcome.getByRole('button', { name: 'Settings' }).click();
      await page.getByRole('button', { name: 'Back to workspaces' }).click();
      await expect(welcome).toBeVisible();
      expect(user.browserErrors).toEqual([]);
    } finally {
      await disposeUsers(user);
    }
  });
}

test('a direct message request stays pending while its recipient is on the welcome screen', async ({
  browser,
}) => {
  const guest = await bootstrapUser(browser, TEST_ACCOUNTS.welcomeGuest, { surface: 'workspace' });
  const peer = await bootstrapUser(browser, TEST_ACCOUNTS.welcomePeer);
  try {
    await navigateToChat(peer.page, guest.session.publicKey);
    await sendMessage(peer.page, 'Friday design notes');
    const page = guest.page;
    await expect
      .poll(() =>
        page.evaluate(async (id) => {
          const { useChatStore } = await import('/src/stores/chatStore.svelte.ts');
          return useChatStore().requestChats.some((chat) => chat.id === id);
        }, peer.session.publicKey),
      )
      .toBe(true);
    await page.reload();
    const welcome = page.getByTestId('workspace-welcome');
    await welcome.getByRole('button', { name: 'Join a workspace' }).click();
    await expect(page.getByRole('dialog')).toContainText('Your invitation address');
    await expect(page.getByRole('dialog').getByRole('button', { name: /^Join / })).toHaveCount(0);
    await expect(page.getByTestId('chat-thread')).toHaveCount(0);
  } finally {
    await disposeUsers(guest, peer);
  }
});
