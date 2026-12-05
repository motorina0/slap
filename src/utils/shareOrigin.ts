import { isTauri } from '@tauri-apps/api/core';

// Web installs share their own origin. Installed clients need the HTTPS origin
// that hosts the same web app. Never share a local WebView address.
export function shareOrigin(
  base = typeof location === 'undefined' ? '' : location.href,
  native = typeof window !== 'undefined' && isTauri(),
  configured = process.env.APP_PUBLIC_ORIGIN,
): string | undefined {
  if (base && !native) {
    const url = new URL(base);
    if (['http:', 'https:'].includes(url.protocol) && !url.hostname.endsWith('tauri.localhost'))
      return url.origin;
  }
  return configuredShareOrigin(configured);
}
export function configuredShareOrigin(configured?: string): string | undefined {
  if (!configured) return;
  const url = new URL(configured);
  if (
    url.protocol !== 'https:' ||
    url.username ||
    url.password ||
    url.pathname !== '/' ||
    url.search ||
    url.hash
  )
    throw new Error('APP_PUBLIC_ORIGIN must be an HTTPS origin.');
  return url.origin;
}
