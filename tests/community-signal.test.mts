import assert from 'node:assert/strict';
import { test } from 'node:test';
import { classifyZhihuSignal, extractBriefFacts } from '../src/domain/community-signal.ts';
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

test('buildIdeaHubPack excludes background-only Zhihu sources and pairs brief specs', () => {
  const facts = extractBriefFacts('Equipped with 99.9Wh TSA carry-on battery, 140W USB-C PD 3.1, Tri-Fusion LiDAR, IPX6 waterproofing.');
  assert.ok(facts.some((f: string) => /99\.9Wh/i.test(f)));
  assert.ok(facts.some((f: string) => /140W/i.test(f)));

  const backgroundHub = buildIdeaHubPack({
    productName: 'AeroMow S1',
    description: '140W fast dock, IPX6 deck wash',
    marketId: 'de',
    marketName: 'Germany',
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

  assert.equal(backgroundHub.productInsights[0].id, 'pm-insight-fallback-1');
  assert.match(backgroundHub.productInsights[0].painTitle, /background/i);
  assert.deepEqual(backgroundHub.productInsights[0].evidenceSources, []);
  assert.deepEqual(backgroundHub.marketingIdeas[0].evidenceSources, []);
  assert.match(backgroundHub.marketingIdeas[0].whyItWorks, /140W|IPX6/);
});
