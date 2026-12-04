import { useEffect, useState } from 'react';

/** Minimal hash router – works on any static host and offline (no server rewrites needed). */
export function useRoute(): string[] {
  const parse = () => (location.hash.replace(/^#\/?/, '').split('?')[0] || '').split('/').filter(Boolean);
  const [parts, setParts] = useState(parse);
  useEffect(() => {
    const on = () => {
      setParts(parse());
      window.scrollTo(0, 0);
    };
    window.addEventListener('hashchange', on);
    return () => window.removeEventListener('hashchange', on);
  }, []);
  return parts;
}

export function go(path: string) {
  location.hash = path.startsWith('#') ? path : '#/' + path.replace(/^\//, '');
}

export function back(fallback = '') {
  if (history.length > 1) history.back();
  else go(fallback);
}
