import { savedFile, saveFiles } from './workspaceCache.ts';
import {
  BLOSSOM_MEDIA_MAX_BYTES,
  sha256HexFromBlob,
  uploadBlossomBlob,
} from './blossomUploadService.ts';

export interface SharedFile {
  url: string;
  name: string;
  bytes: number;
  hash: string;
  key: string;
  iv: string;
}

const previewTypes = new Map(
  Object.entries({
    png: 'image/png',
    jpg: 'image/jpeg',
    jpeg: 'image/jpeg',
    gif: 'image/gif',
    webp: 'image/webp',
    avif: 'image/avif',
    mp3: 'audio/mpeg',
    m4a: 'audio/mp4',
    wav: 'audio/wav',
    ogg: 'audio/ogg',
    opus: 'audio/ogg',
    mp4: 'video/mp4',
    webm: 'video/webm',
    mov: 'video/quicktime',
  }),
);
export function mediaTypeForName(name: string) {
  const dot = name.lastIndexOf('.');
  return dot >= 0 ? (previewTypes.get(name.slice(dot + 1).toLowerCase()) ?? '') : '';
}

export async function shareFile(
  file: File,
  options: Parameters<typeof uploadBlossomBlob>[1],
): Promise<SharedFile> {
  if (!file.size || file.size > BLOSSOM_MEDIA_MAX_BYTES)
    throw new Error('Choose a file up to 20 MiB.');
  const key = await crypto.subtle.generateKey({ name: 'AES-GCM', length: 256 }, true, ['encrypt']);
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const cipher = await crypto.subtle.encrypt(
    { name: 'AES-GCM', iv },
    key,
    await file.arrayBuffer(),
  );
  const blob = new File([cipher], 'attachment.bin', { type: 'application/octet-stream' });
  const { descriptor } = await uploadBlossomBlob(blob, options);
  const hash = await sha256HexFromBlob(blob);
  const url = new URL(descriptor.url);
  if (
    descriptor.sha256 !== hash ||
    descriptor.size !== blob.size ||
    url.protocol !== 'https:' ||
    url.username ||
    url.password
  )
    throw new Error('Invalid encrypted upload receipt.');
  return {
    url: url.href,
    name: file.name,
    bytes: file.size,
    hash,
    key: btoa(String.fromCharCode(...new Uint8Array(await crypto.subtle.exportKey('raw', key)))),
    iv: btoa(String.fromCharCode(...iv)),
  };
}

function fileDetails(file: SharedFile) {
  const url = new URL(file.url);
  if (
    url.protocol !== 'https:' ||
    url.username ||
    url.password ||
    !Number.isSafeInteger(file.bytes) ||
    !/^[0-9a-f]{64}$/.test(file.hash) ||
    file.bytes <= 0 ||
    file.bytes > BLOSSOM_MEDIA_MAX_BYTES
  )
    throw new Error('Invalid file details.');
  const raw = Uint8Array.from(atob(file.key), (c) => c.charCodeAt(0));
  const iv = Uint8Array.from(atob(file.iv), (c) => c.charCodeAt(0));
  if (raw.length !== 32 || iv.length !== 12) throw new Error('Invalid file key.');
  return { url, raw, iv };
}

async function fetchCipher(file: SharedFile, url: URL, signal?: AbortSignal) {
  const response = await fetch(url, {
    credentials: 'omit',
    redirect: 'error',
    referrerPolicy: 'no-referrer',
    signal,
  });
  if (!response.ok || !response.body) throw new Error('Download failed.');
  const reader = response.body.getReader();
  const data = new Uint8Array(file.bytes + 16);
  let offset = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      if (offset + value.length > data.length) throw new Error('File exceeds its declared size.');
      data.set(value, offset);
      offset += value.length;
    }
  } finally {
    await reader.cancel().catch(() => {});
  }
  if (offset !== data.length) throw new Error('File verification failed.');
  return new Blob([data]);
}
export async function decryptFile(file: SharedFile, cipher: Blob) {
  const { raw, iv } = fileDetails(file);
  if (cipher.size !== file.bytes + 16 || (await sha256HexFromBlob(cipher)) !== file.hash)
    throw new Error('File verification failed.');
  const key = await crypto.subtle.importKey('raw', raw, 'AES-GCM', false, ['decrypt']);
  const plain = await crypto.subtle.decrypt(
    { name: 'AES-GCM', iv },
    key,
    await cipher.arrayBuffer(),
  );
  return new Blob([plain], { type: 'application/octet-stream' });
}

export async function readFile(
  file: SharedFile,
  signal?: AbortSignal,
  account?: string,
  keep?: () => void,
) {
  const { url } = fileDetails(file);
  if (account) {
    const cached = await savedFile(account, file.hash).catch(() => undefined);
    signal?.throwIfAborted();
    if (cached) {
      try {
        return await decryptFile(file, cached);
      } catch {
        /* Re-fetch a damaged offline copy and verify the replacement. */
      }
    }
  }
  const cipher = await fetchCipher(file, url, signal);
  const bytes = await decryptFile(file, cipher);
  signal?.throwIfAborted();
  if (account && keep) await saveFiles(account, new Map([[file.hash, cipher]]), keep);
  return bytes;
}
