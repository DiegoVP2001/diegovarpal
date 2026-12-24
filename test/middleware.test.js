// Run from this folder: node --test
import test from 'node:test';
import assert from 'node:assert/strict';
import middleware from '../middleware.js';

async function visit(path, headers = {}, key = 'k') {
  const calls = [];
  const realFetch = globalThis.fetch;
  if (key) process.env.VISIT_KEY = key; else delete process.env.VISIT_KEY;
  globalThis.fetch = async (url, init) => { calls.push({ url, ...init }); throw new Error('mailbox down'); };
  const waits = [];
  try {
    const res = middleware(new Request('https://site.test' + path, { headers }), { waitUntil: (p) => waits.push(p) });
    await Promise.all(waits);
    return { rewrite: res.headers.get('x-middleware-rewrite'), next: res.headers.get('x-middleware-next'), calls };
  } finally {
    globalThis.fetch = realFetch;
  }
}
const ua = (name, extra = {}) => ({ 'user-agent': `Mozilla/5.0 (compatible; ${name}/1.0)`, ...extra });

test('an assistant gets Markdown on the home pages and is noted', async () => {
  const r = await visit('/es/', ua('ChatGPT-User', { 'x-vercel-ip-country': 'BR' }));
  assert.equal(r.rewrite, 'https://site.test/es/diego.md');
  assert.deepEqual(JSON.parse(r.calls[0].body), { agent: 'ChatGPT-User', path: '/es/', country: 'BR', accept: '' });
  assert.match(r.calls[0].url, /\/visit$/);
});

test('files are served as asked, never swapped for the profile', async () => {
  for (const path of ['/llms.txt', '/es/llms.txt', '/index.md', '/es/index.md', '/diego.json', '/cv/a.pdf', '/kit/a.zip', '/es/diego.md']) {
    const r = await visit(path, ua('Claude-User'));
    assert.equal(r.next, '1', path);
    assert.equal(r.rewrite, null, path);
    assert.equal(r.calls.length, 1, path);
  }
});

test('collectors and search engines are noted and get the normal page', async () => {
  for (const name of ['ClaudeBot', 'GPTBot', 'Googlebot', 'bingbot', 'meta-webindexer']) {
    const r = await visit('/', ua(name));
    assert.equal(r.next, '1', name);
    assert.equal(r.calls.length, 1, name);
  }
});

test('the Accept header is noted, cut to 100 characters, and nothing else from the request', async () => {
  const r = await visit('/', ua('Claude-User', { accept: 'text/html,' + 'x'.repeat(200), cookie: 'a=1', 'x-forwarded-for': '1.2.3.4' }));
  const body = JSON.parse(r.calls[0].body);
  assert.deepEqual(Object.keys(body), ['agent', 'path', 'country', 'accept']);
  assert.equal(body.accept.length, 100);
});

test('an unknown address asked in Markdown gets a Markdown 404, and is not noted', async () => {
  for (const path of ['/nada/', '/es/nada/', '/nada.md']) {
    const res = middleware(new Request('https://site.test' + path, { headers: { accept: 'text/markdown' } }), {});
    assert.equal(res.status, 404, path);
    assert.match(res.headers.get('content-type'), /text\/markdown/);
    assert.match(await res.text(), /llms\.txt/);
  }
});

test('other pages and unknown addresses asked by a browser pass through', async () => {
  for (const [path, accept] of [['/privacy/', 'text/markdown'], ['/es/privacidad/', 'text/html'], ['/nada/', 'text/html']]) {
    const r = await visit(path, { 'user-agent': 'Mozilla/5.0 (compatible; ClaudeBot/1.0)', accept });
    assert.equal(r.next, '1', path);
    assert.equal(r.calls.length, 0, path);
  }
});

test('a person with a browser is never noted', async () => {
  const r = await visit('/', { 'user-agent': 'Mozilla/5.0 Chrome/158.0', accept: 'text/html' });
  assert.equal(r.next, '1');
  assert.equal(r.calls.length, 0);
});

test('without the key nothing is sent and the page behaves the same', async () => {
  const r = await visit('/', ua('Claude-User'), '');
  assert.equal(r.rewrite, 'https://site.test/diego.md');
  assert.equal(r.calls.length, 0);
});

test('the cost page hands its Markdown twin to agents and its normal page to browsers', async () => {
  const agent = await visit('/cuanto-cuesta/', ua('Claude-User'));
  assert.equal(agent.rewrite, 'https://site.test/cuanto-cuesta/index.md');
  const person = await visit('/cuanto-cuesta/', { accept: 'text/html' });
  assert.equal(person.next, '1');
  const file = await visit('/cuanto-cuesta/index.md', { accept: 'text/markdown' });
  assert.equal(file.next, '1');
});
