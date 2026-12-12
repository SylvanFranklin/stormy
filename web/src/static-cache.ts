/** Cache fingerprinted bundles aggressively; revalidate paths that may change on deployment. */
export function staticCache(path: string, size: number, modifiedMs: number, ifNoneMatch?: string, variant = '') {
  const etag = `W/"${size.toString(16)}-${Math.trunc(modifiedMs).toString(16)}${variant ? `-${variant}` : ''}"`;
  const immutable = /^\/assets\/(?:[\w-]+-[\w-]{8}\.(?:js|css)|board-[\w-]+\.webp)$/.test(path);
  const cacheControl = immutable ? 'public, max-age=31536000, immutable' : 'no-cache';
  const matches = !!ifNoneMatch && ifNoneMatch.split(',').some(value => {
    const tag = value.trim();
    return tag === '*' || tag.replace(/^W\//, '') === etag.replace(/^W\//, '');
  });
  return {etag, cacheControl, matches};
}

/** Prefer the best supported encoding the client accepts; missing headers mean identity. */
export function acceptedCompression(header?: string): ('br' | 'gzip')[] {
  if (!header) return [];
  const values = new Map<string, number>();
  for (const item of header.split(',')) {
    const [name, ...params] = item.trim().toLowerCase().split(';');
    let quality = 1;
    for (const param of params) {
      const match = /^\s*q\s*=\s*(0(?:\.\d{0,3})?|1(?:\.0{0,3})?)\s*$/.exec(param);
      if (match) quality = Number(match[1]);
      else if (/^\s*q\s*=/.test(param)) quality = 0;
    }
    if (name) values.set(name, quality);
  }
  return (['br', 'gzip'] as const).map((name, index) => ({name, index, q:values.get(name) ?? values.get('*') ?? 0}))
    .filter(item => item.q > 0).sort((a,b) => b.q - a.q || a.index - b.index).map(item => item.name);
}
