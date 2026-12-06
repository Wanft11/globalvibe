import { createRequire } from 'node:module';
import { test } from 'node:test';
const require = createRequire(import.meta.url);
const fs=require('node:fs'), path=require('node:path'), Module=require('node:module'), ts=require('typescript'), assert=require('node:assert/strict');
const resolve=Module._resolveFilename;
Module._resolveFilename=function(n,...a){return resolve.call(this,n.startsWith('@/')?path.join(process.cwd(),'src',n.slice(2)):n,...a)};
require.extensions['.ts']=(m,f)=>m._compile(ts.transpileModule(fs.readFileSync(f,'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022,esModuleInterop:true}}).outputText,f);
const {POST}=require('../src/app/api/zhihu/route.ts');
const {verifyZhihuSource}=require('../src/domain/zhihu-source-token.ts');
const origin='http://localhost';
async function search(over){const res=await POST(new Request(origin,{method:'POST',headers:{origin,'content-type':'application/json'},body:JSON.stringify({stage:'search',marketId:'us',channels:['Website'],...over})})); assert.equal(res.status,200);return (await res.json()).result;}
test('Zhihu topic routing, source ranking and date regression', async () => {
 delete process.env.ZHIHU_ACCESS_SECRET;
 const cases=[['割草机器人','认证'],['家具','头程'],['宠物用品','申诉'],['服装','VAT'],['婴儿车','宣称'],['电动工具','认证']];
 const groups=[undefined,'物流运输','平台封号','税务','营销宣称',undefined];
 for(let i=0;i<cases.length;i++){
   const [prod,angle]=cases[i], risk=groups[i];
   const out=await search({productNameZh:prod,risks:risk?[{dimension:'Marketing Claims',level:'High',original:risk}]:[]});
   assert.match(out.suggestedQueries[0],/美国.*使用体验/);assert.match(out.suggestedQueries[1],new RegExp(angle));assert.match(out.suggestedQueries[2],/独立站/);
 }
 process.env.ZHIHU_ACCESS_SECRET='fixture';
 let n=0;
 const item=(id,title,text,extra={})=>({ContentID:id,Title:title,ContentText:text,Url:'https://zhuanlan.zhihu.com/p/'+id+'?utm_medium=openapi_platform',...extra});
 global.fetch=async()=>{n++;return Response.json({Code:0,Data:{Items:[
   item(100,'美国认证服务商排行榜','美国认证代运营服务推广材料和联系方式。咨询请联系 13800000000。',{CreateTime:Date.now()}),
   item(200,'美国认证避坑亲历','我在美国工作三年，这篇分享实际遇到的出口认证文件问题。',{CreateTime:Math.floor(Date.UTC(2022,0,1)/1000),EditTime:'2023-03-02',RankingScore:'0.82',AuthorityLevel:'4'}),
   item(201,'美国认证新经验','我在美国工作两年，这篇讨论认证申报之前应核对的材料。',{CreateTime:Date.now(),RankingScore:'0.91',AuthorityLevel:'4',CommentInfoList:[{Content:'<b>接口标签难找</b>'},{Content:'接口标签难找'},{Content:'  '},{Content:'不同机型功率不同'}]}),
   item(200,'重复 ID 的另一篇','重复 ID 的帖子不应该覆盖先前的来源。'),
   item(300,'柏林经验','我在柏林工作三年，此处记载了在德国遇到的出口认证文件问题。',{CreateTime:'invalid'})
 ]}})};
 let out=await search({query:'美国 玩具认证 验收样例'});
 assert.equal(out.source,'live');
 assert.deepEqual(out.items.map(x=>x.id),['201','200','300']);
 assert.deepEqual(out.items[0].featuredComments,['接口标签难找','不同机型功率不同']);
 assert.ok(verifyZhihuSource(out.items[0]));
 assert.equal(verifyZhihuSource({...out.items[0],featuredComments:['tampered']}),false);
 assert.ok(verifyZhihuSource(out.items[1]));
 assert.equal(out.items[1].createdAt,'2022-01-01T00:00:00.000Z');
 assert.equal(out.items[1].editedAt,'2023-03-02T00:00:00.000Z');
 assert.equal(out.items[1].rankingScore,0.82);assert.equal(out.items[1].mayBeOutdated,true);
 assert.equal(out.items[2].createdAt,undefined);assert.match(out.items[0].url,/utm_medium=openapi_platform/);
 await search({query:'美国 玩具认证 验收样例'});assert.equal(n,1);
 global.fetch=async()=>Response.json({Code:0,Data:{Items:[item(100,'服务商排行榜','这是一条推广内容，但它仍然应该在没有替代候选时保留。')]}});
 out=await search({query:'保留被降权的候选'});assert.equal(out.items[0].id,'100');
 const recent=new Date(Date.now()-10*86400_000).toISOString();
 global.fetch=async()=>Response.json({Code:0,Data:{Items:[
   item(810,'美国广告合规原帖','我在美国工作三年，讲述广告合规相关的真实从业经历。',{CreateTime:'2022-01-02',EditTime:recent}),
   item(810,'美国新广告申报','该标题被重复 ID 抢先占用，但不应该影响下一条。'),
   item(811,'美国新广告申报','这是独立原帖并记录赴美展会投放近况和流程。',{CreateTime:'2022-01-03'}),
   item(812,'服务简介样本','这个结果正文是普通描述，应由作者简介的信号降权。',{Headline:'认证咨询服务提供商',CreateTime:recent}),
   item(813,'独立原帖','提供关于广告内容检查和营销操作的独立工作记录。')
 ]}});
 const regress=await search({query:'美国广告宣称 合规 复验定向'});
 assert.deepEqual(regress.items.map(x=>x.id),['810','811','813']);
 assert.equal(regress.items[0].mayBeOutdated,undefined); assert.equal(regress.items[1].mayBeOutdated,true);
 delete process.env.ZHIHU_ACCESS_SECRET;
 const me=await search({marketId:'me',productNameZh:'无火香薰礼盒',risks:[{dimension:'Cultural & Religious Taboo',level:'High',original:'野猪鬃'}]});
 assert.equal(me.suggestedQueries[1],'中东 跨境电商 选品 禁忌');

});

test('scoped search ranks USA power banks, falls back to product only and rejects off-topic results', async () => {
  process.env.ZHIHU_ACCESS_SECRET = 'scoped-fixture';
  const calls = [];
  const rows = (id, title, text, extra = {}) => ({
    ContentID: id, Title: title, ContentText: text, Url: `https://www.zhihu.com/question/774/answer/${id}`, ...extra,
  });
  let mode = 'target';
  global.fetch = async input => {
    const query = new URL(input).searchParams.get('Query');
    calls.push(query);
    const irrelevant = [
      rows(900, '美国耳机使用体验', '这是一篇美国耳机的测评，和充电产品无关。'),
      rows(901, '英国充电宝购买指南', '这篇记录伦敦的选购经历，最后提到了美国价格。'),
      rows(902, '美国墙充测评', '测试的是墙充，配件栏目顺便带到了充电宝。这里不讨论便携充电。'),
      rows(903, '美国共享充电宝出海好生意', '分析美国共享设备的运营方案和商业场景，不涉及用户购买。'),
      rows(904, '美国充电宝高单价快速回本', '分享代理商如何用加盟套餐拓展业务，面向项目投资方。'),
      rows(905, '第一次去美国要带什么行李', `${'签证与衣物请按通用旅行清单准备。'.repeat(10)}最后也可以准备充电宝。`),
      rows(906, '民航新规出炉，什么充电宝能带上飞机', '我国民航管理部门发布新规，文中也提及美国航班和安检要求。'),
    ];
    let matching = [];
    if (mode === 'target') matching = [
      rows(909, '美国通勤怎么挑充电宝', '纽约通勤时分享双口充电实际功率分配，同时给笔记本和手机充电。', {
        CommentInfoList: [{ Content: '双口同时充时功率怎么分配？' }],
      }),
      rows(911, '出行移动电源体验', '实测体积，放进随身袋里比较方便。'),
    ];
    if (mode === 'backup' && query === '充电宝') matching = [
      rows(912, '便携移动电源双口测试', 'Connect us for details. 评价包含双口功率及实测的发热。'),
    ];
    return Response.json({ Code: 0, Data: { Items: [...irrelevant, ...matching] } });
  };
  try {
    const target = await search({ query: '美国通勤 使用体验 验收', productNameZh: '快充充电宝' });
    assert.equal(target.matchScope, 'target');
    assert.deepEqual(target.items.map(row => row.id), ['909']);
    assert.deepEqual(target.items[0].featuredComments, ['双口同时充时功率怎么分配？']);
    assert.equal(target.items[0].relevanceText, undefined);
    assert.match(calls[0], /充电宝.*美国/);
    assert.equal(calls.length, 1);

    mode = 'backup';
    const backup = await search({ query: '美国留学 验收', productNameZh: '快充充电宝' });
    assert.equal(backup.matchScope, 'product-only');
    assert.deepEqual(backup.items.map(row => row.id), ['912']);
    assert.equal(backup.items[0].marketMatch, 'product-only');
    assert.equal(calls.at(-1), '充电宝');

    mode = 'none';
    const empty = await search({ query: '美国极端边界测试', marketId: 'us', productNameZh: '便携咖啡机' });
    assert.equal(empty.matchScope, 'none');
    assert.deepEqual(empty.items, []);
  } finally {
    delete process.env.ZHIHU_ACCESS_SECRET;
  }
});

test('question excerpts stay within the canonical question and are cached', async () => {
  const { getZhihuAngles, weeklyZhihuPlan, publicDiscussionUrl } = require('../src/domain/zhihu-recommendations.ts');
  process.env.ZHIHU_ACCESS_SECRET = 'answers-fixture';
  let calls = 0;
  global.fetch = async input => {
    calls++;
    const endpoint = new URL(input);
    assert.equal(endpoint.origin, 'https://developer.zhihu.com');
    assert.equal(endpoint.pathname, '/api/v1/content/question_answers');
    assert.equal(endpoint.searchParams.get('QuestionUrl'), 'https://www.zhihu.com/question/998');
    return Response.json({ Code: 0, Data: { Items: [
      { Url: 'https://www.zhihu.com/question/998/answer/1?x=y', Summary: '<b>这家航司允许吗？登机实测没问题。</b>' },
      { Url: 'https://www.zhihu.com/question/998/answer/2', Summary: '我在安检时被扣，不能带这一类。' },
      { Url: 'https://www.zhihu.com/question/999/answer/3', Summary: '不同问题的回答' },
      { Url: 'https://evil.test/question/998/answer/4', Summary: '不同平台的回答' },
    ] } });
  };
  const request = url => POST(new Request(origin, {
    method: 'POST', headers: { origin, 'content-type': 'application/json' },
    body: JSON.stringify({ stage: 'answers', url }),
  }));
  try {
    assert.equal((await request('https://www.zhihu.com.evil.test/question/998')).status, 400);
    assert.equal((await request('https://www.zhihu.com@evil.test/question/998')).status, 400);
    const question = 'https://www.zhihu.com/question/998';
    const response = await request(`${question}/answer/1?tracking=true`);
    assert.equal(response.status, 200);
    const { result } = await response.json();
    assert.equal(result.answers.length, 2);
    assert.equal(result.answers[0].excerpt, '这家航司允许吗？登机实测没问题。');
    await request(question);
    assert.equal(calls, 1);

    const source = {
      id: '1', url: `${question}/answer/1`, title: '美国充电宝', marketMatch: 'target',
      excerpt: '登机实测没问题。', featuredComments: ['双口同时充功率怎么分配？', '这家航司可以带充电宝吗？'],
    };
    const onlyComments = getZhihuAngles([source], {}, ['Website', 'TikTok'], 'zh');
    const english = getZhihuAngles([source], {}, ['Website', 'TikTok'], 'en');
    for (const locale of ['zh', 'de', 'fr', 'es', 'it', 'da', 'pt', 'ja', 'ko']) {
      const translated = getZhihuAngles([source], {}, ['Website', 'TikTok'], locale);
      assert.equal(translated.length, english.length);
      translated.forEach((angle, i) => {
        assert.notEqual(angle.label, english[i].label, locale);
        assert.notEqual(angle.copy, english[i].copy, locale);
        assert.notEqual(angle.verify, english[i].verify, locale);
        assert.deepEqual(angle.origin, english[i].origin, locale);
        assert.deepEqual(angle.hooks, english[i].hooks, locale);
        assert.doesNotMatch(angle.copy, /\{0\}/);
      });
    }
    assert.ok(onlyComments.every(angle => angle.origin.kind === 'comment' && source.featuredComments.includes(angle.origin.excerpt)));
    const withAnswers = getZhihuAngles([source], { [question]: result.answers }, ['Website', 'TikTok'], 'zh');
    assert.equal(withAnswers[0].id, 'carry');
    assert.equal(withAnswers[0].channel, 'TikTok');
    assert.equal(withAnswers[0].hasDisagreement, true);
    assert.equal(withAnswers[0].comparison.length, 2);
    const plan = weeklyZhihuPlan(withAnswers);
    assert.deepEqual(plan, withAnswers.map((angle, index) => ({ day: index + 1, angle })));
    assert.deepEqual(weeklyZhihuPlan([]), []);
    assert.equal(weeklyZhihuPlan([...withAnswers, ...withAnswers, ...withAnswers]).length, 5);
    assert.equal(publicDiscussionUrl('https://reddit.com.evil.test/r/powerbank'), undefined);
    assert.equal(publicDiscussionUrl('http://reddit.com/r/powerbank'), undefined);
    assert.ok(publicDiscussionUrl('https://www.reddit.com/r/powerbank/comments/abc'));
  } finally {
    delete process.env.ZHIHU_ACCESS_SECRET;
  }
});

test('Zhihu recommendations require purchase-specific evidence and do not suggest Reddit searches', async () => {
  const { getZhihuAngles } = require('../src/domain/zhihu-recommendations.ts');
  const source = { id: 'qa-power', title: '充电宝实测', url: 'https://zhuanlan.zhihu.com/p/10000',
    excerpt: '双口同时充电时会重新分配功率。', featuredComments: ['很多东西价格都在涨，零食和日用品也一样。'] };
  assert.deepEqual(getZhihuAngles([source], {}, ['Website'], 'zh').map(angle => angle.id), ['compatibility']);
  const withWarranty = { ...source, featuredComments: [...source.featuredComments, '这款充电宝的保修期在哪里能查到？'] };
  assert.match(getZhihuAngles([withWarranty], {}, ['Website'], 'zh').find(angle => angle.id === 'purchase').origin.excerpt, /保修/);
  const recommendations = await search({ productNameZh: '充电宝', channels: ['Reddit', 'TikTok'] });
  assert.ok(recommendations.suggestedQueries.some(query => /TikTok/.test(query)));
  assert.ok(recommendations.suggestedQueries.every(query => !/reddit/i.test(query)));
  const community = await search({ productNameZh: '充电宝', channels: ['Reddit'] });
  assert.ok(community.suggestedQueries.every(query => !/reddit/i.test(query)));
});

test('Zhida asks for verification questions and falls back on unsupported declarative output', async () => {
  const previousFetch = global.fetch;
  process.env.ZHIHU_ACCESS_SECRET = 'zhida-qa-fixture';
  const request = productName => POST(new Request(origin, {
    method: 'POST', headers: { origin, 'content-type': 'application/json' },
    body: JSON.stringify({ stage: 'zhida', locale: 'zh', marketName: '美国', productName, channels: ['Website'], risksSummary: '核对认证范围' }),
  }));
  let content = '1. 该产品应向哪些机构确认适用要求？\n2. 平台对商品页有哪些要求？\n3. 哪些资料需要准备？';
  global.fetch = async (_url, init) => {
    const prompt = JSON.parse(init.body).messages[0].content;
    assert.match(prompt, /exactly three.*verification questions/);
    assert.match(prompt, /Do not state that a certification is mandatory/);
    return Response.json({ choices: [{ message: { content } }] });
  };
  try {
    const good = await (await request('验收充电宝')).json();
    assert.equal(good.result.source, 'live');
    assert.equal(good.result.summary, content);
    content = '1. 必须取得某认证。\n2. 所有人都适用。\n3. 没有例外。';
    const bad = await (await request('验收随行杯')).json();
    assert.equal(bad.result.source, 'fallback');
    assert.doesNotMatch(bad.result.summary, /必须取得某认证/);
  } finally {
    global.fetch = previousFetch;
    delete process.env.ZHIHU_ACCESS_SECRET;
  }
});
