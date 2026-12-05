import { expect, type Page } from '@playwright/test';
import { confirmGroupBackup } from '../parity/helpers';
const button = (p: Page, name: string) => p.getByRole('button', { name, exact: true });
export async function createWorkspaceRoom(p: Page, kind: 'workspace' | 'channel', name: string) {
  await button(p, kind === 'workspace' ? 'Create a workspace' : '＋ New channel').click();
  await p.getByLabel('Name', { exact: true }).fill(name);
  await button(p, 'Continue').click();
  await confirmGroupBackup(p);
  await button(p, 'Create group').click();
  await expect(p.getByRole('dialog')).toBeHidden({ timeout: 35000 });
}

export async function joinWorkspace(page: Page, id: string) {
  const welcome = page.getByTestId('workspace-welcome');
  const invitation = welcome.locator(`[data-invitation-id="${id}"]`);
  const review = welcome.getByRole('button', { name: /Review invitations/ });
  await expect(invitation.or(review)).toBeVisible();
  if (await review.isVisible()) {
    await review.click();
    await page.getByRole('dialog').locator(`[data-invitation-id="${id}"]`).click();
  } else {
    await invitation.click();
  }
  await expect(page.getByTestId('chat-thread')).toHaveAttribute('data-chat-public-key', id);
}
