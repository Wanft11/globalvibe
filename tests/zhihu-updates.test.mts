import { test } from 'node:test';
import assert from 'node:assert/strict';
import { zhihuOAuthConfig } from '../src/lib/zhihu-oauth-config.ts';
import { encryptSession, decryptSession } from '../src/lib/zhihu-auth.ts';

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

test('OAuth requires separate application settings and a Zhihu HTTPS profile endpoint', () => {
  const fixture = {
    ZHIHU_OAUTH_APP_ID: 'test-app',
    ZHIHU_OAUTH_APP_SECRET: 'test-key',
    ZHIHU_OAUTH_REDIRECT_URI: 'https://demo.example/api/auth/zhihu/callback',
    ZHIHU_OAUTH_PROFILE_URL: 'https://openapi.zhihu.com/user',
    ZHIHU_SESSION_SECRET: 'test-session',
  };
  const old = Object.fromEntries(Object.keys(fixture).map(key => [key, process.env[key]]));
  try {
    for (const key of Object.keys(fixture)) delete process.env[key];
    assert.equal(zhihuOAuthConfig(), undefined);
    Object.assign(process.env, fixture);
    assert.equal(zhihuOAuthConfig()?.appId, fixture.ZHIHU_OAUTH_APP_ID);
    process.env.ZHIHU_OAUTH_PROFILE_URL = 'https://openapi.zhihu.com.example.org/user';
    assert.equal(zhihuOAuthConfig(), undefined);
  } finally {
    for (const [key, value] of Object.entries(old)) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
  }
});
