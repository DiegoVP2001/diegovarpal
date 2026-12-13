// Vercel Routing Middleware: who gets the Markdown profile instead of the page.
//   1. Any client that asks for Markdown (browsers never send "text/markdown").
//   2. Known AI assistants, recognised by the name in their User-Agent.
// Add "?form" to the address to get the normal page, so an agent with a browser can use the contact form.
export const config = { matcher: ['/', '/es/'] };

// Search-engine indexers (Googlebot, Bingbot, OAI-SearchBot, PerplexityBot, Claude-SearchBot...)
// are left out on purpose: they decide how the site looks in search results.
export const ASSISTANTS = [
  // fetch a page because a person asked
  'ChatGPT-User', 'Claude-User', 'Perplexity-User', 'MistralAI-User', 'meta-externalfetcher', 'Kimi-User', 'Kimi-Agent',
  'Manus-User', 'TongyiBot', 'Google-Agent', 'Gemini-Deep-Research', 'Google-NotebookLM', 'Google-GeminiNotebook',
  'NotebookLM', 'DuckAssistBot', 'PhindBot', 'Amzn-User', 'amazon-QBusiness', 'YiyanBot',
  // vendors with no known on-demand name: only their declared collectors
  'GrokBot', 'xAI-Grok', 'DeepSeekBot', 'ChatGLM-Spider', 'DoubaoBot',
].map((name) => name.toLowerCase());

export function isAssistant(userAgent) {
  const ua = userAgent.toLowerCase();
  return ASSISTANTS.some((name) => ua.includes(name));
}

function quality(accept, type) {
  const entry = accept.split(',').map((part) => part.trim().split(';'))
    .find(([name]) => name.trim().toLowerCase() === type);
  if (!entry) return 0;
  const q = entry.slice(1).map((p) => p.trim()).find((p) => p.startsWith('q='));
  return q ? Number(q.slice(2)) || 0 : 1;
}

export default function middleware(request) {
  const url = new URL(request.url);
  const accept = request.headers.get('accept') || '';
  const markdown = quality(accept, 'text/markdown');
  const asksMarkdown = markdown > 0 && markdown >= quality(accept, 'text/html');
  const assistant = isAssistant(request.headers.get('user-agent') || '');

  // Same as next() from @vercel/functions, without adding a package: serve the page as usual.
  if (url.searchParams.has('form') || !(asksMarkdown || assistant)) {
    return new Response(null, { headers: { 'x-middleware-next': '1' } });
  }

  url.pathname = url.pathname.startsWith('/es') ? '/es/diego.md' : '/diego.md';
  return new Response(null, { headers: { 'x-middleware-rewrite': url.toString(), Vary: 'Accept, User-Agent' } });
}
