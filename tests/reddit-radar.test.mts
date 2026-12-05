import { createRequire } from 'node:module';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  buildRedditFallbackPack,
  normalizeRedditItems,
  sanitizeRedditPermalink,
  selectRedditTargets,
} from '../src/domain/reddit-radar.ts';
import { signZhihuSource, verifyZhihuSource } from '../src/domain/zhihu-source-token.ts';

const require = createRequire(import.meta.url);
const fs = require('node:fs');
const path = require('node:path');
const Module = require('node:module');
const ts = require('typescript');

function loadRedditRoutePost(): (req: Request) => Promise<Response> {
  const resolve = Module._resolveFilename;
  Module._resolveFilename = function (name: string, ...args: unknown[]) {
    if (name.startsWith('@/')) {
      const candidate = path.join(process.cwd(), 'src', name.slice(2));
      for (const ext of ['.ts', '.tsx', '.json', '']) {
        if (fs.existsSync(candidate + ext)) return candidate + ext;
      }
    }
    return resolve.call(this, name, ...args);
  };
  require.extensions['.ts'] = (m: NodeModule & { _compile: (code: string, f: string) => void }, f: string) => {
    m._compile(
      ts.transpileModule(fs.readFileSync(f, 'utf8'), {
        compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, esModuleInterop: true },
      }).outputText,
      f,
    );
  };
  return require('../src/app/api/reddit/route.ts').POST;
}

test('selectRedditTargets routes major categories to curated active subreddits', () => {
  const mower = selectRedditTargets({ productName: 'LUBA 3 AWD Robotic Lawn Mower', description: 'RTK mowing' });
  assert.equal(mower.primary.subreddit, 'MammotionTechnology');

  const pb = selectRedditTargets({ productName: '27000mAh 140W Power Bank', productNameZh: '磁吸充电宝' });
  assert.equal(pb.primary.subreddit, 'UsbCHardware');
  assert.equal(pb.primary.query, 'power bank');

  const beauty = selectRedditTargets({ productName: 'RF Red Light Facial Wand', description: 'skincare serum' });
  assert.equal(beauty.primary.subreddit, 'redlighttherapy');

  const coffee = selectRedditTargets({ productName: 'Portable Espresso Maker', description: 'camping coffee' });
  assert.equal(coffee.primary.subreddit, 'espresso');
});

test('sanitizeRedditPermalink validates canonical reddit post URLs and rejects external/invalid links', () => {
  assert.equal(
    sanitizeRedditPermalink('/r/MammotionTechnology/comments/1yc641o/rtk_antenna/', 'MammotionTechnology', '1yc641o'),
    'https://www.reddit.com/r/MammotionTechnology/comments/1yc641o/rtk_antenna/',
  );
  assert.equal(
    sanitizeRedditPermalink('https://i.redd.it/ztb7y80dte5i1.jpeg', 'MammotionTechnology', '1yc5gf2'),
    undefined,
  );
  assert.equal(
    sanitizeRedditPermalink('https://evil.example.com/r/foo/comments/1abcd/bar', 'foo', '1abcd'),
    undefined,
  );
  assert.equal(
    sanitizeRedditPermalink(undefined, 'UsbCHardware', '1ycl5ak'),
    'https://www.reddit.com/r/UsbCHardware/comments/1ycl5ak/',
  );
});

