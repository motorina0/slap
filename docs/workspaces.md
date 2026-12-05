# Using Slap

## Getting started

On the welcome screen, choose **Create a workspace** to start a team or **Join a workspace** to share your invitation address. Pending group invitations appear here. Accepting one opens the team once Slap receives its encrypted workspace directory. Your other available workspaces appear by name. **Restore from backup** opens an encrypted workspace archive. Open **Settings** in the top-right corner to manage your account. Choose **Close** to return. You can also open account settings from inside a workspace and return directly to your channel.

## Teams and channels

Each workspace is a private NIP-171 group that doubles as #general. Its encrypted directory links to separate groups. Switch teams with the selector or initials. Direct messages use the existing NIP-17 path. Existing public Nostr rooms remain available in All chats. NIP-29 is unused.

| Channel | Membership |
| --- | --- |
| Internal | Follows the workspace roster. Use it for team-wide discussions. |
| Private | The owner selects a subset of the workspace. Removing someone from the workspace also removes them from private channels. |
| Shared | Link the same shared group in another workspace. Its owner manages membership separately. Review shared channels explicitly when someone leaves. |

Use Manage workspace to change membership. Once the workspace opens, use Review channel invitations to join some or all of its pending channels. Further invitations can arrive later. Each affected group receives its own update. Removing members rotates the affected group keys. Previously downloaded material stays readable. Changes across groups can finish at different times. If delivery fails, use Resume membership update. Keep recovery phrases separate from the account key. Use one device for administrative changes at a time. Editing the underlying group in another client can leave directory membership out of date.

Recommended relays are opt-in. Members need overlapping reachable relays for discovery and synchronization. Workspace members can see the linked channel identifiers. Each channel's directory requires its own current group key.

## Daily use

- Open Thread on a message. Desktop keeps the conversation visible beside the thread. Phones open it full-screen. Follow a thread to find it under Threads → Following and see replies in Activity. Replies are grouped when their parent is loaded. Choose Show replies to display them inline. Unsent thread replies use the same self-encrypted preferences as channel drafts. Threads follows available reply references and limits traversal to 250 parents.
- Mention an individual with the composer. Define handles under User groups. @channel, @here and team handles expand to explicit mentions of eligible members. @here uses visible online participants in the current channel. More → Set a status saves a short message in your encrypted preferences. Choosing Online, Away or Busy shares it through signed, encrypted presence in the open channel. Choosing Hidden withdraws it. Presence and typing expire when updates stop.
- Search up to 100 matching downloaded messages by text, author, date, conversation and file type. Search covers channels and private conversations with workspace members. The five most recent queries stay in this session. Activity gathers mentions, replies, followed threads, reactions and DMs. Open an item or mark the visible results as read. Select Unread only on this device to filter the feed. A new reaction can make a previously read item unread again. The rail badge counts workspace conversations with unread DMs or unseen reactions. Save channel or direct messages to Later. Copy a message link to open the matching event on a signed-in device that has received it.
- Channel settings include favorites, private categories, notifications, descriptions, header topics and recommended relays. Owners can add shared web links under Bookmarks. Archive a channel in its settings and restore it from More → Browse channels. Archiving hides it from the channel list and closes the Slap composer. Owners can pin multiple messages and restrict displayed announcement authors. Other clients can still publish and read those messages. Treat announcement filtering as a display preference.
- Choose all messages, mentions of you or mute under Channel alerts. Workspace settings can apply the choice to all currently linked channels. Shared channels keep the same rule across teams. Pause message notifications separately from calls. OS delivery still depends on the platform. Unread counts, formatting, code, reactions, message actions and bot keyboards reuse Anagram.
- Open More → Connection status to see how many configured app servers are connected. Expand Server details to inspect individual connections. Check for new messages runs the existing reconnect and synchronization process. Previously downloaded history remains available when the servers are offline.
- Use Huddle for an Iroh audio or video room. The invitation goes into the channel. Screen sharing uses existing call controls on supported devices. Anyone who receives a forwarded invitation can request access.
- Use the plus button in a workspace channel or direct message to share an encrypted file. AES-GCM protects the contents before Blossom upload. The encrypted message carries the key and integrity information. Use Preview to decrypt supported images, audio and video on this device. Under Offline access, choose Keep file offline to retain its authenticated ciphertext on this device. Remove offline copy releases that storage. Sharing the original message grants access. Ordinary uploads outside workspace mode retain Anagram's original behavior.
- Post a task with an optional assignee and due date. Its author can check off individual items, mark the task done or reopen it. Tasks are structured chat messages. The channel owner can maintain a shared plain-text page in Notes. In Later, set a personal reminder on a saved message. Its due badge updates while Slap is open and reappears after sign-in.

### Scheduled messages and unread markers

Open the arrow beside Send to schedule a text message. More → Scheduled messages shows upcoming sends for this workspace on this device. Cancel a message there before delivery starts. The queue opens its encrypted contents when Slap is online with this workspace active. A suspended or closed app catches up when reopened. If the recipient or encryption epoch changes, or delivery is interrupted, review the conversation before sending again. Acknowledged messages use the regular relay delivery indicators and retry controls.

Choose Mark as unread on a workspace message to place a personal marker. The sidebar shows a dot until you choose Mark as read. Jump to unread marker finds the referenced message in downloaded history. The marker synchronizes in encrypted preferences. Alt ↑ or ↓ switches conversations and Alt Shift ↑ or ↓ navigates unread conversations. More → Keyboard shortcuts lists these controls.

## Import, recovery and integrations

Archive reads extracted Slack JSON folders. It stores names, dates, channel labels and message text in a separate searchable local archive. It does not impersonate original authors, migrate Slack accounts or download Slack attachments. Imported history stays on that device unless exported.

Password-protected exports include downloaded channel history, imported archive entries, channel metadata and file references. Optionally include group recovery keys and up to 64 MiB total of previously retained channel files. Restore verifies the ciphertext against the archived messages. Restore imports history into the same workspace archive. If the directory is unavailable, select Open workspace backup on the workspace chooser. Recover owned groups separately through Restore group. Keep a separate copy of the account recovery key. Back up files exceeding the archive limit separately. Large imports and backups need memory proportional to their size.

Automations generates rules for the [standalone bot](../bot-example/workspace/README.md). Each rule maps one incoming webhook or slash command to one action. Configure secrets outside the browser. Invite only trusted bots. They receive the group's messages. Ollama summarizes up to 40 recent messages seen by the running bot. The [other examples](../bot-example/README.md) include polls and interactive buttons.

## Wire format and limits

Directories and personal settings use NIP-78 kind 30078 with NIP-44 encryption. Group identities sign directories encrypted for the current epoch. The account signs and encrypts its own settings, including drafts, saved references and pending membership changes. Signed, encrypted directory and preference events are cached per account for offline access and revalidated on reload. Concurrent edits use replaceable-event ordering. Large directories and preferences are subject to encryption and relay payload limits.

Presence uses an application-specific ephemeral kind 20078 under NIP-01. The group epoch wraps an individually signed signal. File envelopes, directory fields, tasks and presence are Slap conventions. Other clients may show plain message text or ignore those features. Relay operators can observe event metadata. Decrypted history and imported material reside in local browser storage. Review the implementation before handling sensitive production data.

Web sharing uses the current deployment origin. For a native distribution, set `APP_PUBLIC_ORIGIN` to the HTTPS origin serving Slap when building. An unconfigured native package uses the original Anagram entry pages for compatible huddle and public-room links. Slap-only message links become available in that package when its web origin is configured.
