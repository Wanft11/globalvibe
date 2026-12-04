import { test } from 'node:test';
import assert from 'node:assert/strict';

import {
  buildDimensionQueries,
  extractProductNoun,
  resolveCategoryProfile,
} from '../src/lib/zhihu-query-matrix.ts';

test('extracts a real product noun instead of slicing it mid-word', () => {
  // Regression: the old implementation did `slice(-4)` on long tokens and
  // produced these broken nouns, which were then sent to Zhihu verbatim.
  // Head noun is at the tail: 办公桌, not the modifier 升降桌.
  assert.equal(extractProductNoun('实木升降办公桌'), '办公桌');
  assert.equal(extractProductNoun('智能猫咪饮水机'), '饮水机');
  assert.equal(extractProductNoun('女士针织开衫', ''), '开衫');
  assert.equal(extractProductNoun('婴儿推车'), '推车');
  assert.equal(extractProductNoun('无刷电钻套装'), '电钻');
  assert.equal(extractProductNoun('便携快充充电宝'), '充电宝');
});

test('falls back to the description when the name has no known suffix', () => {
  // The name alone yields nothing usable, so the description supplies the noun.
  assert.equal(extractProductNoun('某某X2000', '这是一款便携折叠躺椅'), '躺椅');
  assert.equal(extractProductNoun('Nordic X2000', '适配各种实木餐桌的配件'), '餐桌');
});

test('keeps an unknown trailing token whole rather than fragmenting it', () => {
  // No known suffix in either field, so the trailing token is returned intact
  // instead of being sliced into a meaningless fragment.
  assert.equal(extractProductNoun('北欧样式家居摆件'), '北欧样式家居摆件');
});

test('resolves category profiles, including categories that used to be uncovered', () => {
  assert.equal(resolveCategoryProfile('女士针织开衫 美利奴羊毛').id, 'apparel');
  assert.equal(resolveCategoryProfile('实木升降办公桌').id, 'furniture');
  assert.equal(resolveCategoryProfile('智能猫咪饮水机').id, 'pet');
  assert.equal(resolveCategoryProfile('婴儿推车 一键收车').id, 'baby');
  assert.equal(resolveCategoryProfile('无刷电钻套装 20V').id, 'tools');
  assert.equal(resolveCategoryProfile('便携快充充电宝 20000mAh').id, 'power-bank');
  assert.equal(resolveCategoryProfile('美白精华 淡斑').id, 'beauty');
  assert.equal(resolveCategoryProfile('氮化镓充电器').id, 'consumer-electronics');
});

test('produces category-specific compliance queries for previously generic products', () => {
  const apparel = buildDimensionQueries({
    corpus: '女士针织开衫 美利奴羊毛',
    marketLabel: '美国',
    productNameZh: '女士针织开衫',
  });
  const furniture = buildDimensionQueries({
    corpus: '实木升降办公桌',
    marketLabel: '美国',
    productNameZh: '实木升降办公桌',
  });

  // The regression under test: every uncovered category used to receive the
  // same `跨境电商 {市场} 本土化 合规` string. They must now differ.
  assert.notDeepEqual(apparel, furniture);
  assert.ok(apparel.some(query => query.includes('开衫')), apparel.join(' | '));
  assert.ok(furniture.some(query => query.includes('办公桌')), furniture.join(' | '));
  assert.ok(furniture.some(query => /海外仓|清关/.test(query)), furniture.join(' | '));
  assert.ok(apparel.some(query => /标签|成分/.test(query)), apparel.join(' | '));
});

test('never returns the vague generic compliance query for a known category', () => {
  const corpusByCategory: Record<string, string> = {
    apparel: '女士针织开衫',
    furniture: '实木升降办公桌',
    pet: '智能猫咪饮水机',
    baby: '婴儿推车',
    tools: '无刷电钻套装',
  };

  for (const [category, corpus] of Object.entries(corpusByCategory)) {
    const queries = buildDimensionQueries({ corpus, marketLabel: '美国', productNameZh: corpus });
    assert.ok(queries.length > 0, category);
    for (const query of queries) {
      assert.ok(
        !query.includes('本土化 合规'),
        `${category} fell back to the generic query: ${query}`,
      );
    }
  }
});

test('promotes dimensions signalled by the risk quotes', () => {
  const queries = buildDimensionQueries({
    corpus: '女士针织开衫',
    marketLabel: '美国',
    productNameZh: '女士针织开衫',
    riskText: '宣称全球销量第一，缺少依据',
    limit: 1,
  });
  assert.equal(queries.length, 1);
  assert.ok(/广告法|违规词|宣称/.test(queries[0]), queries[0]);
});

test('respects the requested limit and never duplicates', () => {
  const queries = buildDimensionQueries({
    corpus: '婴儿推车',
    marketLabel: '欧盟',
    productNameZh: '婴儿推车',
    limit: 2,
  });
  assert.equal(queries.length, 2);
  assert.equal(new Set(queries).size, queries.length);
  assert.ok(queries.every(query => query.includes('欧盟') || /海外仓|清关/.test(query)), queries.join(' | '));
});

test('falls back to a generic profile instead of throwing', () => {
  const queries = buildDimensionQueries({ corpus: '某种无法归类的商品', marketLabel: '美国' });
  assert.ok(queries.length > 0);
  assert.ok(queries.every(query => typeof query === 'string' && query.length > 0));
});
