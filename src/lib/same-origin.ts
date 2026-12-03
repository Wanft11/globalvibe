/** Compare browser Origin against the public host after a trusted deployment proxy. */
export function isSameOriginPost(request: Request): boolean {
  const url = new URL(request.url);
  const site = request.headers.get('sec-fetch-site');
  if (site && site !== 'same-origin') return false;
  const rawOrigin = request.headers.get('origin');
  if (!rawOrigin) return false;
  const host = request.headers.get('x-forwarded-host')?.split(',')[0]?.trim() || request.headers.get('host') || url.host;
  const protocol = request.headers.get('x-forwarded-proto')?.split(',')[0]?.trim() || url.protocol.replace(/:$/, '');
  try {
    const origin = new URL(rawOrigin).origin;
    return origin === url.origin || origin === `${protocol}://${host}`;
  } catch { return false; }
}
