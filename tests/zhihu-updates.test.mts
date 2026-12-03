import { test } from 'node:test';
import assert from 'node:assert/strict';
import { encryptSession, decryptSession } from '../src/lib/zhihu-auth.ts';
import { fetchComplianceGlobalSearch } from '../src/lib/zhihu-global-search.ts';

test('session encryption rejects tampering, expired sessions and missing production secrets', () => {
  const saved = { NODE_ENV: process.env.NODE_ENV, ZHIHU_SESSION_SECRET: process.env.ZHIHU_SESSION_SECRET, ZHIHU_ACCESS_SECRET: process.env.ZHIHU_ACCESS_SECRET };
  try {
    Object.assign(process.env, { NODE_ENV: 'production', ZHIHU_SESSION_SECRET: 'test-only-session-secret' });
    const user = { uid: 'test', name: 'Test', avatar: '', loggedInAt: Date.now() };
    const encrypted = encryptSession(user);
    assert.deepEqual(decryptSession(encrypted), user);
    const bytes = Buffer.from(encrypted, 'base64url'); bytes[30] ^= 1;
    assert.equal(decryptSession(bytes.toString('base64url')), null);
    assert.equal(decryptSession(encryptSession({ ...user, loggedInAt: Date.now() - 8 * 86400_000 })), null);
    delete process.env.ZHIHU_SESSION_SECRET; delete process.env.ZHIHU_ACCESS_SECRET;
    assert.throws(() => encryptSession(user), /Configure/);
  } finally {
    for (const [key, value] of Object.entries(saved)) { if (value === undefined) delete process.env[key]; else process.env[key] = value; }
  }
});

test('global search uses host/time filters, caches default requests and removes misleading hosts', async () => {
  const fetchBefore = globalThis.fetch;
  const keyBefore = process.env.ZHIHU_ACCESS_KEY, secretBefore = process.env.ZHIHU_ACCESS_SECRET;
  let calls = 0;
  process.env.ZHIHU_ACCESS_KEY = 'test-key'; process.env.ZHIHU_ACCESS_SECRET = 'test-secret';
  globalThis.fetch = async input => {
    calls++;
    const url = new URL(String(input));
    assert.ok(url.searchParams.get('Filter')?.includes('host=="fda.gov"'));
    assert.ok(url.searchParams.get('Filter')?.includes('publish_time>='));
    return Response.json({ data: [{ id: 'real', title: 'Reference', url: 'https://www.fda.gov/example', snippet: 'Reference' }, { id: 'fake', url: 'https://fda.gov.example.com/fake' }, { id: 'bad', url: 'javascript:alert(1)' }] });
  };
  try {
    const first = await fetchComplianceGlobalSearch({ market: 'US', categoryKeywords: 'test fixture' });
    const second = await fetchComplianceGlobalSearch({ market: 'US', categoryKeywords: 'test fixture' });
    assert.deepEqual(first.map(item => item.id), ['real']); assert.deepEqual(second, first); assert.equal(calls, 1);
  } finally {
    globalThis.fetch = fetchBefore;
    if (keyBefore === undefined) delete process.env.ZHIHU_ACCESS_KEY; else process.env.ZHIHU_ACCESS_KEY = keyBefore;
    if (secretBefore === undefined) delete process.env.ZHIHU_ACCESS_SECRET; else process.env.ZHIHU_ACCESS_SECRET = secretBefore;
  }
});
