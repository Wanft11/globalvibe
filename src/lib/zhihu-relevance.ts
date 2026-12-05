import { extractProductNoun, resolveCategoryProfile } from './zhihu-query-matrix';
import type { ZhihuReference } from '../domain/types';

const productAliases: Array<[string, RegExp]> = [
  ['充电宝', /充电宝|移动电源|\bpower[\s-]*banks?\b|\bportable (?:battery packs?|chargers?)\b/i],
  ['美容仪', /美容仪|射频仪|红光仪|\bbeauty device\b|\bfacial (?:wand|device)\b/i],
  ['便携咖啡机', /咖啡机|手压咖啡|\bespresso (?:maker|machine)\b/i],
  ['割草机器人', /割草机|割草机器人|\b(?:robotic |robot )?(?:lawn ?mower|mower)s?\b/i],
];
const marketPatterns: Record<string, RegExp> = {
  us: /美国|美区|美站|美西|美东|加州|纽约|德州|洛杉矶|旧金山|西雅图|波士顿|芝加哥|\b(?:USA|United States|California|New York|Texas|Los Angeles)\b/i,
  uk: /英国|英区|英站|伦敦|\b(?:UK|United Kingdom|Great Britain|London)\b/i,
  eu: /欧盟|欧洲|德国|法国|意大利|西班牙|\b(?:EU|European Union|Europe|Germany|France|Italy|Spain)\b/i,
  me: /中东|阿联酋|迪拜|沙特|海湾|\b(?:UAE|Dubai|Saudi Arabia|Middle East|GCC)\b/i,
  other: /加拿大|澳大利亚|澳洲|日本|韩国|中国大陆|国内市场|境内航班|国内航班|民航局|民航新规|(?:充电宝|移动电源)新国标|起草国标|\b(?:Canada|Australia|Japan|South Korea)\b/i,
};

function literal(word: string) {
  return word.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

export function productSearchScope(name = '', description = '') {
  const combined = `${name} ${description}`;
  const namedAlias = productAliases.find(([, regex]) => regex.test(name));
  const sibling = namedAlias ?? (!name.trim() ? productAliases.find(([, regex]) => regex.test(description)) : undefined);
  if (sibling?.[0] === '充电宝' && /共享|租赁|rental|sharing/i.test(name)) {
    return { term: '共享充电宝', pattern: /共享(?:充电宝|移动电源)|扫码租借|(?:power bank|portable charger) (?:rental|sharing)/i };
  }
  if (sibling) return { term: sibling[0], pattern: sibling[1] };
  const noun = /[\u3400-\u9fff]/.test(combined) ? extractProductNoun(name, description) : name.trim().slice(0, 80);
  const profile = resolveCategoryProfile(combined);
  const term = noun || (profile.id !== 'generic' ? profile.fallbackNoun : name.trim().slice(0, 80));
  if (!term || /^(?:cross.border product brief|untitled project|跨境商品|商品)$/i.test(term)) return undefined;
  return { term, pattern: new RegExp(/^[a-z]/i.test(term) ? '\\b' + literal(term) + '\\b' : literal(term), 'i') };
}

export function marketRelevance(text: string, market = 'us') {
  const requested = marketPatterns[market];
  const usAbbreviation = /\b(?:US|U\.S\.?)(?=\s|$|[,/:;)\]，。])|\b(?:TSA|FAA)\b/.test(text);
  if (requested?.test(text) || (market === 'us' && usAbbreviation)) return 'target' as const;
  if (usAbbreviation || Object.values(marketPatterns).some(pattern => pattern.test(text))) return 'other' as const;
  return 'unknown' as const;
}

export function relevantZhihuItems(items: ZhihuReference[], scope: ReturnType<typeof productSearchScope>, market: string): ZhihuReference[] {
  if (!scope) return items.slice(0, 3);
  const matching = items.flatMap((item, index) => {
    const primary = scope.pattern.test(item.title);
    if (!primary && !scope.pattern.test(item.excerpt)) return [];
    const body = item.relevanceText ?? item.excerpt;
    if (scope.term === '充电宝' && /共享充电宝|共享移动电源|充电宝租赁|power bank (?:rental|sharing)/i.test(item.title)) return [];
    if (/招商|加盟|代运营|快速回本|品牌出海方案|出海好生意/i.test(item.title)) return [];
    const titleMarket = marketRelevance(item.title, market);
    if (titleMarket === 'other') return [];
    const livedMatch = marketRelevance(item.livedContext?.label ?? '', market) === 'target';
    const marketContext = item.excerpt.split(/[。！？!?\r\n]+/).some(sentence =>
      marketRelevance(sentence, market) === 'target' && (primary || scope.pattern.test(sentence))
      && /通勤|登机|安检|差旅|留学|出差|法规|政策|规则|要求|合规|航司|航班|机场|当地零售|当地购买|carry.on|airport|commut|travel|requirement|regulat|flight/i.test(sentence));
    const target = titleMarket === 'target' || livedMatch || marketContext;
    if (!target && marketRelevance(body, market) === 'other') return [];
    const incidental = /排行榜|软文|网红带货|千万别随便买|必买清单/i.test(item.title);
    if (!primary && (incidental || /墙充|桌面充|拓展坞|充电站|wall charger|charging station/i.test(item.title))) return [];
    return [{ reference: { ...item, marketMatch: target ? 'target' as const : 'product-only' as const },
      score: (primary ? 3 : 0) + (titleMarket === 'target' ? 2 : 0) + (livedMatch ? 2 : 0)
        + (item.featuredComments?.length ? 1 : 0) - (incidental ? 4 : 0), index }];
  });
  const target = matching.filter(item => item.reference.marketMatch === 'target');
  return (target.length ? target : matching).sort((a, b) => b.score - a.score || a.index - b.index)
    .slice(0, 3).map(item => item.reference);
}
