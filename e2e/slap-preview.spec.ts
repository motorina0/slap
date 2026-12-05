import { test, expect, type Page } from '@playwright/test';
import {
  bootstrapUser,
  disposeUsers,
  TEST_ACCOUNTS,
  confirmGroupBackup,
  acceptFirstRequest,
  openRequests,
} from './parity/helpers';
const button = (p: Page, name: string) => p.getByRole('button', { name, exact: true });
async function create(p: Page, kind: string, name: string) {
  await button(p, '＋ New ' + kind).click();
  await p.getByLabel('Name', { exact: true }).fill(name);
  await button(p, 'Continue').click();
  await confirmGroupBackup(p);
  await button(p, 'Create group').click();
  await expect(p.getByRole('dialog')).toBeHidden({ timeout: 35000 });
}
test('Slap desktop and phone preview with local test accounts', async ({ browser }) => {
  test.skip(!process.env.SLAP_PREVIEW, 'Optional screenshot run');
  test.setTimeout(240000);
  const dir = process.env.SLAP_PREVIEW!;
  const a = await bootstrapUser(browser, TEST_ACCOUNTS['Mara Pop']);
  const b = await bootstrapUser(browser, TEST_ACCOUNTS['Alex Marin']);
  const p = a.page,
    q = b.page;
  const shot = async (name: string) => {
    await p.mouse.move(2, 2);
    await p.screenshot({ path: dir + '/' + name + '.png', animations: 'disabled' });
  };
  const send = async (page: Page, text: string) => {
    await page.getByTestId('message-composer-input').fill(text);
    await button(page, 'Send message').click();
    await expect(p.getByText(text, { exact: true }).first()).toBeVisible();
  };
  try {
    await p.setViewportSize({ width: 1440, height: 900 });
    await create(p, 'workspace', 'North Studio');
    await expect(p.getByText('Welcome to #general')).toBeVisible();
    await shot('slap-welcome');
    for (const name of ['announcements', 'engineering', 'random', 'product-design']) {
      await button(p, '＋ New channel').click();
      await p.getByLabel('Name', { exact: true }).fill(name);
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
    await send(p, 'Morning! Can we review the new sign-up flow before the demo?');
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
    await shot('slap-thread');
    await button(p, 'Close dialog').click();
    await button(p, 'Invite people').click();
    const dialog = p.getByRole('dialog');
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
    expect(a.browserErrors).toEqual([]);
  } finally {
    await disposeUsers(a, b);
  }
});
