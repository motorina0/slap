import { createWorkspaceRoom, joinWorkspace } from './fixtures/workspace';
import { useTestFileServer } from './fixtures/workspace-files';
import { test, expect, type Page } from '@playwright/test';
import {
  bootstrapUser,
  disposeUsers,
  TEST_ACCOUNTS,
  acceptFirstRequest,
  openRequests,
  waitForNoThreadMessage,
} from './parity/helpers';
const button = (p: Page, name: string) => p.getByRole('button', { name, exact: true });
test('workspace channels, membership, private thread, pins and encrypted preferences survive reload', async ({
  browser,
}) => {
  const owner = await bootstrapUser(browser, TEST_ACCOUNTS.workspaceOwner, { surface: 'workspace' });
  const member = await bootstrapUser(browser, TEST_ACCOUNTS.workspaceMember, { surface: 'workspace' });
  const p = owner.page,
    b = member.page;
  try {
    await expect(button(p, 'Create a workspace')).toBeVisible();
    await createWorkspaceRoom(p, 'workspace', 'Studio');
    await expect(p.getByRole('heading', { name: 'Studio' })).toBeVisible();
    const root = p.url().split('/').pop()!;
    await createWorkspaceRoom(p, 'channel', 'design');
    await p.locator('.ws.rail .grow').filter({ hasText: 'design' }).click();
    const channel = p.url().split('/').pop()!;
    await p.getByRole('navigation', { name: 'Workspace shortcuts' })
      .getByRole('button', { name: 'Settings', exact: true })
      .click();
    await expect(p.getByTestId('settings-profile-item')).toBeVisible();
    await expect(p.getByRole('button', { name: /^(chats|contacts)$/i })).toHaveCount(0);
    await p.getByRole('link', { name: 'Close', exact: true }).click();
    await expect(p.getByTestId('chat-thread')).toHaveAttribute('data-chat-public-key', channel);
    await p.getByText('Manage workspace', { exact: true }).click();
    await button(p, 'Manage members').click();
    await p.getByRole('textbox', { name: 'Members', exact: true }).fill(member.session.npub);
    await button(p, 'Send invitations').click();
    await expect(p.getByRole('dialog')).toBeHidden({ timeout: 40000 });
    await p.getByTestId('message-composer-input').fill('Review mockups');
    await button(p, 'Send message').click();
    const action = (name: string) =>
      p
        .locator('[id^=message-]')
        .filter({ hasText: 'Review mockups' })
        .getByRole('button', { name, exact: true });
    await action('Save').focus();
    await action('Save').click();
    await expect(action('Unsave')).toBeVisible();
    await action('Pin to channel').click();
    await expect(action('Unpin')).toBeVisible();
    await action('Thread').click();
    await p.getByPlaceholder('Reply in thread').fill('Ready tomorrow');
    await button(p, 'Close dialog').click();
    await expect
      .poll(() =>
        p.evaluate(async () => {
          const { flushPreferences } = await import('/src/lib/state/workspaces.ts');
          await flushPreferences();
          return true;
        }),
      )
      .toBe(true);
    await p.reload();
    await action('Thread').focus();
    await action('Thread').click();
    await expect(p.getByPlaceholder('Reply in thread')).toHaveValue('Ready tomorrow');
    await button(p, 'Reply in thread').click();
    await expect(p.getByRole('dialog')).toContainText('Ready tomorrow');
    await button(p, 'Close dialog').click();
    await joinWorkspace(b, root);

    await expect(b.locator('.request-banner')).toBeHidden();
    await b.goto('/');
    await expect(b.getByTestId('chat-thread')).toHaveAttribute('data-chat-public-key', root);
    await expect(b.getByTestId('workspace-welcome')).toHaveCount(0);
    await b.getByRole('button', { name: /Review channel invitations/ }).click();
    await expect(b.getByRole('dialog').getByRole('checkbox')).toHaveCount(1);
    await button(b, 'Join selected channels').click();
    await expect(b.getByRole('dialog')).toBeHidden();
    await b.locator('.ws.rail .grow').filter({ hasText: 'design' }).click();
    await p.locator('.ws.rail').getByRole('button', { name: 'More', exact: true }).click();
    await button(p, 'Set a status').click();
    await p.getByLabel('Status message').fill('Reviewing the design');
    await p.getByLabel('Share availability').selectOption('busy');
    await button(p, 'Save status').click();
    await expect(b.locator('.ws.bar')).toContainText('Reviewing the design', { timeout: 30000 });
    await p.getByText('Availability & notifications', { exact: true }).click();
    await p.getByLabel('Availability', { exact: true }).selectOption('hidden');
    await expect(b.locator('.ws.bar')).not.toContainText('Reviewing the design');
    await expect(button(b, 'Manage members')).toHaveCount(0);
    await button(b, '1 reply').click();
    await expect(b.getByRole('dialog')).toContainText('Ready tomorrow');
    await button(b, 'Close dialog').click();
    await button(p, 'Show replies').click();
    await p.getByTestId('message-composer-input').fill('Unfinished proposal');
    await expect
      .poll(async () => p.getByTestId('message-composer-input').inputValue())
      .toBe('Unfinished proposal');
    await button(p, 'Save').last().focus();
    await button(p, 'Save').last().click();
    await p.reload();
    await expect(p.getByRole('heading', { name: 'Studio' })).toBeVisible();
    await expect(action('Unsave').first()).toBeVisible();
    await expect(action('Unpin').first()).toBeVisible();
    await expect(p.getByTestId('message-composer-input')).toHaveValue('Unfinished proposal');
    const channelEpoch = () =>
      p.evaluate(async (id) => {
        const { useChatStore } = await import('/src/stores/chatStore.svelte.ts');
        return useChatStore().chats.find((c) => c.id === id)?.meta.current_epoch_public_key;
      }, channel);
    const previousEpoch = await channelEpoch();
    expect(previousEpoch).toMatch(/^[a-f0-9]{64}$/);
    await p.getByText('Manage workspace', { exact: true }).click();
    await button(p, 'Manage members').click();
    await button(p, 'Remove').click();
    await button(p, 'Apply membership changes').click();
    await expect(p.getByRole('dialog')).toBeHidden({ timeout: 40000 });
    await expect.poll(channelEpoch).toMatch(/^[a-f0-9]{64}$/);
    await expect.poll(channelEpoch).not.toBe(previousEpoch);
    await p.getByTestId('message-composer-input').fill('After removal');
    await button(p, 'Send message').click();
    await expect(p.getByText('After removal', { exact: true }).first()).toBeVisible();
    await waitForNoThreadMessage(b, 'After removal', { chatId: channel });
    await p.setViewportSize({ width: 390, height: 844 });
    await expect(p.getByTestId('message-composer-input')).toBeVisible();
    expect(member.browserErrors).toEqual([]);
    expect(owner.browserErrors).toEqual([]);
  } finally {
    await disposeUsers(owner, member);
  }
});
test('tasks, search and an encrypted attachment round trip', async ({ browser }) => {
  const user = await bootstrapUser(browser, TEST_ACCOUNTS.workspaceFiles, { surface: 'workspace', testFiles: true });
  const p = user.page;
  try {
    await createWorkspaceRoom(p, 'workspace', 'Delivery');
    await button(p, '＋ Task').click();
    await p.getByRole('textbox', { name: 'Task', exact: true }).fill('Review budget');
    await button(p, 'Post task').click();
    await expect(p.getByText('Task · Open · Review budget', { exact: true }).first()).toBeVisible();
    await button(p, 'Tasks').first().click();
    await button(p, 'Mark done').click();
    await expect(button(p, 'Reopen')).toBeVisible();
    await button(p, 'Close dialog').click();
    await p.locator('.ws .tools').getByText('Search', { exact: true }).click();
    await p.getByPlaceholder('Search downloaded messages').fill('budget');
    await p.getByRole('dialog').getByRole('button', { name: 'Search', exact: true }).click();
    await expect(p.getByRole('dialog')).toContainText('Task · Done · Review budget');
    await button(p, 'Close dialog').click();
    const blobs = await useTestFileServer(p);
    await button(p, 'Encrypted file').click();
    await p.getByLabel('File', { exact: true }).setInputFiles({
      name: 'notes.txt',
      mimeType: 'text/plain',
      buffer: Buffer.from('secret budget'),
    });
    await button(p, 'Encrypt and send').click();
    const download = p.getByRole('button', { name: /Download encrypted file · notes/ });
    await expect(download).toBeVisible();
    expect(blobs.size).toBe(1);
    expect([...blobs.values()][0].includes('secret budget')).toBe(false);
    const ready = p.waitForEvent('download');
    await download.click();
    const file = await ready;
    expect(file.suggestedFilename()).toBe('notes.txt');
    expect(await (await import('node:fs/promises')).readFile(await file.path(), 'utf8')).toBe(
      'secret budget',
    );
    const card = p.locator('.encrypted-file').filter({ hasText: 'notes.txt' });
    await card.getByText('Offline access', { exact: true }).click();
    await button(p, 'Keep file offline').click();
    await expect(button(p, 'Remove offline copy')).toBeVisible();
    blobs.clear();
    const openArchive = async () => {
      await p.locator('.ws.rail').getByRole('button', { name: 'More', exact: true }).click();
      await button(p, 'Archive').click();
    };
    await openArchive();
    await p.getByLabel('Backup password', { exact: false }).fill('test attachment backup');
    await p.getByLabel('Include files kept offline', { exact: false }).check();
    const exported = p.waitForEvent('download');
    await button(p, 'Download encrypted backup').click();
    const backupPath = await (await exported).path();
    await expect(p.getByRole('dialog')).toContainText('1 offline file');
    await button(p, 'Close dialog').click();
    await button(p, 'Remove offline copy').click();
    await expect(button(p, 'Keep file offline')).toBeVisible();
    await openArchive();
    await p.getByLabel('Backup password', { exact: false }).fill('test attachment backup');
    await p.getByLabel('Open encrypted backup').setInputFiles(backupPath);
    await expect(p.getByRole('dialog')).toContainText('Messages restored');
    const restored = p.waitForEvent('download');
    await button(p, 'Download attachment').click();
    expect(
      await (await import('node:fs/promises')).readFile(await (await restored).path(), 'utf8'),
    ).toBe('secret budget');
    expect(user.browserErrors).toEqual([]);
  } finally {
    await disposeUsers(user);
  }
});
test('Slack history remains local and can be reopened from an encrypted export', async ({
  browser,
}) => {
  const user = await bootstrapUser(browser, TEST_ACCOUNTS.workspaceArchive, { surface: 'workspace' });
  const p = user.page;
  try {
    await createWorkspaceRoom(p, 'workspace', 'History');
    await p.locator('.ws.rail').getByRole('button', { name: 'More', exact: true }).click();
    await button(p, 'Archive').click();
    await p.getByLabel('Or select JSON files').setInputFiles({
      name: '2025.json',
      mimeType: 'application/json',
      buffer: Buffer.from(
        JSON.stringify([
          {
            type: 'message',
            ts: '1700000000.25',
            username: 'Former colleague',
            text: 'Imported decision',
          },
        ]),
      ),
    });
    await expect(p.getByRole('dialog')).toContainText('Imported decision');
    await p.getByLabel('Backup password', { exact: false }).fill('temporary test passphrase');
    const download = p.waitForEvent('download');
    await button(p, 'Download encrypted backup').click();
    const path = await (await download).path();
    await button(p, 'Close dialog').click();
    await p.locator('.team-title button').first().click();
    await p.getByLabel('Workspace', { exact: true }).selectOption('');
    await button(p, 'Restore from backup').click();
    await p.getByLabel('Backup password', { exact: false }).fill('temporary test passphrase');
    await p.getByLabel('Open encrypted backup').setInputFiles(path);
    await expect(p.getByRole('dialog')).toContainText('Former colleague');
    await expect(p.getByRole('dialog')).toContainText('Imported decision');
    await button(p, 'Close dialog').click();
    await expect(p.getByText('Imported decision')).toHaveCount(0);
    expect(user.browserErrors).toEqual([]);
  } finally {
    await disposeUsers(user);
  }
});

