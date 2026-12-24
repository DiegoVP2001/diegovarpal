// Vercel Routing Middleware: who gets the Markdown profile instead of the page.
//   1. Any client that asks for Markdown (browsers never send "text/markdown").
//   2. Known AI assistants, recognised by the name in their User-Agent.
// Add "?form" to the address to get the normal page, so an agent with a browser can use the contact form.
// It also notes visits from agents and search engines (see "record"). People's browsers are never noted.
import site from './data/site.json' with { type: 'json' };

// The two home pages, the files for agents and the downloads (photos inside /kit/ are not included),
// plus addresses without an extension or ending in .md, to answer "not found" in Markdown.
export const config = {
  matcher: ['/', '/es/', '/index.md', '/es/index.md', '/llms.txt', '/es/llms.txt', '/diego.md', '/es/diego.md', '/diego.json', '/cv/:file', '/kit/:file',
    '/((?!.*\\.).*)', '/(.*)\\.md'],
};

// Only these are noted in the visit log, and only these exist among the addresses above.
const LOGGED = /^\/(es\/)?$|^\/(es\/)?(index\.md|diego\.md|llms\.txt)$|^\/diego\.json$|^\/(cv|kit)\/[^/]+$/;
const OTHER_PAGES = ['/es', '/privacy', '/privacy/', '/es/privacidad', '/es/privacidad/', '/en', '/en/', '/cuanto-cuesta', '/cuanto-cuesta/',
  '/projects', '/projects/', '/es/proyectos', '/es/proyectos/', '/cuanto-cuesta/index.md'];
// Pages outside the home pages that also have a Markdown twin for agents.
const TWINS = { '/cuanto-cuesta': '/cuanto-cuesta/index.md', '/cuanto-cuesta/': '/cuanto-cuesta/index.md' };

const notFound = () => new Response([
  '# Page not found / No encontré esta página', '',
  `- [llms.txt](${site.domain}/llms.txt) · [llms.txt en español](${site.domain}/es/llms.txt)`,
  `- [Profile in Markdown](${site.domain}/diego.md) · [Perfil en Markdown](${site.domain}/es/diego.md)`,
  `- [Website](${site.domain}/) · [Sitio en español](${site.domain}/es/)`, '',
].join('\n'), { status: 404, headers: { 'Content-Type': 'text/markdown; charset=utf-8', Vary: 'Accept' } });

// Search-engine indexers (Googlebot, Bingbot, OAI-SearchBot, PerplexityBot, Claude-SearchBot...)
// are left out on purpose: they decide how the site looks in search results.
export const ASSISTANTS = [
  // fetch a page because a person asked
  'ChatGPT-User', 'Claude-User', 'Perplexity-User', 'MistralAI-User', 'meta-externalfetcher', 'Kimi-User', 'Kimi-Agent',
  'Manus-User', 'TongyiBot', 'Google-Agent', 'Gemini-Deep-Research', 'Google-NotebookLM', 'Google-GeminiNotebook',
  'NotebookLM', 'DuckAssistBot', 'PhindBot', 'Amzn-User', 'amazon-QBusiness', 'YiyanBot',
  // vendors with no known on-demand name: only their declared collectors
  'GrokBot', 'xAI-Grok', 'DeepSeekBot', 'ChatGLM-Spider', 'DoubaoBot',
];

// Collectors and search engines: noted, but they get the normal page.
export const CRAWLERS = [
  'GPTBot', 'OAI-SearchBot', 'ClaudeBot', 'Claude-SearchBot', 'PerplexityBot', 'meta-externalagent', 'meta-webindexer',
  'CCBot', 'Bytespider', 'Amazonbot', 'Applebot', 'Googlebot', 'GoogleOther', 'bingbot', 'DuckDuckBot',
];

const findName = (names, userAgent) => {
  const ua = userAgent.toLowerCase();
  return names.find((name) => ua.includes(name.toLowerCase()));
};

export function isAssistant(userAgent) {
  return findName(ASSISTANTS, userAgent) !== undefined;
}

function quality(accept, type) {
  const entry = accept.split(',').map((part) => part.trim().split(';'))
    .find(([name]) => name.trim().toLowerCase() === type);
  if (!entry) return 0;
  const q = entry.slice(1).map((p) => p.trim()).find((p) => p.startsWith('q='));
  return q ? Number(q.slice(2)) || 0 : 1;
}

// Sends one visit to the mailbox Worker, which adds the time and keeps: agent name, path, country
// and which formats it asked for (the Accept header, cut to 100 characters).
// No IP address. Does nothing without VISIT_KEY, and a failure never touches the response.
function record(context, visit) {
  const key = process.env.VISIT_KEY;
  if (!key) return;
  const sent = fetch(`${site.contact.api}/visit`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${key}` },
    body: JSON.stringify(visit),
    signal: AbortSignal.timeout(3000),
  }).catch(() => {});
  context?.waitUntil?.(sent);
}

export default function middleware(request, context) {
  const url = new URL(request.url);
  const accept = request.headers.get('accept') || '';
  const markdown = quality(accept, 'text/markdown');
  const asksMarkdown = markdown > 0 && markdown >= quality(accept, 'text/html');
  const userAgent = request.headers.get('user-agent') || '';
  const assistant = isAssistant(userAgent);
  const agent = findName(ASSISTANTS, userAgent) || findName(CRAWLERS, userAgent) || (asksMarkdown ? 'asked-for-markdown' : null);
  const twin = TWINS[url.pathname];
  if (twin && (asksMarkdown || assistant)) {
    url.pathname = twin;
    return new Response(null, { headers: { 'x-middleware-rewrite': url.toString(), Vary: 'Accept, User-Agent' } });
  }
  if (!LOGGED.test(url.pathname)) {
    if (asksMarkdown && !OTHER_PAGES.includes(url.pathname)) return notFound();
    return new Response(null, { headers: { 'x-middleware-next': '1' } });
  }
  if (agent) record(context, { agent, path: url.pathname, country: request.headers.get('x-vercel-ip-country') || '', accept: accept.slice(0, 100) });
  const home = url.pathname === '/' || url.pathname === '/es/';

  // Same as next() from @vercel/functions, without adding a package: serve the page as usual.
  if (!home || url.searchParams.has('form') || !(asksMarkdown || assistant)) {
    return new Response(null, { headers: { 'x-middleware-next': '1' } });
  }

  url.pathname = url.pathname.startsWith('/es') ? '/es/diego.md' : '/diego.md';
  return new Response(null, { headers: { 'x-middleware-rewrite': url.toString(), Vary: 'Accept, User-Agent' } });
}
