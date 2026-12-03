import { test } from 'node:test';
import assert from 'node:assert/strict';
import { isSameOriginPost } from '../src/lib/same-origin.ts';

test('same-origin browser requests work behind the deployment proxy', () => {
  const request = new Request('http://localhost:3300/api/creators', { method: 'POST', headers: { origin: 'https://globalvibe.vercel.app', 'x-forwarded-host': 'globalvibe.vercel.app', 'x-forwarded-proto': 'https', 'sec-fetch-site': 'same-origin' } });
  assert.equal(isSameOriginPost(request), true);
});
test('cross-site, missing and malformed origins are rejected', () => {
  for (const origin of ['', 'null', 'https://untrusted.example']) {
    assert.equal(isSameOriginPost(new Request('https://globalvibe.vercel.app/api/creators', { method: 'POST', headers: origin ? { origin } : {} })), false);
  }
  assert.equal(isSameOriginPost(new Request('https://globalvibe.vercel.app/api/creators', { method: 'POST', headers: { origin: 'https://globalvibe.vercel.app', 'sec-fetch-site': 'same-site' } })), false);
});
