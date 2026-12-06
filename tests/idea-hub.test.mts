import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import ts from 'typescript';
import type { ZhihuInsightPack } from '../src/domain/types.ts';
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

test('Zhihu drives creative evidence, R&D pain sources and the exported brief', () => {
  const pack = buildIdeaHubPack({
    productName: 'LUBA 3 AWD',
    marketId: 'eu',
    marketName: 'Europe (EU)',
    nowDate: new Date('2026-12-04T12:00:00Z'),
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

  assert.equal(pack.liveSourceCount, 1);
  assert.equal(pack.marketingIdeas.length, 3);
  assert.equal(pack.marketingIdeas[0].recommendedChannel, 'TikTok');
  assert.equal(pack.marketingIdeas[1].seasonalContext, 'Holiday Gifting & Winter Storage');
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
  const painFlip = pack.marketingIdeas.find(idea => idea.id === 'idea-pain-flip');
  assert.deepEqual(painFlip?.evidenceSources.map(source => source.platform), ['zhihu']);
  assert.ok(pack.marketingIdeas.every(idea => idea.evidenceSources.every(source => source.platform === 'zhihu')));
  assert.ok(pack.productInsights.every(card => card.evidenceSources.every(source => source.platform === 'zhihu')));
  assert.doesNotMatch(md, /reddit/i);
  assert.match(md, /https:\/\/zhuanlan\.zhihu\.com\/p\/2110796893261505072/);
});

test('buildIdeaHubPack never mislabels fallback links as live pain points or authentic buyer objections', () => {
  const pack = buildIdeaHubPack({
    productName: 'LUBA 3 AWD',
    marketId: 'eu',
    marketName: 'Europe (EU)',
    nowDate: new Date('2026-12-04T12:00:00Z'),
    zhihuInsights: {
      source: 'fallback',
      degradedReason: 'upstream',
      activeQuery: '割草机器人',
      suggestedQueries: [],
      items: [{
        id: 'zh-search',
        title: '知乎搜索：割草机器人',
        excerpt: '查找割草机器人使用经验。',
        url: 'https://www.zhihu.com/search?type=content&q=割草机器人',
        author: '知乎',
        contentType: 'Article',
        voteUpCount: 0,
      }],
    },
  });

  assert.equal(pack.liveSourceCount, 0);
  assert.equal(pack.productInsights.length, 1);
  assert.equal(pack.productInsights[0].id, 'pm-insight-fallback-1');
  assert.equal(pack.productInsights[0].evidenceSources[0].isLive, false);
  assert.ok(!/真实一线痛点|validate this live thread/i.test(pack.productInsights[0].painTitleZh + pack.productInsights[0].pmOpportunity));
  assert.ok(!/authentic buyer objection|真实讨论痛点/i.test(pack.marketingIdeas[0].whyItWorks + pack.marketingIdeas[0].whyItWorksZh));
});

const livedZhihuPost: ZhihuInsightPack['items'][number] = {
  id: 'zh-lived',
  title: '在新加坡试用自带线充电宝的两周',
  excerpt: '对比日常通勤体验。',
  url: 'https://www.zhihu.com/question/123/answer/456',
  author: '在新加坡实测的答主',
  contentType: 'Answer',
  voteUpCount: 8,
  commentCount: 2,
  livedContext: {
    label: '亲历',
    labelEn: 'Firsthand',
    snippet: '我每天通勤用自带线充电宝，两周后发现接口松动。',
  },
};

function buildZhihuIdeas(items: ZhihuInsightPack['items']) {
  return buildIdeaHubPack({
    productName: 'Power bank',
    marketId: 'sg',
    marketName: 'Singapore',
    zhihuInsights: { source: 'live', activeQuery: '', suggestedQueries: [], items },
  });
}

test('firsthand Zhihu friction powers the localized pain flip', () => {
  const pack = buildZhihuIdeas([livedZhihuPost]);
  const idea = pack.marketingIdeas[0];
  assert.equal(idea.id, 'idea-pain-flip');
  assert.deepEqual(idea.evidenceSources.map(source => source.id), [livedZhihuPost.id]);
  assert.match(idea.title, /firsthand experience from a Zhihu contributor/);
  assert.match(idea.titleZh, /知乎在地答主的亲历吐槽/);
  assert.match(idea.hookPreview, /built-in cable durability/);
  assert.match(idea.hookPreviewZh ?? '', /自带线材易折损/);
  assert.match(idea.whyItWorksZh, /在新加坡实测的答主/);
  assert.match(pack.productInsights[0].painTitle, /built-in cable durability/);
});

test('the pain flip prefers Zhihu lived context over earlier live entries', () => {
  const generalPost = {
    ...livedZhihuPost, id: 'zh-general', title: '充电宝参数对比', livedContext: undefined,
  };
  const pack = buildZhihuIdeas([generalPost, livedZhihuPost]);
  assert.deepEqual(pack.marketingIdeas[0].evidenceSources.map(source => source.id), [livedZhihuPost.id]);
  assert.equal(pack.marketingIdeas[0].evidenceSources[0].hasLivedContext, true);
  assert.equal(pack.marketingIdeas[1].evidenceSources[0].id, generalPost.id);
});

test('R&D checks follow the quoted charging concern rather than generic battery terminology', () => {
  const chargingPost = { ...livedZhihuPost, title: '充电宝电池与 App 使用心得', livedContext: undefined,
    excerpt: '这个充电宝用了两周，快充频繁掉速，机身发烫明显。' };
  const pack = buildZhihuIdeas([chargingPost]);
  const card = pack.productInsights[0];
  assert.match(card.painTitleZh, /充电、续航或发热/);
  assert.match(card.pmOpportunityZh, /复现.*实测条件与结果/);
  assert.doesNotMatch(card.pmOpportunityZh, /坡度|报修|固件/);
  assert.equal(card.evidenceSources[0].snippet, chargingPost.excerpt);

  const ordinary = buildZhihuIdeas([{ ...chargingPost, title: '便携与续航对比', excerpt: '支持双口同时充电，重量适中。' }]);
  assert.doesNotMatch(ordinary.productInsights[0].painTitle, /runtime or heat|carrying the product on flights/);
});