test('workspace DM attachment reaches the intended recipient encrypted', async ({ browser }) => {
  const owner = await bootstrapUser(browser, TEST_ACCOUNTS.fileOwner, { surface: 'workspace', testFiles: true });
  const peer = await bootstrapUser(browser, TEST_ACCOUNTS.fileRecipient, { surface: 'workspace', testFiles: true });
  const p = owner.page,
    q = peer.page;
  try {
    await createWorkspaceRoom(p, 'workspace', 'Book club');
    await button(p, 'Invite people').click();
    await p.getByRole('textbox', { name: 'Members', exact: true }).fill(peer.session.npub);
    await button(p, 'Send invitations').click();
    await expect(p.getByRole('dialog')).toBeHidden({ timeout: 40000 });
    const root = p.url().split('/').pop()!;
    await joinWorkspace(q, root);
    await p.locator('.person-row').filter({ hasNotText: '(you)' }).click();
    await expect(p.getByTestId('chat-thread')).toHaveAttribute(
      'data-chat-public-key',
      peer.session.publicKey,
    );
    const blobs = await useTestFileServer(p);
    await button(p, 'Encrypted file').click();
    await p.getByLabel('File', { exact: true }).setInputFiles({
      name: 'reading-list.txt',
      mimeType: 'text/plain',
      buffer: Buffer.from('Meet by the library'),
    });
    await button(p, 'Encrypt and send').click();
    await expect(p.getByRole('dialog')).toBeHidden();
    expect(blobs.size).toBe(1);
    expect([...blobs.values()][0].includes('Meet by the library')).toBe(false);
    await openRequests(q);
    await acceptFirstRequest(q, { publicKey: owner.session.publicKey });
    const ready = q.waitForEvent('download');
    await q.getByRole('button', { name: /Download encrypted file · reading-list/ }).click();
    const file = await ready;
    expect(await (await import('node:fs/promises')).readFile(await file.path(), 'utf8')).toBe(
      'Meet by the library',
    );
  } finally {
    await disposeUsers(owner, peer);
  }
});

