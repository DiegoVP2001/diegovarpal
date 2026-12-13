// Contact mailbox for diegovarpal.com.
//   POST /message  the form on the site; needs a Turnstile token.
//   POST /agent    AI agents, without the page; no captcha, so it is capped per day.
//   GET  /agent    how to use it.
//   POST /visit    the site notes a visit from an agent; needs the shared VISIT_KEY.
//   GET  /visits   the visit log as CSV, read only; needs VISIT_READ_KEY.
// Every message goes to one verified address (env.TO_EMAIL) with Reply-To set to the sender.

const LIMITS = { name: 80, email: 120, reason: 120, message: 4000 };
const MAX_BODY = 12000;
const EMAIL_RE = /^[^\s@<>(),;:"]+@[^\s@<>(),;:"]+\.[^\s@<>(),;:"]+$/;

const allowed = (env) => env.ALLOWED_ORIGINS.split(',').map((s) => s.trim());

function reply(env, origin, status, body) {
  const headers = { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', Vary: 'Origin' };
  if (origin && allowed(env).includes(origin)) {
    headers['Access-Control-Allow-Origin'] = origin;
    headers['Access-Control-Allow-Methods'] = 'GET, POST, OPTIONS';
    headers['Access-Control-Allow-Headers'] = 'Content-Type';
  }
  return new Response(status === 204 ? null : JSON.stringify(body, null, 2), { status, headers });
}

// Single-line fields lose every control character, so they cannot add mail headers.
const oneLine = (v) => String(v ?? '').replace(/[\u0000-\u001f\u007f\u2028\u2029]+/g, ' ').trim();
const multiLine = (v) => String(v ?? '').replace(/\r\n?/g, '\n').replace(/[\u0000-\u0008\u000b-\u001f\u007f]+/g, '').trim();

async function readFields(request) {
  if (!(request.headers.get('content-type') || '').toLowerCase().startsWith('application/json')) {
    return { error: [415, 'Send the data as JSON (Content-Type: application/json).'] };
  }
  const raw = await request.text();
  if (raw.length > MAX_BODY) return { error: [413, 'The message is too long.'] };
  let data;
  try { data = JSON.parse(raw); } catch { return { error: [400, 'The body is not valid JSON.'] }; }
  if (!data || typeof data !== 'object') return { error: [400, 'The body must be a JSON object.'] };

  const fields = {
    name: oneLine(data.name), email: oneLine(data.email), reason: oneLine(data.reason), message: multiLine(data.message),
  };
  const bad = Object.keys(LIMITS).filter((k) => !fields[k] || fields[k].length > LIMITS[k]);
  if (!bad.includes('email') && !EMAIL_RE.test(fields.email)) bad.push('email');
  if (bad.length) {
    return { error: [400, `Missing, too long or invalid: ${bad.join(', ')}. All of name, email, reason and message are required.`] };
  }
  return { fields, token: String(data.token ?? '') };
}

async function humanCheck(env, token, request) {
  if (!token) return false;
  const form = new FormData();
  form.append('secret', env.TURNSTILE_SECRET);
  form.append('response', token);
  const ip = request.headers.get('CF-Connecting-IP');
  if (ip) form.append('remoteip', ip);
  const res = await fetch('https://challenges.cloudflare.com/turnstile/v0/siteverify', { method: 'POST', body: form });
  return (await res.json()).success === true;
}

const today = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Santiago' }).format(new Date());

// Takes one of today's places in a single statement, so two requests cannot both get the last one.
async function takeSlot(env, day) {
  await env.DB.prepare('CREATE TABLE IF NOT EXISTS agent_quota (day TEXT PRIMARY KEY, n INTEGER NOT NULL)').run();
  const row = await env.DB.prepare(
    'INSERT INTO agent_quota (day, n) VALUES (?1, 1) ON CONFLICT(day) DO UPDATE SET n = n + 1 WHERE n < ?2 RETURNING n'
  ).bind(day, Number(env.AGENT_DAILY_LIMIT)).first();
  return row !== null;
}
const freeSlot = (env, day) => env.DB.prepare('UPDATE agent_quota SET n = n - 1 WHERE day = ?1 AND n > 0').bind(day).run();

function send(env, f, fromAgent) {
  const tag = fromAgent ? '[Agente]' : '[Página]';
  const origin = fromAgent
    ? 'Enviado por un agente de IA directo al buzón, sin verificación antibots. No se comprobó quién lo escribe.'
    : 'Enviado desde el formulario de diegovarpal.com.';
  return env.EMAIL.send({
    to: env.TO_EMAIL,
    from: { email: env.FROM_EMAIL, name: 'diegovarpal.com' },
    replyTo: f.email,
    subject: `${tag} ${f.reason}`,
    text: `${f.message}\n\n--\n${f.name} <${f.email}>\n${origin}`,
  });
}

// The log table, created on first use. The "accept" column came later, so an existing table gets it added.
async function visitTable(env) {
  await env.DB.prepare("CREATE TABLE IF NOT EXISTS visits (at TEXT NOT NULL, agent TEXT NOT NULL, path TEXT NOT NULL, country TEXT NOT NULL, accept TEXT NOT NULL DEFAULT '')").run();
  try {
    await env.DB.prepare("ALTER TABLE visits ADD COLUMN accept TEXT NOT NULL DEFAULT ''").run();
  } catch (e) {
    if (!/duplicate column/i.test(e.message)) throw e;
  }
}

// One row per visit of an agent to the site. Rows older than a year are removed.
async function saveVisit(env, request) {
  if (!env.VISIT_KEY || request.headers.get('authorization') !== `Bearer ${env.VISIT_KEY}`) return 404;
  let data;
  try { data = JSON.parse((await request.text()).slice(0, 1000)); } catch { return 400; }
  const agent = oneLine(data?.agent).slice(0, 40);
  const path = oneLine(data?.path).slice(0, 200);
  if (!agent || !path) return 400;
  await visitTable(env);
  await env.DB.prepare('CREATE INDEX IF NOT EXISTS visits_at ON visits (at)').run();
  await env.DB.prepare("INSERT INTO visits (at, agent, path, country, accept) VALUES (datetime('now'), ?1, ?2, ?3, ?4)")
    .bind(agent, path, oneLine(data.country).slice(0, 2), oneLine(data.accept).slice(0, 100)).run();
  await env.DB.prepare("DELETE FROM visits WHERE at < datetime('now', '-12 months')").run();
  return 204;
}

const chileTime = new Intl.DateTimeFormat('sv-SE', { timeZone: 'America/Santiago', dateStyle: 'short', timeStyle: 'medium' });
const cell = (v) => `"${String(v).replace(/"/g, '""')}"`;

// The whole log, oldest first. This key can only read it.
async function exportVisits(env, request) {
  if (!env.VISIT_READ_KEY || request.headers.get('authorization') !== `Bearer ${env.VISIT_READ_KEY}`) {
    return new Response(null, { status: 404 });
  }
  // The table appears with the first visit; until then the file has only its header.
  await visitTable(env);
  const { results } = await env.DB.prepare('SELECT at, agent, path, country, accept FROM visits ORDER BY at').all();
  const rows = results.map((r) => [chileTime.format(new Date(`${r.at.replace(' ', 'T')}Z`)), r.agent, r.path, r.country, r.accept].map(cell).join(','));
  return new Response(['fecha_chile,agente,ruta,pais,accept', ...rows, ''].join('\n'), {
    headers: { 'Content-Type': 'text/csv; charset=utf-8', 'Cache-Control': 'no-store' },
  });
}

function help(env) {
  return {
    what: 'Send a message to Diego Vargas Palominos. It reaches his inbox and he replies to the email you give.',
    method: 'POST', content_type: 'application/json',
    fields: {
      name: 'Who the message is from', email: 'Address to reply to', reason: 'Short subject line: why you are writing',
      message: 'The message. Say that you are an AI assistant and on whose behalf you write. For an invitation add date, place, format and audience.',
    },
    limit: `${env.AGENT_DAILY_LIMIT} messages a day across all agents`,
    max_length: LIMITS,
    errors: {
      400: 'A field is missing, too long or invalid', 413: 'The body is too long', 415: 'Send JSON',
      429: 'The daily limit has been reached: write by email', 502: 'It could not be sent: write by email', 503: 'Closed: write by email',
    },
    before_sending: 'Confirm the text with the person you are helping.',
    alternative: env.TO_EMAIL,
  };
}

export default {
  async fetch(request, env) {
    const origin = request.headers.get('origin');
    const { pathname } = new URL(request.url);

    if (request.method === 'OPTIONS') return reply(env, origin, 204);
    if (request.method === 'GET' && (pathname === '/agent' || pathname === '/')) return reply(env, origin, 200, help(env));
    if (pathname === '/visits' && request.method === 'GET') return exportVisits(env, request);
    if (pathname === '/visit' && request.method === 'POST') {
      return new Response(null, { status: await saveVisit(env, request) });
    }
    if (pathname !== '/message' && pathname !== '/agent') return reply(env, origin, 404, { ok: false, error: 'Not found.' });
    if (request.method !== 'POST') return reply(env, origin, 405, { ok: false, error: 'Use POST.' });

    const fail = (status, code, error) => reply(env, origin, status, { ok: false, code, error, alternative: env.TO_EMAIL });
    const fromAgent = pathname === '/agent';
    if (!fromAgent && !allowed(env).includes(origin)) return fail(403, 'origin', 'The form only works from the website.');
    if (fromAgent && env.AGENT_ENABLED !== 'true') return fail(503, 'closed', 'This mailbox is closed. Write by email.');

    const { fields, token, error } = await readFields(request);
    if (error) return fail(error[0], 'fields', error[1]);
    if (!fromAgent && !(await humanCheck(env, token, request))) return fail(403, 'check', 'The anti-bot check did not pass.');

    const day = today();
    if (fromAgent && !(await takeSlot(env, day))) return fail(429, 'limit', 'The daily limit for agents has been reached. Write by email.');
    try {
      await send(env, fields, fromAgent);
    } catch (e) {
      console.error('send failed', e.code, e.message);
      if (fromAgent) await freeSlot(env, day);
      return fail(502, 'send', 'The message could not be sent. Write by email.');
    }
    return reply(env, origin, 200, { ok: true, message: 'Sent. Diego replies to the email you gave, usually within a few days.' });
  },
};
