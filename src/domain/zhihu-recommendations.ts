import { zhihuQuestionUrl } from '../lib/zhihu-question-url';
import type { Channel, ZhihuQuestionAnswer, ZhihuReference } from './types';

const topics = [
  { id: 'carry', match: /登机|安检|托运|航司|航班|随身上飞机|carry.on|airport security|airline|flight|\bTSA\b/i,
    label: ['出行限制', 'Travel restrictions'], hook: ['出发前，有哪些限制要先核对？', 'What should you check before you travel?'],
    verify: ['核对商品标签、对应航司和监管机构的现行要求。', 'Check the product label and current requirements of the carrier and regulator.'], channels: ['Website', 'TikTok'] },
  { id: 'compatibility', match: /兼容|功率分配|双口|多口|协议|同时充|适配|插头|compatib|wattage split|power split|multi.port|ports? at once|\bPD\b/i,
    label: ['兼容性与配置', 'Compatibility and setup'], hook: ['接上设备后，怎么知道这个配置适不适合？', 'Will this setup work with your devices?'],
    verify: ['用实物测试所示设备、配件或接口，并记录适用条件和结果。', 'Test the shown devices, accessories or ports and record the conditions and results.'], channels: ['Website', 'TikTok'] },
  { id: 'portability', match: /便携|重量|太重|太大|体积|放不进|口袋|尺寸|portable|bulky|heavy|weight|pocket|size/i,
    label: ['大小与便携性', 'Size and portability'], hook: ['实际带出门，大概会占多少空间？', 'How much room will it take up in your bag?'],
    verify: ['实测尺寸和重量，用常见物品做同框对比。', 'Measure the size and weight and show a familiar object for scale.'], channels: ['TikTok', 'Instagram'] },
  { id: 'performance', match: /续航|充几次|充电速度|充多久|温升|过热|发热|效率|battery life|overheat|runtime|charging speed|how long|performance/i,
    label: ['实际表现', 'Real-world performance'], hook: ['在日常使用条件下，表现怎么样？', 'What performance can you expect in everyday use?'],
    verify: ['公布测试条件、设备和实测值，并说明使用差异。', 'Record the test setup, devices and measurements, and explain what can vary.'], channels: ['TikTok', 'Website'] },
  { id: 'care', match: /清洗|清洁|维护|耗材|故障|保养|maintenance|cleaning|how to clean|replacement|breaks/i,
    label: ['清洁与维护', 'Cleaning and maintenance'], hook: ['用完之后，怎么清洁和保养？', 'What does routine care look like?'],
    verify: ['按说明书实际操作，核对工具、耗材及清洁限制。', 'Follow the manual and check tools, replacement parts and cleaning limits.'], channels: ['TikTok', 'Website'] },
  { id: 'purchase', match: /退货|售后|保修|质保|运费|价格|值不值|买贵|warranty|refund|return policy|shipping cost|worth the price/i,
    label: ['购买与售后', 'Purchase and support'], hook: ['下单前，有哪些费用和售后条件需要看清？', 'What costs and support terms should you check before ordering?'],
    verify: ['核对目标市场实际售价和适用的退换、保修及配送条款。', 'Check live pricing, returns, warranty and shipping terms for the target market.'], channels: ['Website', 'Reddit'] },
] as const satisfies ReadonlyArray<{
  id: string; match: RegExp; label: readonly [string, string]; hook: readonly [string, string];
  verify: readonly [string, string]; channels: readonly Channel[];
}>;

type Topic = (typeof topics)[number];
type Evidence = { url: string; excerpt: string; sourceId: string; kind: 'comment' | 'post' | 'answer' };
export type ZhihuAngle = {
  id: Topic['id'];
  label: string;
  channel: Channel;
  copy: string;
  hooks: readonly [string, string];
  verify: string;
  origin: Evidence;
  comparison: Evidence[];
  hasDisagreement: boolean;
  marketMatch?: ZhihuReference['marketMatch'];
};

