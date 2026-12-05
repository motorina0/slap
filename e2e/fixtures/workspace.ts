import { expect, type Page } from '@playwright/test';
import { confirmGroupBackup } from '../parity/helpers';
const button = (p: Page, name: string) => p.getByRole('button', { name, exact: true });
export async function createWorkspaceRoom(p: Page, kind: 'workspace' | 'channel', name: string) {
  await button(p, '＋ New ' + kind).click();
  await p.getByLabel('Name', { exact: true }).fill(name);
  await button(p, 'Continue').click();
  await confirmGroupBackup(p);
  await button(p, 'Create group').click();
  await expect(p.getByRole('dialog')).toBeHidden({ timeout: 35000 });
}
