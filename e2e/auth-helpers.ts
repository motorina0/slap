import { expect, type Page } from '@playwright/test';
export async function finishOnboarding(
  page: Page,
  surface: 'messenger' | 'workspace' = 'messenger',
) {
  const next = page.getByTestId('auth-onboarding-relays-next-button');
  await expect(next).toBeEnabled();
  // Messenger compatibility suites exercise the account preference set by More → All chats.
  if (surface === 'messenger') {
    await page.evaluate(() => {
      const account = localStorage.getItem('npub');
      if (account) localStorage.setItem('anagram.workspaces.' + account, 'all');
    });
  }
  await next.click();
  const action = page
    .getByTestId('auth-onboarding-skip-button')
    .or(page.getByTestId('auth-onboarding-continue-button'))
    .or(page.getByTestId('auth-onboarding-profile-start-button'));
  await expect(action).toBeVisible({ timeout: 20000 });
  await action.click();
  const skip = page.getByTestId('auth-notifications-skip');
  const ready =
    surface === 'messenger'
      ? page.getByRole('navigation', { name: 'Main navigation' })
      : page.getByTestId('workspace-welcome');
  await expect(skip.or(ready)).toBeVisible();
  if (await skip.isVisible()) await skip.click();
  await expect(ready).toBeVisible();
}
