import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';
import { test } from 'node:test';
import { NextRequest } from 'next/server.js';

const hooks = registerHooks({
  resolve(specifier, context, next) {
    if (specifier === 'next/server') return next('next/server.js', context);
    if (specifier.startsWith('@/lib/zhihu-')) {
      return next(new URL(`../src/${specifier.slice(2)}.ts`, import.meta.url).href, context);
    }
    return next(specifier, context);
  },
});
const { GET: login } = await import('../src/app/api/auth/zhihu/login/route.ts');
const { GET: callback } = await import('../src/app/api/auth/zhihu/callback/route.ts');
const { GET: me } = await import('../src/app/api/auth/zhihu/me/route.ts');
hooks.deregister();

test('OAuth checks state before exchanging the documented authorization code', async t => {
  const origin = 'https://demo.example';
  const callbackPath = '/api/auth/zhihu/callback';
  const fixture = {
    ZHIHU_OAUTH_APP_ID: 'test-app',
    ZHIHU_OAUTH_APP_SECRET: 'test-key',
    ZHIHU_OAUTH_REDIRECT_URI: origin + callbackPath,
    ZHIHU_OAUTH_PROFILE_URL: 'https://openapi.zhihu.com/test-profile',
    ZHIHU_SESSION_SECRET: 'test-session',
  };
  const original = Object.fromEntries(Object.keys(fixture).map(key => [key, process.env[key]]));
  Object.assign(process.env, fixture);
  t.after(() => {
    for (const [key, value] of Object.entries(original)) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
  });
  const exchange = t.mock.method(globalThis, 'fetch', async (input, init) => {
    if (String(input) === 'https://openapi.zhihu.com/access_token') {
      const params = new URLSearchParams(String(init?.body));
      assert.equal(params.get('app_id'), 'test-app');
      assert.equal(params.get('code'), 'test-code');
      return Response.json({ access_token: 'test-token' });
    }
    assert.equal(String(input), fixture.ZHIHU_OAUTH_PROFILE_URL);
    assert.equal(new Headers(init?.headers).get('Authorization'), 'Bearer test-token');
    return Response.json({ uid: 'test-id', name: 'Test reader' });
  });
  const redirect = await login();
  const authorize = new URL(redirect.headers.get('location')!);
  assert.equal(authorize.origin, 'https://openapi.zhihu.com');
  assert.equal(authorize.searchParams.get('app_id'), 'test-app');
  const state = authorize.searchParams.get('state')!;
  const cookies = { cookie: `gv_zhihu_oauth_state=${state}` };
  const invalid = await callback(new NextRequest(`${origin}${callbackPath}?authorization_code=test-code&state=wrong`, { headers: cookies }));
  assert.match(invalid.headers.get('location') ?? '', /invalid_state/);
  assert.equal(exchange.mock.callCount(), 0);

  const verified = await callback(new NextRequest(`${origin}${callbackPath}?authorization_code=test-code&state=${state}`, { headers: cookies }));
  assert.match(verified.headers.get('location') ?? '', /auth=success/);
  assert.equal(exchange.mock.callCount(), 2);
  const session = verified.cookies.get('gv_zhihu_session');
  assert.ok(session?.httpOnly);
  const user = await me(new NextRequest(origin + '/api/auth/zhihu/me', {
    headers: { cookie: `gv_zhihu_session=${session.value}` },
  }));
  assert.equal((await user.json()).authenticated, true);
});
