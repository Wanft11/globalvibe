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
