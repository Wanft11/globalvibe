import assert from 'node:assert/strict';
import { test } from 'node:test';
import { classifyZhihuSignal, classifyRedditSignal, extractBriefFacts } from '../src/domain/community-signal.ts';
import { buildIdeaHubPack } from '../src/domain/idea-hub.ts';

test('classifyZhihuSignal filters PR market reports as background and keeps lived/pain/compliance actionable', () => {
  const prMarket = classifyZhihuSignal({
    title: '全球智能割草机器人市场报告：9.3%年复合增长率开启黄金赛道',
    fullText: '多家研究机构白皮书指出该品类出货量同比增长，某品牌联手五大零售商发布战略合作榜单。',
    contentType: 'Article',
  });
  assert.equal(prMarket.signalTier, 'background');
  assert.equal(prMarket.isPrNoise, true);

  const prRank = classifyZhihuSignal({
    title: '2026割草机品牌排行榜实力推荐',
    fullText: '本文为您整理主流品牌市场规模与市占率趋势分析。',
    contentType: 'Article',
  });
  assert.equal(prRank.signalTier, 'background');

  const livedPain = classifyZhihuSignal({
    title: 'LUBA 3 湿草陡坡实测半年，说说真实缺点和踩坑',
    fullText: '德国院子雨季湿草坡度比较考验抓地力，有几个售后响应慢的细节要注意，另外要注意 CE 认证和 2023/1230 机械指令。',
    contentType: 'Answer',
  });
  assert.equal(livedPain.signalTier, 'actionable');
  assert.ok(livedPain.signalCategories.includes('pain'));
  assert.ok(livedPain.signalCategories.includes('lived_scene'));
  assert.ok(livedPain.signalCategories.includes('compliance'));
});

test('classifyRedditSignal demotes shipping chatter to background and upgrades comment-backed posts to actionable', () => {
  const shippingOnly = classifyRedditSignal({
    title: 'Ordered yesterday, FedEx tracking says delivered today!',
    body: 'Order status finally updated to dispatched, waiting at my door.',
    painSignals: ['Buyer hesitation / Q&A'],
    topComments: [],
  });
  assert.equal(shippingOnly.signalTier, 'background');
  assert.equal(shippingOnly.isShippingOnly, true);

  const commentUpgraded = classifyRedditSignal({
    title: 'Just unboxed my new espresso maker',
    body: 'Finally arrived this afternoon.',
    painSignals: ['Buyer hesitation / Q&A'],
    topComments: [
      {
        author: 'barista_ben',
        body: 'Watch out for thermal drain vs Outin Nano; cold water extraction takes 4 minutes.',
        score: 14,
      },
    ],
  });
  assert.equal(commentUpgraded.signalTier, 'actionable');
  assert.ok(commentUpgraded.signalCategories.includes('competitor'));
  assert.ok(commentUpgraded.signalCategories.includes('pain'));
});

test('buildIdeaHubPack handles backgroundOnly feeds honestly, surfaces topComments in PM insights, and pairs brief specs', () => {
  const facts = extractBriefFacts('Equipped with 99.9Wh TSA carry-on battery, 140W USB-C PD 3.1, Tri-Fusion LiDAR, IPX6 waterproofing.');
  assert.ok(facts.some((f: string) => /99\.9Wh/i.test(f)));
  assert.ok(facts.some((f: string) => /140W/i.test(f)));

  const backgroundHub = buildIdeaHubPack({
    productName: 'AeroMow S1',
    description: '140W fast dock, IPX6 deck wash',
    marketId: 'de',
    marketName: 'Germany',
    redditRadar: {
      source: 'live',
      subreddit: 'lawncare',
      activeQuery: '',
      suggestedQueries: [],
      items: [
        {
          id: 'rd-bg1',
          subreddit: 'lawncare',
          author: 'shipper99',
          title: 'Tracking says delivered today',
          excerpt: 'Estimated delivery was Friday.',
          url: 'https://www.reddit.com/r/lawncare/comments/bg1/tracking/',
          score: 3,
          numComments: 0,
          createdAt: '2026-12-01T00:00:00.000Z',
          painSignals: ['Direct subreddit search'],
          signalTier: 'background',
          proofToken: 'tok-bg1',
        },
      ],
    },
    zhihuInsights: {
      source: 'live',
      activeQuery: 'AeroMow',
      suggestedQueries: ['AeroMow'],
      items: [
        {
          id: 'zh-bg1',
          title: '2026智能园艺市场规模报告：9.3%年复合增长率',
          excerpt: '全球市场规模持续增长，多家机构联手五大零售商发布报告。',
          author: '行业财经',
          contentType: 'Article',
          voteUpCount: 1,
          url: 'https://zhuanlan.zhihu.com/p/bg1',
          signalTier: 'background',
          proofToken: 'tok-zhbg1',
        },
      ],
    },
  });

  // Output B must honestly declare background-only status and never pretend PR/shipping is buyer pain
  assert.equal(backgroundHub.productInsights[0].id, 'pm-insight-fallback-1');
  assert.match(backgroundHub.productInsights[0].painTitle, /background/i);
  // Output A keeps verified spec pairing even in hypothesis mode
  assert.match(backgroundHub.marketingIdeas[0].whyItWorks, /140W|IPX6/);

  const commentBackedHub = buildIdeaHubPack({
    productName: 'LUBA 3 AWD',
    description: 'Tri-Fusion LiDAR + NetRTK with 80% slope AWD climb',
    marketId: 'de',
    marketName: 'Germany',
    redditRadar: {
      source: 'live',
      subreddit: 'MammotionTechnology',
      activeQuery: 'wet grass',
      suggestedQueries: [],
      items: [
        {
          id: 'rd-live1',
          subreddit: 'MammotionTechnology',
          author: 'hans_de',
          title: 'First week experience in heavy rain',
          excerpt: 'Got it out on the lawn yesterday afternoon.',
          url: 'https://www.reddit.com/r/MammotionTechnology/comments/live1/rain/',
          score: 18,
          numComments: 5,
          createdAt: '2026-12-02T00:00:00.000Z',
          painSignals: ['Setup / mapping / firmware pain'],
          signalTier: 'actionable',
          topComments: [
            {
              author: 'mow_vet',
              body: 'Remap zone edges after firmware update if wet grass slips on the 75% slope.',
              score: 9,
            },
          ],
          proofToken: 'tok-live1',
        },
      ],
    },
  });

  assert.notEqual(commentBackedHub.productInsights[0].id, 'pm-insight-fallback-1');
  assert.match(
    `${commentBackedHub.productInsights[0].userFriction} ${commentBackedHub.marketingIdeas[0].whyItWorks}`,
    /Tri-Fusion|NetRTK|80%|remap|wet grass/i,
  );
});
