import { signal } from '@preact/signals';

export interface Route {
  parts: string[];
  query: URLSearchParams;
}

function parse(): Route {
  const h = (typeof location !== 'undefined' ? location.hash : '').replace(/^#\/?/, '');
  const [path, q = ''] = h.split('?');
  return { parts: path.split('/').filter(Boolean).map(decodeURIComponent), query: new URLSearchParams(q) };
}

export const route = signal<Route>(parse());

if (typeof window !== 'undefined') {
  window.addEventListener('hashchange', () => {
    route.value = parse();
    window.scrollTo(0, 0);
  });
}

export function go(path: string): void {
  location.hash = '#/' + path.replace(/^\/+/, '');
}

export function back(fallback = ''): void {
  if (history.length > 1) history.back();
  else go(fallback);
}