test('reopens downloaded workspace history without a relay and resyncs on reconnect', async ({
  browser,
}) => {
  const user = await bootstrapUser(browser, TEST_ACCOUNTS.offlineReader, { surface: 'workspace' });
  const p = user.page;
  try {
    await createWorkspaceRoom(p, 'workspace', 'Local Library');
    await p.getByTestId('message-composer-input').fill('Board minutes are ready');
    await button(p, 'Send message').click();
    await expect(p.getByText('Board minutes are ready', { exact: true }).first()).toBeVisible();
    const id = p.url().split('/').pop()!;
    const account = user.session.publicKey;
    await expect
      .poll(() =>
        p.evaluate(
          async ({ account, id }) => {
            const { readWorkspaceCache } = await import('/src/services/workspaceCache.ts');
            const [event] = await readWorkspaceCache(account, [id + ':anagram-workspace-v1']);
            return !!event?.sig && !event.content.includes('Local Library');
          },
          { account, id },
        ),
      )
      .toBe(true);
    let disconnected = true,
      refused = 0;
    await p.routeWebSocket(/^ws:\/\/127\.0\.0\.1:777[78]\//, (ws) => {
      if (disconnected) {
        refused++;
        ws.close();
      } else ws.connectToServer();
    });
    await p.reload({ waitUntil: 'domcontentloaded' });
    await expect(p.getByRole('heading', { name: 'Local Library' })).toBeVisible();
    await expect(p.getByText('Board minutes are ready', { exact: true }).first()).toBeVisible();
    await expect.poll(() => refused).toBeGreaterThan(0);
    const connectionStatus = async () => {
      await p.locator('.ws.rail').getByRole('button', { name: 'More', exact: true }).click();
      await button(p, 'Connection status').click();
      return p.getByRole('dialog', { name: 'Connection status' });
    };
    await expect(await connectionStatus()).toContainText('No servers connected');
    await button(p, 'Close dialog').click();
    disconnected = false;
    await p.reload({ waitUntil: 'domcontentloaded' });
    await expect(p.getByRole('heading', { name: 'Local Library' })).toBeVisible();
    await expect(await connectionStatus()).toContainText(/Connected to [1-9]/);
    await button(p, 'Check for new messages').click();
    await expect(button(p, 'Check for new messages')).toBeEnabled({ timeout: 30000 });
    await button(p, 'Close dialog').click();
    await p.getByTestId('message-composer-input').fill('Reconnected');
    await button(p, 'Send message').click();
    await expect(p.getByText('Reconnected', { exact: true }).first()).toBeVisible();
    expect(user.browserErrors).toEqual([]);
  } finally {
    await disposeUsers(user);
  }
});