const positive = /没问题|没影响|可以登机|可以带|不发热|不算重|\bworks fine\b|\bno issues?\b|\bno problem\b/i;
const negative = /不能带|不让带|被扣|不兼容|太重|过热|\bdoesn['’]t work\b|\bnot allowed\b|\btoo heavy\b|\boverheat(?:s|ed)\b/i;

function excerptFor(text: string, topic: Topic) {
  const match = topic.match.exec(text);
  if (!match) return;
  if (text.trim().length <= 220) return text.trim();
  const snippet = text.split(/(?<=[。！？!?])|\n+/).find(part => topic.match.test(part));
  if (!snippet) return;
  if (snippet.trim().length <= 220) return snippet.trim();
  const offset = topic.match.exec(snippet)?.index ?? 0;
  return snippet.slice(Math.max(0, offset - 75), Math.max(220, offset + 100)).trim();
}

export function getZhihuAngles(
  items: ZhihuReference[],
  answers: Readonly<Record<string, ZhihuQuestionAnswer[] | undefined>>,
  enabledChannels: Channel[],
  chinese: boolean,
): ZhihuAngle[] {
  if (!enabledChannels.length) return [];
  const language = chinese ? 0 : 1;
  return topics.flatMap(topic => {
    const evidence = items.flatMap(item => {
      const question = zhihuQuestionUrl(item.url);
      const candidates: Evidence[] = [
        ...(item.featuredComments ?? []).map(excerpt => ({ url: item.url, excerpt, sourceId: item.id, kind: 'comment' as const })),
        { url: item.url, excerpt: item.excerpt, sourceId: item.id, kind: 'post' },
        ...(question ? answers[question] ?? [] : []).map(answer => ({ ...answer, sourceId: item.id, kind: 'answer' as const })),
      ];
      return candidates.flatMap(candidate => {
        const excerpt = excerptFor(candidate.excerpt, topic);
        return excerpt ? [{ ...candidate, excerpt, marketMatch: item.marketMatch }] : [];
      });
    });
    const origin = evidence.find(entry => entry.kind === 'comment')
      ?? evidence.find(entry => entry.kind === 'post') ?? evidence[0];
    if (!origin) return [];
    const question = zhihuQuestionUrl(origin.url);
    const byUrl = new Map(evidence.filter(entry => entry.kind !== 'comment' && question && zhihuQuestionUrl(entry.url) === question)
      .map(entry => [entry.url.split(/[?#]/)[0].replace(/\/$/, ''), entry]));
    const comparison = [...byUrl.values()].slice(0, 4);
    const hasDisagreement = comparison.some(a => positive.test(a.excerpt)
      && comparison.some(b => a.url !== b.url && negative.test(b.excerpt) && !positive.test(b.excerpt)));
    const preferred: readonly Channel[] = hasDisagreement ? ['TikTok', ...topic.channels] : topic.channels;
    const channel = preferred.find(value => enabledChannels.includes(value)) ?? enabledChannels[0];
    const hooks: readonly [string, string] = hasDisagreement
      ? ['同一个问题出现了不同反馈，哪些使用条件能解释差异？', 'Why did people report different results? Compare the setups side by side.']
      : topic.id === 'compatibility' && /双口|多口|功率分配|power split|wattage split|multi.port/i.test(origin.excerpt)
        ? ['同时接两台设备时，每个接口实际分到多少功率？', 'How much power does each port deliver with two devices plugged in?']
        : topic.id === 'carry' && /航班|航司|登机|安检|carry.on|airline|\bTSA\b/i.test(origin.excerpt)
          ? ['带上飞机前，应该核对哪些标签和航司要求？', 'What labels and airline rules should you check before packing it for a flight?']
          : topic.hook;
    const hook = hooks[language];
    const verify = topic.verify[language];
    const copy = channel === 'TikTok' || channel === 'Instagram'
      ? chinese ? `开场：「${hook}」镜头：拍真实商品与操作。结尾：展示实测结果或提醒观众查具体条件。`
        : `Open with: “${hook}” Show the actual product in use. Close with measured results or tell viewers where to check the conditions.`
      : channel === 'Reddit'
        ? chinese ? `首行公开品牌身份。发问：「${hook}」分享有记录的测试，再请读者补充使用场景。`
          : `Disclose your brand affiliation. Ask: “${hook}” Share documented results and invite readers to describe their setup.`
        : chinese ? `用「${hook}」作小标题，接着给出已核验的适用条件和答复。`
          : `Use “${hook}” as the heading and follow with the checked conditions and answer.`;
    const angle: ZhihuAngle = { id: topic.id, label: topic.label[language], channel, copy, hooks, verify, origin,
      comparison, hasDisagreement, marketMatch: origin.marketMatch };
    return [{ angle, score: (origin.kind === 'comment' ? 5 : origin.kind === 'post' ? 2 : 1)
      + (comparison.length > 1 ? comparison.length : 0) + (hasDisagreement ? 2 : 0)
      + (preferred.includes(channel) ? 1 : 0) }];
  }).sort((a, b) => b.score - a.score).slice(0, 5).map(item => item.angle);
}

export function weeklyZhihuPlan(angles: ZhihuAngle[]) {
  return Array.from({ length: 5 }, (_, index) => ({ day: index + 1, angle: angles[index] }));
}

export function publicDiscussionUrl(value: string): string | undefined {
  try {
    const url = new URL(value);
    if (url.protocol !== 'https:' || url.username || url.password || url.port || !url.pathname.split('/').some(Boolean)) return;
    if (!/(^|\.)(?:reddit\.com|youtube\.com|youtu\.be|tiktok\.com|instagram\.com|amazon\.com|amazon\.co\.uk|amazon\.de|amazon\.fr)$/i.test(url.hostname)) return;
    url.hash = '';
    return url.toString();
  } catch {
    return undefined;
  }
}

export function localDiscussionQuery(product: string, market: string, topic: ZhihuAngle['id']) {
  const terms: Record<ZhihuAngle['id'], string> = {
    carry: 'airline carry-on', compatibility: 'compatibility setup', portability: 'size weight bag',
    performance: 'real world performance', care: 'cleaning maintenance', purchase: 'warranty returns price',
  };
  return `https://www.google.com/search?q=${encodeURIComponent(`site:reddit.com ${market} ${product} ${terms[topic]}`)}`;
}
