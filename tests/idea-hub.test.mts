import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import ts from 'typescript';
import { buildIdeaHubPack } from '../src/domain/idea-hub.ts';

function loadBuildProductInsightMarkdown(): typeof import('../src/lib/export-product-insights.ts').buildProductInsightMarkdown {
  const filePath = path.join(process.cwd(), 'src/lib/export-product-insights.ts');
  const transpiled = ts.transpileModule(fs.readFileSync(filePath, 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  }).outputText;
  const mod = { exports: {} as { buildProductInsightMarkdown: typeof import('../src/lib/export-product-insights.ts').buildProductInsightMarkdown } };
  const fn = new Function('exports', 'module', transpiled);
  fn(mod.exports, mod);
  return mod.exports.buildProductInsightMarkdown;
}

test('buildIdeaHubPack converts live Reddit + Zhihu posts into Output A marketing angles and Output B PM insights', () => {
  const pack = buildIdeaHubPack({
    productName: 'LUBA 3 AWD',
    productNameZh: '全驱割草机器人',
    marketId: 'eu',
    marketName: 'Europe (EU)',
    nowDate: new Date('2026-12-04T12:00:00Z'),
    redditRadar: {
      source: 'live',
      subreddit: 'MammotionTechnology',
      activeQuery: '',
      suggestedQueries: [],
      items: [
        {
          id: 'rd-1ybsczl',
          subreddit: 'MammotionTechnology',
          title: 'Quick tip that saved me from remapping 6 zones after updating the app',
          excerpt: 'Lost custom perimeter zones right after firmware update unless backed up carefully.',
          url: 'https://www.reddit.com/r/MammotionTechnology/comments/1ybsczl/quick_tip/',
          author: 'No-Juggernaut-3309',
          score: 8,
          numComments: 5,
          painSignals: ['Setup / Signal friction'],
          proofToken: 'tok-reddit',
        },
        {
          id: 'rd-1yc641o',
          subreddit: 'MammotionTechnology',
          title: 'Rtk antenna winter storage',
          excerpt: 'Should I disconnect the RTK cable caps before snow and freezing weather?',
          url: 'https://www.reddit.com/r/MammotionTechnology/comments/1yc641o/rtk_antenna_winter_storage/',
          author: 'bigalmccabe',
          score: 1,
          num_comments: 10,
          painSignals: ['Seasonal / Storage'],
        },
        {
          id: 'rd-1y4c52t',
          subreddit: 'MammotionTechnology',
          title: 'Drop mow battery question',
          excerpt: 'Does mowing wet grass affect overall battery drain on steep slopes?',
          url: 'https://www.reddit.com/r/MammotionTechnology/comments/1y4c52t/drop_mow_battery_question/',
          author: 'hillside_user',
          score: 3,
          numComments: 7,
          painSignals: ['Battery / Thermal'],
        },
      ],
    },
    zhihuInsights: {
      source: 'live',
      activeQuery: '欧盟 割草机器人 产品认证 检测报告 出口合规',
      suggestedQueries: ['欧洲日常 割草机器人 使用体验', '欧盟 割草机器人 产品认证 检测报告 出口合规'],
      items: [
        {
          id: 'zh-1',
          title: '倒计时预警!EU 2023/1230 新机械法规落地',
          excerpt: '出口欧盟联网机械新增安全要求与CE合规审核要点。',
          url: 'https://zhuanlan.zhihu.com/p/2110796893261505072',
          author: 'CTC华商检测',
          contentType: 'Article',
          voteUpCount: 12,
          commentCount: 2,
          proofToken: 'tok-zhihu',
        },
      ],
    },
  });

  assert.equal(pack.liveSourceCount, 4);
  assert.equal(pack.marketingIdeas.length, 3);
  assert.equal(pack.marketingIdeas[0].recommendedChannel, 'TikTok');
  assert.match(pack.marketingIdeas[0].hookPreview, /6 saved lawn zones|remapping/i);
  assert.equal(pack.marketingIdeas[1].seasonalContext, 'Holiday Gifting & Winter Storage');

  assert.ok(pack.productInsights.length >= 2);
  assert.equal(pack.productInsights[0].priority, 'P0');
  assert.match(pack.productInsights[0].painTitle, /zone loss|winter/i);
  assert.ok(pack.productInsights.some(card => card.evidenceSources.some(s => s.platform === 'zhihu')));
  assert.ok(!pack.productInsights.some(card => /99\.9Wh TSA/i.test(card.pmOpportunity)));

  const buildMd = loadBuildProductInsightMarkdown();
  const md = buildMd({
    productName: 'LUBA 3 AWD',
    marketName: 'Europe (EU)',
    ideaHub: pack,
    generatedAt: '2026-12-04T00:00:00Z',
  });
  assert.match(md, /LUBA 3 AWD — Product & R&D Insight Brief/);
  assert.match(md, /https:\/\/www\.reddit\.com\/r\/MammotionTechnology\/comments\/1ybsczl\/quick_tip\//);
  assert.match(md, /https:\/\/zhuanlan\.zhihu\.com\/p\/2110796893261505072/);
});

test('buildIdeaHubPack never mislabels fallback links as live pain points or authentic buyer objections', () => {
  const pack = buildIdeaHubPack({
    productName: 'LUBA 3 AWD',
    marketId: 'eu',
    marketName: 'Europe (EU)',
    nowDate: new Date('2026-12-04T12:00:00Z'),
    redditRadar: {
      source: 'fallback',
      degradedReason: 'upstream',
      subreddit: 'MammotionTechnology',
      activeQuery: '',
      suggestedQueries: [],
      items: [
        {
          id: 'rd-fb-mammotiontechnology-1',
          subreddit: 'MammotionTechnology',
          title: 'Search r/MammotionTechnology recent 30-day buyer discussions (setup & issues)',
          excerpt: 'Live Reddit mirror temporarily degraded (upstream). Open r/MammotionTechnology directly.',
          url: 'https://www.reddit.com/r/MammotionTechnology/search/?q=issue&restrict_sr=1&t=month',
          author: 'r/MammotionTechnology',
          score: 0,
          numComments: 0,
          painSignals: ['Direct subreddit search'],
        },
      ],
    },
  });

  assert.equal(pack.liveSourceCount, 0);
  assert.equal(pack.productInsights.length, 1);
  assert.equal(pack.productInsights[0].id, 'pm-insight-fallback-1');
  assert.ok(!/真实一线痛点|validate this live thread/i.test(pack.productInsights[0].painTitleZh + pack.productInsights[0].pmOpportunity));
  assert.ok(!/authentic buyer objection|真实讨论痛点/i.test(pack.marketingIdeas[0].whyItWorks + pack.marketingIdeas[0].whyItWorksZh));
});
