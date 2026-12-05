import { describe, expect, it } from 'vitest';
import {
  addScheduled,
  changeScheduled,
  listScheduled,
  type ScheduledMessage,
} from '#src/services/workspaceSchedule.ts';

describe('device schedule', () => {
  it('only claims due messages once across tabs and retains uncertain sends for review', async () => {
    const owner = 'a'.repeat(64),
      space = 'b'.repeat(64);
    const entry: ScheduledMessage = {
      id: crypto.randomUUID(),
      space,
      at: Date.now() - 10,
      ciphertext: 'sealed',
      state: 'queued',
    };
    await addScheduled(owner, entry);
    expect(await listScheduled('c'.repeat(64), space)).toEqual([]);
    const claims = await Promise.all([
      changeScheduled(owner, entry.id, 'queued', 'claim'),
      changeScheduled(owner, entry.id, 'queued', 'claim'),
    ]);
    expect(claims.sort()).toEqual([false, true]);
    expect(await changeScheduled(owner, entry.id, 'queued', 'remove')).toBe(false);
    expect(await listScheduled(owner, space)).toEqual([{ ...entry, state: 'review' }]);
    expect(await changeScheduled(owner, entry.id, 'review', 'remove')).toBe(true);
  });
  it('cancels a future message without making it eligible to send', async () => {
    const owner = 'd'.repeat(64),
      space = 'e'.repeat(64);
    const id = crypto.randomUUID();
    await addScheduled(owner, {
      id,
      space,
      at: Date.now() + 3600000,
      ciphertext: 'sealed',
      state: 'queued',
    });
    expect(await changeScheduled(owner, id, 'queued', 'claim')).toBe(false);
    expect(await changeScheduled(owner, id, 'queued', 'remove')).toBe(true);
    expect(await listScheduled(owner, space)).toEqual([]);
  });
});
