export type ChannelNotificationMode = 'all' | 'mentions' | 'muted';
export type ChannelNotificationRules = Record<string, Exclude<ChannelNotificationMode, 'all'>>;
const prefix = 'slap.channel-alerts.';
let owner = '';
let cached: ChannelNotificationRules = {};

export function resetChannelNotifications() {
  owner = '';
  cached = {};
}

// Only the delivery filter and conversation identifiers are needed before the
// encrypted workspace preferences arrive. No message bodies or keys go here.
export function channelNotificationMode(account: string, chat: string): ChannelNotificationMode {
  if (!account) return 'all';
  if (account !== owner) {
    owner = account;
    try {
      cached = JSON.parse(localStorage.getItem(prefix + account) || '{}') ?? {};
    } catch {
      cached = {};
    }
  }
  const mode = cached[chat];
  return mode === 'mentions' || mode === 'muted' ? mode : 'all';
}
export function installChannelNotifications(account: string, rules: ChannelNotificationRules = {}) {
  if (!account) return false;
  channelNotificationMode(account, '');
  const encoded = JSON.stringify(rules);
  if (encoded === JSON.stringify(cached)) return false;
  owner = account;
  cached = { ...rules };
  try {
    if (Object.keys(rules).length) localStorage.setItem(prefix + owner, encoded);
    else localStorage.removeItem(prefix + owner);
  } catch {
    /* The active client can still honor the rule when device storage is unavailable. */
  }
  return true;
}