test('normalizeRedditItems deduplicates IDs without poisoning distinct titles, filters bots/deleted, and signs tokens', () => {
  const savedKey = process.env.ZHIHU_ACCESS_SECRET;
  process.env.ZHIHU_ACCESS_SECRET = 'test-signing-secret';
  try {
    const nowSec = Math.floor(Date.now() / 1000);
    const items = normalizeRedditItems(
      [
        {
          id: 'bot1',
          subreddit: 'UsbCHardware',
          author: 'AutoModerator',
          title: 'Weekly Automod Sticky Thread',
          selftext: 'Please post general support questions here.',
          permalink: '/r/UsbCHardware/comments/bot1ab/sticky/',
          created_utc: nowSec,
        },
        {
          id: 'bot2',
          subreddit: 'UsbCHardware',
          author: 'helper_bot',
          title: 'Automated price tracker summary',
          selftext: 'I am an automated helper bot posting price alerts.',
          permalink: '/r/UsbCHardware/comments/bot2ab/price_bot/',
          created_utc: nowSec,
        },
        {
          id: 'bot3',
          subreddit: 'UsbCHardware',
          author: 'RemindMeBot',
          title: 'Reminder confirmation thread',
          selftext: 'Click this link to send a PM to also be reminded.',
          permalink: '/r/UsbCHardware/comments/bot3ab/remind/',
          created_utc: nowSec,
        },
        {
          id: 'del1',
          subreddit: 'UsbCHardware',
          author: '[deleted]',
          title: 'Why did my power bank fail?',
          selftext: '[removed]',
          permalink: '/r/UsbCHardware/comments/del1ab/deleted/',
          created_utc: nowSec,
        },
        {
          id: 'p100',
          subreddit: 'UsbCHardware',
          author: 'traveler_dan',
          title: 'Built-in cables always break first on travel power banks',
          selftext: 'After 4 months the potted USB-C tether started disconnecting in my carry-on.',
          permalink: '/r/UsbCHardware/comments/p100ab/builtin_cables/',
          created_utc: nowSec - 86400 * 3,
          score: 25,
          num_comments: 14,
        },
        {
          id: 'p100',
          subreddit: 'UsbCHardware',
          author: 'dup_user',
          title: 'How reliable is magnetic wireless hold while commuting?',
          selftext: 'This duplicate ID row must be dropped cleanly.',
          permalink: '/r/UsbCHardware/comments/p100ab/dup/',
          created_utc: nowSec,
        },
        {
          id: 'p200',
          subreddit: 'UsbCHardware',
          author: 'real_commuter',
          title: 'How reliable is magnetic wireless hold while commuting?',
          selftext: 'Mine keeps slipping inside my jacket pocket during transit.',
          permalink: '/r/UsbCHardware/comments/p200cd/magnetic_hold/',
          created_utc: nowSec - 86400 * 5,
          score: 8,
          num_comments: 6,
        },
      ],
      {
        subreddit: 'UsbCHardware',
        windowDays: 30,
        signSource: src => signZhihuSource(src),
      },
    );

    assert.equal(items.length, 2);
    assert.deepEqual(new Set(items.map(i => i.id)), new Set(['rd-p100', 'rd-p200']));
    const cableItem = items.find(i => i.id === 'rd-p100')!;
    assert.ok(cableItem.painSignals.includes('Port / Cable friction'));
    assert.ok(cableItem.proofToken);
    assert.equal(
      verifyZhihuSource({
        id: cableItem.id,
        title: cableItem.title,
        url: cableItem.url,
        author: `u/${cableItem.author} · r/${cableItem.subreddit}`,
        excerpt: cableItem.excerpt,
        proofToken: cableItem.proofToken,
      }),
      true,
    );
  } finally {
    if (savedKey === undefined) delete process.env.ZHIHU_ACCESS_SECRET;
    else process.env.ZHIHU_ACCESS_SECRET = savedKey;
  }
});