test('channel topic, shared bookmarks and archived history survive reload', async ({ browser }) => {
  const owner = await bootstrapUser(browser, TEST_ACCOUNTS.channelLibrarian, { surface: 'workspace' });
  const p = owner.page;
  try {
    await createWorkspaceRoom(p, 'workspace', 'Library team');
    await createWorkspaceRoom(p, 'channel', 'catalogue');
    await p.locator('.ws.rail .grow').filter({ hasText: 'catalogue' }).click();
    await p.getByTestId('message-composer-input').fill('Keep the original catalogue.');
    await button(p, 'Send message').click();
    const cataloguePost = p
      .locator('article.message-row')
      .filter({ hasText: 'Keep the original catalogue.' });
    await cataloguePost.hover();
    await cataloguePost.getByRole('button', { name: 'Mark as unread' }).click();
    await expect(p.getByLabel('Unread marker', { exact: true })).toBeVisible();
    await p.reload();
    await p.locator('.ws.rail .grow').filter({ hasText: 'general' }).focus();
    await p.keyboard.press('Alt+ArrowUp');
    await expect(p.locator('.thread-header').getByText('#general', { exact: true })).toBeVisible();
    await p.locator('.ws.rail .grow').filter({ hasText: 'general' }).focus();
    await p.keyboard.press('Alt+Shift+ArrowDown');
    await expect(
      p.locator('.thread-header').getByText('#catalogue', { exact: true }),
    ).toBeVisible();
    await button(p, 'Jump to unread marker').click();
    await button(p, 'Mark as read').click();
    await expect(p.getByLabel('Unread marker', { exact: true })).toHaveCount(0);
    await p.getByLabel('Settings for catalogue').click();
    await p.getByLabel('Topic', { exact: true }).fill('Collection reviews');
    await p.getByLabel('Channel alerts').selectOption('mentions');
    await button(p, 'Save settings').click();
    await expect(p.getByRole('dialog')).toBeHidden();
    await expect(p.getByText('Collection reviews', { exact: true }).first()).toBeVisible();
    await button(p, 'Bookmarks').click();
    await p.getByLabel('Bookmark title').fill('Style guide');
    await p.getByLabel('Web address').fill('https://example.org/guide');
    await button(p, 'Add bookmark').click();
    await expect(button(p, 'Style guide')).toBeVisible();
    await button(p, 'Close dialog').click();
    await p.getByLabel('Settings for catalogue').click();
    await expect(p.getByLabel('Channel alerts')).toHaveValue('mentions');
    await button(p, 'Archive channel').click();
    await button(p, 'Confirm archive').click();
    await expect(p.getByRole('dialog')).toBeHidden();
    await p.reload();
    await expect(p.getByText('Archived channel', { exact: true })).toBeVisible();
    await expect(
      p.getByText('Keep the original catalogue.', { exact: true }).first(),
    ).toBeVisible();
    await expect(p.getByTestId('message-composer-input')).toHaveCount(0);
    await p.locator('.ws.rail').getByRole('button', { name: 'More', exact: true }).click();
    await button(p, 'Browse channels').click();
    await button(p, 'Restore #catalogue').click();
    await expect(p.getByTestId('message-composer-input')).toBeVisible();
    await button(p, 'Bookmarks').click();
    await button(p, 'Remove Style guide').click();
    await expect(button(p, 'Style guide')).toHaveCount(0);
    expect(owner.browserErrors).toEqual([]);
  } finally {
    await disposeUsers(owner);
  }
});

