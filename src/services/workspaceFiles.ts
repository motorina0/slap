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

export async function readFile(file: SharedFile, signal?: AbortSignal) {
  const url = new URL(file.url);
  if (
    url.protocol !== 'https:' ||
    url.username ||
    url.password ||
    !Number.isSafeInteger(file.bytes) ||
    file.bytes <= 0 ||
    file.bytes > BLOSSOM_MEDIA_MAX_BYTES
  )
    throw new Error('Invalid file details.');
  const raw = Uint8Array.from(atob(file.key), (c) => c.charCodeAt(0));
  const iv = Uint8Array.from(atob(file.iv), (c) => c.charCodeAt(0));
  if (raw.length !== 32 || iv.length !== 12) throw new Error('Invalid file key.');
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
  if (offset !== data.length || (await sha256HexFromBlob(new Blob([data]))) !== file.hash)
    throw new Error('File verification failed.');
  const key = await crypto.subtle.importKey('raw', raw, 'AES-GCM', false, ['decrypt']);
  const plain = await crypto.subtle.decrypt({ name: 'AES-GCM', iv }, key, data);
  return new Blob([plain], { type: 'application/octet-stream' });
}
