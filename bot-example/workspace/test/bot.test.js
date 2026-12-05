import test from 'node:test';
import assert from 'node:assert/strict';
import { createHmac } from 'node:crypto';
import { generateSecretKey, getPublicKey } from 'nostr-tools';
import { authenticated, validate, describeEvent, createBot } from '../bot.js';
import { sign, wrap, unwrap, now, rumor } from '../vendor/runtime.js';
const secret = 'a long test secret';
test('provider authentication covers the original bytes', () => {
  const body = '{"test":1}',
    mac = 'sha256=' + createHmac('sha256', secret).update(body).digest('hex');
  for (const [provider, header] of [
    ['github', 'x-hub-signature-256'],
    ['jira', 'x-hub-signature'],
  ]) {
    assert.ok(authenticated(provider, { [header]: mac }, body, secret));
    assert.ok(!authenticated(provider, { [header]: mac }, body + ' ', secret));
  }
  assert.ok(authenticated('gitlab', { 'x-gitlab-token': secret }, body, secret));
  assert.ok(!authenticated('generic', {}, body, ''));
  assert.match(describeEvent('jira', { issue: { key: 'T-1' } }), /T-1/);
  assert.throws(() =>
    validate({
      allowed: [],
      rules: [
        {
          group: 'a'.repeat(64),
          command: '/post',
          action: 'outgoing',
          value: 'https://example.com',
        },
      ],
    }),
  );
});
test('real group tickets, webhook authentication, deduplication and signed command permissions', async (t) => {
  const key = generateSecretKey(),
    owner = generateSecretKey(),
    epoch = generateSecretKey(),
    member = generateSecretKey();
  const group = getPublicKey(owner),
    pub = getPublicKey(key),
    recipient = getPublicKey(epoch);
  const watchers = new Map(),
    data = { groups: {}, seen: {}, outbox: [], startedAt: now() };
  const net = {
    configured: ['ws://127.0.0.1:7777'],
    watch(_, filter, cb) {
      watchers.set(filter()['#p'][0], cb);
      return () => {};
    },
    publish: async () => {},
    close() {},
  };
  process.env.PORT = '0';
  process.env.SECRET_news = secret;
  const bot = createBot(
    { key, data, save() {}, close() {} },
    net,
    validate({
      allowed: [getPublicKey(member)],
      rules: [
        { group, action: 'incoming', source: 'generic', name: 'news' },
        { group, action: 'reply', command: '/echo', value: 'OK {text}' },
        { group, action: 'outgoing', command: '/post', value: 'HOOK_TEST' },
        { group, action: 'summary', command: '/summary' },
      ],
    }),
  );
  t.after(() => bot.close());
  await bot.start();
  const ticket = (to) =>
    sign(
      owner,
      1014,
      [
        ['p', to],
        ['epoch', '0'],
      ],
      Buffer.from(epoch).toString('hex'),
    );
  const { sig, ...invite } = ticket(pub);
  watchers.get(pub)(wrap(invite, owner, pub, [['invitation_proof', sig]]));
  await new Promise(setImmediate);
  assert.ok(data.groups[group]);
  const post = (token) =>
    fetch('http://127.0.0.1:' + bot.server.address().port + '/hooks/news', {
      method: 'POST',
      headers: { authorization: 'Bearer ' + token },
      body: '{"text":"release"}',
    });
  assert.equal((await post('bad')).status, 401);
  assert.equal((await post(secret)).status, 202);
  assert.equal((await post(secret)).status, 202);
  const calls = [];
  process.env.HOOK_TEST = 'https://hooks.example/team';
  t.mock.method(globalThis, 'fetch', async (url, options) => {
    calls.push({ url: String(url), body: JSON.parse(options.body), headers: options.headers });
    return Response.json({ message: { content: 'Test summary' } });
  });
  const deliver = (user, text) => {
    const proof = ticket(getPublicKey(user));
    const tags = [
      ['p', recipient],
      ['h', group],
      ['epoch', '0'],
      ['invited_at', String(proof.created_at)],
      ['invitation_proof', proof.sig],
    ];
    watchers.get(recipient)(wrap(rumor(user, tags, text), user, recipient));
  };
  deliver(generateSecretKey(), '/echo hello');
  deliver(member, '/echo hello');
  deliver(member, 'Review on Friday');
  deliver(member, 'Anagram encrypted file v1\nprivate-key-material');
  deliver(member, '/post approved');
  deliver(member, '/summary');
  await new Promise(setImmediate);
  assert.deepEqual(
    data.outbox.map((x) => unwrap(x.event, epoch).message.content),
    ['release', 'OK hello', 'Webhook delivered.', 'Test summary'],
  );
  assert.equal(calls.length, 2);
  assert.equal(calls[0].url, process.env.HOOK_TEST);
  assert.equal(calls[0].body.text, 'approved');
  assert.equal(calls[0].headers['Idempotency-Key'], calls[0].body.id);
  assert.equal(calls[1].url, 'http://127.0.0.1:11434/api/chat');
  assert.match(JSON.stringify(calls[1].body), /Review on Friday/);
  assert.doesNotMatch(JSON.stringify(calls[1].body), /private-key-material/);
});
