# Workspace bot

In Workspaces → Automations, choose a channel, add rules and download rules.json here.
Review the allowed Nostr public keys (hex). They can run slash commands in the
configured groups. Copy .env.example to .env, set RELAYS to the same relays used
by those groups, then run `npm ci` and `npm start` with Node 24. Invite the
printed npub to each selected group. Keep data/ private. Restart after edits.

- Reply rules can interpolate `{text}` from the command arguments.
- Outgoing rules POST the arguments, author, group and message ID as JSON to
  the configured HTTPS URL. The receiving service can deduplicate by Idempotency-Key.
- Incoming rules listen on loopback. Route HTTPS POST requests to
  `/hooks/NAME`. Set `SECRET_NAME` to a separate random secret of at least
  16 characters for each rule. GitHub signs the raw body with SHA-256 in
  X-Hub-Signature-256, Jira uses X-Hub-Signature, GitLab uses X-Gitlab-Token.
  Generic senders use a Bearer token and a JSON text field. Supply an
  Idempotency-Key for distinct deliveries with identical bodies.
- Summary rules send up to 40 recent messages seen in the current group epoch
  to local Ollama and post the result in that group. Run Ollama with MODEL available.
  The bot can read messages in every group it joins.

Run `npm test` for the local checks. The bundled transport comes from the
Anagram poll example and retains the repository MIT license.
