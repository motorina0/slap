import type { Page } from '@playwright/test';

// Exercise the real client-side encryption and download path without a remote blob host.
export async function useTestFileServer(sender: Page, recipient = sender) {
  const origin = 'https://files.example.test';
  const blobs = new Map<string, Buffer>();
  for (const page of new Set([sender, recipient])) {
    await page.route(origin + '/**', async (route) => {
      const req = route.request();
      if (req.method() === 'PUT') {
        const hash = req.headers()['x-sha-256'];
        const bytes = req.postDataBuffer()!;
        blobs.set(hash, bytes);
        await route.fulfill({ status: 201, json: {
          url: origin + '/' + hash, sha256: hash, size: bytes.length, type: 'application/octet-stream',
        } });
      } else {
        const bytes = blobs.get(new URL(req.url()).pathname.slice(1));
        await route.fulfill(bytes ? { body: bytes } : { status: 404 });
      }
    });
  }
  await sender.evaluate(async (url) => {
    const { useNostrStore } = await import('/src/stores/nostrStore.svelte.ts');
    await useNostrStore().saveBlossomServerUrl(url);
  }, origin);
  return blobs;
}
