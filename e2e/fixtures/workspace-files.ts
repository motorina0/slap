import { createHash } from 'node:crypto';
import { createServer } from 'node:https';
import type { AddressInfo } from 'node:net';
import type { Page } from '@playwright/test';
import tls from '../../scripts/test-tls.cjs';

// Stream the actual upload. WebKit's interception API omits Blob request bodies.
export async function useTestFileServer(sender: Page) {
  const blobs = new Map<string, Buffer>();
  const allowedOrigin = new URL(sender.url()).origin;
  let origin = '';
  const server = createServer(tls.testTlsCredentials(), async (req, res) => {
    res.setHeader('Access-Control-Allow-Origin', allowedOrigin);
    res.setHeader('Access-Control-Allow-Methods', 'GET, PUT, OPTIONS');
    res.setHeader('Access-Control-Allow-Headers', 'authorization,content-type,x-sha-256');
    if (req.method === 'OPTIONS') {
      res.writeHead(204).end();
      return;
    }
    if (req.method === 'PUT' && req.url === '/upload') {
      const chunks: Buffer[] = [];
      for await (const chunk of req) chunks.push(Buffer.from(chunk));
      const bytes = Buffer.concat(chunks);
      const hash = createHash('sha256').update(bytes).digest('hex');
      if (hash !== req.headers['x-sha-256']) {
        res.writeHead(400).end();
        return;
      }
      blobs.set(hash, bytes);
      res.writeHead(201, { 'content-type': 'application/json' }).end(
        JSON.stringify({
          url: origin + '/' + hash,
          sha256: hash,
          size: bytes.length,
          type: 'application/octet-stream',
        }),
      );
      return;
    }
    const bytes = req.method === 'GET' && blobs.get((req.url ?? '').slice(1));
    if (bytes) res.writeHead(200, { 'content-type': 'application/octet-stream' }).end(bytes);
    else res.writeHead(404).end();
  });
  await new Promise<void>((resolve, reject) => {
    server.once('error', reject);
    server.listen(0, '127.0.0.1', resolve);
  });
  sender.once('close', () => {
    server.closeAllConnections();
    server.close();
  });
  origin = 'https://127.0.0.1:' + (server.address() as AddressInfo).port;
  await sender.evaluate(async (url) => {
    const { useNostrStore } = await import('/src/stores/nostrStore.svelte.ts');
    await useNostrStore().saveBlossomServerUrl(url);
  }, origin);
  return blobs;
}
