// node --test   (no packages: the bindings are replaced by small fakes)
import test from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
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

// A small D1 look-alike over a real SQLite in memory, so the SQL of the visit log really runs.
function sqliteD1() {
  const db = new DatabaseSync(':memory:');
  const query = (sql, args = []) => ({
    all: async () => ({ results: db.prepare(sql).all() }),
    run: async () => db.prepare(sql.replace(/\?(\d)/g, ':p$1')).run(...(args.length ? [Object.fromEntries(args.map((v, i) => [`p${i + 1}`, v]))] : [])),
    bind: (...values) => query(sql, values),
  });
  return { db, d1: { prepare: (sql) => query(sql) } };
}

test('a visit is kept with the key, without it the door does not exist, and old rows go', async () => {
  const { db, d1 } = sqliteD1();
  const { env, sent } = setup({ DB: d1, VISIT_KEY: 'secret' });
  const visit = { agent: 'ClaudeBot', path: '/llms.txt', country: 'US', ip: '1.2.3.4' };
  const auth = { authorization: 'Bearer secret' };

  assert.equal((await worker.fetch(post('/visit', visit), env)).status, 404);
  assert.equal((await worker.fetch(post('/visit', visit, { authorization: 'Bearer no' }), env)).status, 404);
  assert.equal((await worker.fetch(post('/visit', visit, auth), { ...env, VISIT_KEY: undefined })).status, 404);
  assert.equal((await worker.fetch(post('/visit', 'not json', auth), env)).status, 400);
  assert.equal((await worker.fetch(post('/visit', visit, auth), env)).status, 204);

  db.prepare("INSERT INTO visits VALUES (datetime('now', '-13 months'), 'old', '/', '', '')").run();
  assert.equal((await worker.fetch(post('/visit', visit, auth), env)).status, 204);
  const rows = db.prepare('SELECT agent, path, country FROM visits').all().map((r) => ({ ...r }));
  assert.deepEqual(rows, [1, 2].map(() => ({ agent: 'ClaudeBot', path: '/llms.txt', country: 'US' })));
  assert.equal(sent.length, 0);
});

test('a log from before the Accept column gets it, and keeps its rows', async () => {
  const { db, d1 } = sqliteD1();
  const { env } = setup({ DB: d1, VISIT_KEY: 'write', VISIT_READ_KEY: 'read' });
  db.exec("CREATE TABLE visits (at TEXT NOT NULL, agent TEXT NOT NULL, path TEXT NOT NULL, country TEXT NOT NULL); INSERT INTO visits VALUES (datetime('now'), 'before', '/', 'CL')");
  const auth = { authorization: 'Bearer write' };
  const res = await worker.fetch(post('/visit', { agent: 'Claude-User', path: '/', accept: 'text/html' }, auth), env);
  assert.equal(res.status, 204);
  const rows = db.prepare('SELECT agent, accept FROM visits ORDER BY rowid').all().map((r) => ({ ...r }));
  assert.deepEqual(rows, [{ agent: 'before', accept: '' }, { agent: 'Claude-User', accept: 'text/html' }]);
});

test('the log is read only with its own key, as CSV in Chile time', async () => {
  const { db, d1 } = sqliteD1();
  const { env } = setup({ DB: d1, VISIT_KEY: 'write', VISIT_READ_KEY: 'read' });
  const get = (key, e = env) => worker.fetch(new Request('https://contact.test/visits', { headers: { authorization: `Bearer ${key}` } }), e);

  assert.equal((await get('write')).status, 404);
  assert.equal((await get('read', { ...env, VISIT_READ_KEY: undefined })).status, 404);
  assert.equal(await (await get('read')).text(), 'fecha_chile,agente,ruta,pais,accept\n');

  db.prepare("INSERT INTO visits VALUES ('2026-12-14 02:00:00', 'ClaudeBot', '/cv/a\"b', 'US', 'text/html')").run();
  assert.equal((await (await get('read')).text()).split('\n')[1], '"2026-12-13 23:00:00","ClaudeBot","/cv/a""b","US","text/html"');
  // The read key opens nothing else.
  const write = post('/visit', { agent: 'x', path: '/' }, { authorization: 'Bearer read' });
  assert.equal((await worker.fetch(write, env)).status, 404);
});