test('channel notes, task checklist and personal reminder persist across reloads', async ({
  browser,
}) => {
  const user = await bootstrapUser(browser, TEST_ACCOUNTS.planningTeam, { surface: 'workspace' });
  const p = user.page;
  try {
    await createWorkspaceRoom(p, 'workspace', 'Planning team');
    await button(p, 'Notes').click();
    await button(p, 'Add notes').click();
    await p.getByLabel('Channel notes').fill('Review new releases on Fridays.');
    await button(p, 'Save notes').click();
    await expect(p.getByText('Review new releases on Fridays.', { exact: true })).toBeVisible();
    await button(p, 'Close dialog').click();
    await button(p, '＋ Task').click();
    await p.getByLabel('Task', { exact: true }).fill('Prepare release review');
    await p.getByLabel('Checklist (one item per line)').fill('Gather feedback\nWrite summary');
    await button(p, 'Post task').click();
    await button(p, 'Tasks').first().click();
    await p.getByRole('checkbox', { name: 'Gather feedback' }).check();
    await expect(p.getByRole('dialog')).toContainText('- [x] Gather feedback');
    await button(p, 'Close dialog').click();
    const task = p.locator('article.message-row').filter({ hasText: 'Prepare release review' });
    await task.hover();
    await task.getByRole('button', { name: 'Save', exact: true }).click();
    const nav = p.getByRole('navigation', { name: 'Workspace shortcuts' });
    await nav.getByRole('button', { name: 'Later' }).click();
    await button(p, 'Remind me').click();
    await p.getByLabel('Remind me at').fill('2025-01-15T12:00');
    await button(p, 'Set reminder').click();
    await expect(nav.getByLabel('1 reminder due')).toBeVisible();
    await p.reload();
    await expect(nav.getByLabel('1 reminder due')).toBeVisible();
    await nav.getByRole('button', { name: /Later/ }).click();
    await p.getByLabel('Show saved items').selectOption('Due');
    await expect(button(p, 'Clear reminder')).toBeVisible();
    await button(p, 'Clear reminder').click();
    await expect(p.getByRole('dialog')).not.toContainText('Prepare release review');
    await button(p, 'Close dialog').click();
    await button(p, 'Notes').click();
    await expect(p.getByRole('dialog')).toContainText('Review new releases on Fridays.');
    expect(user.browserErrors).toEqual([]);
  } finally {
    await disposeUsers(user);
  }
});

