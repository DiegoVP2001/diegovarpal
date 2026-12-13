// Vercel Routing Middleware: agents that ask for Markdown on a page get the Markdown profile.
// Browsers never send "text/markdown", so people keep seeing the normal page.
export const config = { matcher: ['/', '/es/'] };

function quality(accept, type) {
  const entry = accept.split(',').map((part) => part.trim().split(';'))
    .find(([name]) => name.trim().toLowerCase() === type);
  if (!entry) return 0;
  const q = entry.slice(1).map((p) => p.trim()).find((p) => p.startsWith('q='));
  return q ? Number(q.slice(2)) || 0 : 1;
}

export default function middleware(request) {
  const accept = request.headers.get('accept') || '';
  const markdown = quality(accept, 'text/markdown');
  // Same as next() from @vercel/functions, without adding a package: serve the page as usual.
  if (markdown === 0 || markdown < quality(accept, 'text/html')) {
    return new Response(null, { headers: { 'x-middleware-next': '1' } });
  }

  const url = new URL(request.url);
  url.pathname = url.pathname.startsWith('/es') ? '/es/diego.md' : '/diego.md';
  return new Response(null, { headers: { 'x-middleware-rewrite': url.toString(), Vary: 'Accept' } });
}