test('buildRedditFallbackPack returns honest fallback search links with no proof tokens', () => {
  const plan = selectRedditTargets({ productName: 'LUBA 3 AWD' });
  const fb = buildRedditFallbackPack(plan, 'upstream');
  assert.equal(fb.source, 'fallback');
  assert.equal(fb.degradedReason, 'upstream');
  assert.match(fb.items[0].url, /^https:\/\/www\.reddit\.com\/r\/MammotionTechnology\/search\//);
  assert.equal(fb.items[0].proofToken, undefined);
});

test('POST /api/reddit caches live responses, retries without query on 422, and falls back honestly', async () => {
  const POST = loadRedditRoutePost();
  const prevFetch = globalThis.fetch;
  const savedSecret = process.env.ZHIHU_ACCESS_SECRET;
  process.env.ZHIHU_ACCESS_SECRET = 'reddit-route-test-secret';

  try {
    let postCalls = 0;
    let commentCalls = 0;
    const nowSec = Math.floor(Date.now() / 1000);
    globalThis.fetch = async (input: URL | RequestInfo) => {
      const url = new URL(String(input));
      if (url.pathname.includes('/api/comments/search')) {
        commentCalls++;
        assert.equal(url.searchParams.get('link_id'), 'esp1');
        return Response.json({
          data: [
            {
              id: 'c1',
              author: 'alt_camper',
              body: 'Comparing Outin Nano vs manual lever: the heating thermal drain is noticeable.',
              score: 6,
            },
          ],
        });
      }
      postCalls++;
      assert.equal(url.searchParams.get('subreddit'), 'espresso');
      return Response.json({
        data: [
          {
            id: 'esp1',
            subreddit: 'espresso',
            author: 'camper_joe',
            title: 'Portable espresso cleanup frustration at altitude',
            selftext: 'Hard to rinse the filter basket smoothly while dry camping.',
            permalink: '/r/espresso/comments/esp1ab/cleanup/',
            created_utc: nowSec - 86400,
            score: 12,
            num_comments: 4,
          },
        ],
      });
    };

    const makeReq = (body: unknown) =>
      new Request('http://127.0.0.1:3000/api/reddit', {
        method: 'POST',
        headers: { origin: 'http://127.0.0.1:3000', 'content-type': 'application/json' },
        body: JSON.stringify(body),
      });

    const first = (await (await POST(makeReq({ productName: 'Portable Espresso Maker', query: 'cleanup' }))).json()).result;
    assert.equal(first.source, 'live');
    assert.equal(first.items[0].id, 'rd-esp1');
    assert.ok(first.items[0].proofToken);
    assert.equal(first.items[0].topComments?.length, 1);
    assert.equal(first.items[0].signalTier, 'actionable');
    assert.equal(postCalls, 1);
    assert.equal(commentCalls, 1);

    // Repeat identical subreddit+query should hit 15-min cache without calling fetch again
    const cached = (await (await POST(makeReq({ productName: 'Portable Espresso Maker', query: 'cleanup' }))).json()).result;
    assert.equal(cached.source, 'live');
    assert.equal(cached.items[0].topComments?.length, 1);
    assert.equal(postCalls, 1);
    assert.equal(commentCalls, 1);

    // 422 on query triggers 1 clean retry without query
    let retryCalls = 0;
    globalThis.fetch = async (input: URL | RequestInfo) => {
      const url = new URL(String(input));
      if (url.pathname.includes('/api/comments/search')) {
        return new Response('down', { status: 500 });
      }
      retryCalls++;
      if (url.searchParams.get('query')) {
        return new Response('{"error":"Timeout"}', { status: 422 });
      }
      return Response.json({
        data: [
          {
            id: 'mam1',
            subreddit: 'MammotionTechnology',
            author: 'yard_owner',
            title: 'Winter storage prep for RTK antenna',
            selftext: 'Covered cables before frost.',
            permalink: '/r/MammotionTechnology/comments/mam1ab/winter/',
            created_utc: nowSec - 86400,
            score: 9,
            num_comments: 3,
          },
        ],
      });
    };

    const retried = (await (await POST(makeReq({ subreddit: 'MammotionTechnology', query: 'winter storage' }))).json()).result;
    assert.equal(retryCalls, 2);
    assert.equal(retried.source, 'live');
    assert.equal(retried.activeQuery, '');

    // Upstream failure yields honest fallback
    globalThis.fetch = async () => new Response('down', { status: 502 });
    const degraded = (await (await POST(makeReq({ subreddit: 'luxurycandles', query: '' }))).json()).result;
    assert.equal(degraded.source, 'fallback');
    assert.equal(degraded.degradedReason, 'upstream');
    assert.equal(degraded.items[0].proofToken, undefined);

    // Empty query returning empty array retries once cleanly (widened window) and succeeds
    let emptyRetryCalls = 0;
    const oldWithin90dSec = Math.floor(Date.now() / 1000) - 45 * 86400;
    globalThis.fetch = async (input: URL | RequestInfo) => {
      const url = new URL(String(input));
      if (url.pathname.includes('/api/comments/search')) {
        return Response.json({ data: [] });
      }
      emptyRetryCalls++;
      if (emptyRetryCalls === 1) return Response.json({ data: [] });
      return Response.json({
        data: [
          {
            id: 'wid1',
            subreddit: 'pets',
            author: 'dog_owner_22',
            title: 'Automatic feeder jamming after power flicker',
            selftext: 'Had to reset schedule every time electricity blinks.',
            permalink: '/r/pets/comments/wid1ab/feeder/',
            created_utc: oldWithin90dSec,
            score: 7,
            num_comments: 2,
          },
        ],
      });
    };
    const widened = (await (await POST(makeReq({ subreddit: 'pets', query: '' }))).json()).result;
    assert.equal(emptyRetryCalls, 2);
    assert.equal(widened.source, 'live');
    assert.equal(widened.items[0].id, 'rd-wid1');
  } finally {
    globalThis.fetch = prevFetch;
    if (savedSecret === undefined) delete process.env.ZHIHU_ACCESS_SECRET;
    else process.env.ZHIHU_ACCESS_SECRET = savedSecret;
  }
});