test('scheduled channel messages reopen, cancel and deliver once on this device', async ({
  browser,
}) => {
  const owner = await bootstrapUser(browser, TEST_ACCOUNTS.scheduleTeam, { surface: 'workspace' });
  const p = owner.page;
  try {
    await createWorkspaceRoom(p, 'workspace', 'Release team');
    const enqueue = async (text: string, seconds: number) => {
      await p.getByTestId('message-composer-input').fill(text);
      await button(p, 'Schedule message').click();
      const when = await p.evaluate((offset) => {
        const date = new Date(Date.now() + offset * 1000);
        return new Date(date.getTime() - date.getTimezoneOffset() * 60000)
          .toISOString()
          .slice(0, 19);
      }, seconds);
      await p.getByLabel('Send at').fill(when);
      await button(p, 'Schedule send').click();
      await expect(p.getByRole('dialog')).toBeHidden();
      await expect(p.getByTestId('message-composer-input')).toHaveValue('');
    };
    const list = async () => {
      await p.locator('.ws.rail').getByRole('button', { name: 'More', exact: true }).click();
      await button(p, 'Scheduled messages').click();
    };
    await enqueue('Cancel the earlier release time.', 3600);
    await p.reload();
    await list();
    await expect(p.getByRole('dialog')).toContainText('Cancel the earlier release time.');
    await button(p, 'Cancel scheduled message').click();
    await expect(p.getByRole('dialog')).toContainText('No scheduled messages');
    await button(p, 'Close dialog').click();
    await enqueue('The release window is open.', 12);
    const second = await owner.context.newPage();
    await second.goto(p.url());
    await expect(second.getByTestId('message-composer-input')).toBeVisible();
    await p.reload();
    const row = p.locator('article.message-row').filter({ hasText: 'The release window is open.' });
    await expect(row).toHaveCount(1, { timeout: 35000 });
    await second.close();
    await p.reload();
    await expect(row).toHaveCount(1);
    await expect(
      p.locator('article.message-row').filter({ hasText: 'Cancel the earlier release time.' }),
    ).toHaveCount(0);
    await list();
    await expect(p.getByRole('dialog')).toContainText('No scheduled messages');
    await button(p, 'Close dialog').click();
    await createWorkspaceRoom(p, 'channel', 'old-releases');
    await p.locator('.ws.rail .grow').filter({ hasText: 'old-releases' }).click();
    await enqueue('Archive before sending.', 12);
    await p.getByLabel('Settings for old-releases').click();
    await button(p, 'Archive channel').click();
    await button(p, 'Confirm archive').click();
    await expect(p.getByRole('dialog')).toBeHidden();
    await list();
    await expect(button(p, 'Dismiss from schedule')).toBeVisible({ timeout: 30000 });
    await button(p, 'Dismiss from schedule').click();
    await expect(p.getByRole('dialog')).toContainText('No scheduled messages');
    await button(p, 'Close dialog').click();
    await expect(
      p.locator('article.message-row').filter({ hasText: 'Archive before sending.' }),
    ).toHaveCount(0);
    expect(owner.browserErrors).toEqual([]);
  } finally {
    await disposeUsers(owner);
  }
});
