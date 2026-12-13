// node --test   (no packages: the bindings are replaced by small fakes)
import test from 'node:test';
import assert from 'node:assert/strict';
import worker from '../src/index.js';

function setup(extra = {}) {
  const sent = [];
  let n = 0;
  const env = {
    ALLOWED_ORIGINS: 'https://diegovarpal.com', TO_EMAIL: 'me@example.com', FROM_EMAIL: 'contacto@diegovarpal.com',
    TURNSTILE_SECRET: 'x', AGENT_DAILY_LIMIT: '8', AGENT_ENABLED: 'true',
    EMAIL: { send: async (m) => { sent.push(m); return { messageId: '1' }; } },
    DB: {
      prepare: (sql) => ({
        run: async () => { if (sql.startsWith('UPDATE')) n--; },
        bind: (_day, max) => ({
          first: async () => (n < max ? { n: ++n } : null),
          run: async () => { n--; },
        }),
      }),
    },
    ...extra,
  };
  return { env, sent, used: () => n };
}

const good = { name: 'Ana', email: 'ana@colegio.cl', reason: 'Charla', message: 'Hola' };
const post = (path, body, headers = {}) => new Request('https://contact.test' + path, {
  method: 'POST', headers: { 'content-type': 'application/json', ...headers },
  body: typeof body === 'string' ? body : JSON.stringify(body),
});

test('agent message is sent with Reply-To and the [Agente] tag', async () => {
  const { env, sent } = setup();
  const res = await worker.fetch(post('/agent', good), env);
  assert.equal(res.status, 200);
  assert.equal(sent[0].replyTo, 'ana@colegio.cl');
  assert.equal(sent[0].to, 'me@example.com');
  assert.equal(sent[0].subject, '[Agente] Charla');
});

test('the ninth agent message of the day is refused and names the email', async () => {
  const { env, sent } = setup();
  for (let i = 0; i < 8; i++) assert.equal((await worker.fetch(post('/agent', good), env)).status, 200);
  const res = await worker.fetch(post('/agent', good), env);
  assert.equal(res.status, 429);
  assert.equal((await res.json()).alternative, 'me@example.com');
  assert.equal(sent.length, 8);
});

test('invalid messages are refused and do not use the daily limit', async () => {
  const { env, sent, used } = setup();
  for (const body of [{ ...good, email: 'nope' }, { ...good, reason: '' }, { ...good, message: 'a'.repeat(4001) }, 'not json', 'null']) {
    assert.equal((await worker.fetch(post('/agent', body), env)).status, 400);
  }
  const text = post('/agent', good, { 'content-type': 'text/plain' });
  assert.equal((await worker.fetch(text, env)).status, 415);
  assert.equal(sent.length, 0);
  assert.equal(used(), 0);
});

test('line breaks cannot reach the subject', async () => {
  const { env, sent } = setup();
  await worker.fetch(post('/agent', { ...good, reason: 'Hola\r\nBcc: x@y.z' }), env);
  assert.ok(!/[\r\n]/.test(sent[0].subject));
});

test('a failed send gives the place back', async () => {
  const { env, used } = setup({ EMAIL: { send: async () => { throw new Error('boom'); } } });
  assert.equal((await worker.fetch(post('/agent', good), env)).status, 502);
  assert.equal(used(), 0);
});

test('the switch closes only the agent mailbox', async () => {
  const { env } = setup({ AGENT_ENABLED: 'false' });
  assert.equal((await worker.fetch(post('/agent', good), env)).status, 503);
});

test('the form needs the site origin and a passing Turnstile check', async () => {
  const { env, sent } = setup();
  const realFetch = globalThis.fetch;
  try {
    const site = { origin: 'https://diegovarpal.com' };
    assert.equal((await worker.fetch(post('/message', { ...good, token: 't' }), env)).status, 403);
    assert.equal((await worker.fetch(post('/message', good, site), env)).status, 403);
    globalThis.fetch = async () => new Response('{"success":false}');
    assert.equal((await worker.fetch(post('/message', { ...good, token: 't' }, site), env)).status, 403);
    globalThis.fetch = async () => new Response('{"success":true}');
    const res = await worker.fetch(post('/message', { ...good, token: 't' }, site), env);
    assert.equal(res.status, 200);
    assert.equal(res.headers.get('access-control-allow-origin'), site.origin);
    assert.equal(sent.length, 1);
    assert.equal(sent[0].subject, '[Página] Charla');
  } finally {
    globalThis.fetch = realFetch;
  }
});

test('other sites get no CORS permission, and GET explains the mailbox', async () => {
  const { env } = setup();
  const pre = await worker.fetch(new Request('https://contact.test/agent', { method: 'OPTIONS', headers: { origin: 'https://evil.example' } }), env);
  assert.equal(pre.headers.get('access-control-allow-origin'), null);
  const info = await worker.fetch(new Request('https://contact.test/agent'), env);
  assert.equal(info.status, 200);
  assert.match((await info.json()).limit, /^8 /);
});
