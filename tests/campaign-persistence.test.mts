import { test } from 'node:test';
import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';

const hook = registerHooks({
  resolve(specifier, context, next) {
    return next(specifier === './brand-glossary' ? './brand-glossary.ts' : specifier, context);
  },
});
const {
  CREATOR_STORAGE_PREFIX,
  downloadCampaignSnapshotJson,
  parsePersistedCampaignJson,
  serializeCampaignSnapshot,
} = await import('../src/lib/campaign-persistence.ts');
hook.deregister();

test('serializeCampaignSnapshot and parsePersistedCampaignJson round-trip V1+V2, glossary, copyLanguage, and creators', () => {
  const creatorKey = `${CREATOR_STORAGE_PREFIX}Mammotion%7Ceu`;
  const creatorValue = JSON.stringify({
    brief: { merchant: 'Mammotion EU', objective: 'Spring launch', deliverables: '1 Reel', budget: '€1,500' },
    records: [{ id: 'https://www.instagram.com/garden_pro/', name: 'Garden Pro', stage: 'Agreed', notes: 'Signed MOU', nextFollowUp: '2026-04-10' }],
  });

  const snapshot = serializeCampaignSnapshot(
    {
      inStudio: true,
      input: {
        description: 'Mammotion LUBA 3 AWD €1.999',
        image: {
          src: 'blob:http://localhost:3186/dead-uuid',
          dataUrl: 'data:image/png;base64,iVBORw0KGgo=',
          name: 'luba.png',
        },
      },
      market: 'eu',
      audience: 'tech',
      custom: '',
      selected: ['Website', 'Reddit'],
      copyLanguage: 'de',
      glossary: {
        protectedTerms: ['Mammotion', 'LUBA 3 AWD'],
        preferredTranslations: { de: { '免埋线': 'kabellos' } },
        enforceProtectedTerms: true,
        bannedTerms: ['UK residents only'],
      },
      dirty: false,
      channel: 'Website',
      version: 2,
      visualTheme: 'indigo',
      flow: {
        status: 'testing', // transient status should downgrade to feedback-ready safely
        result: {
          profile: { name: 'Mammotion LUBA 3 AWD', attributes: ['€1.999'], source: 'text' },
          sourceDescription: 'Mammotion LUBA 3 AWD €1.999',
          config: {
            copyLanguage: 'de',
            market: { id: 'eu', name: 'European Union', zh: '欧盟', guidance: '', guidanceZh: '' },
            audience: { id: 'tech', name: 'Tech Enthusiasts', zh: '硬核科技玩家' },
            channels: ['Website', 'Reddit'],
          },
          risks: [],
          versions: [
            { number: 1, source: 'getrun', sellingPoints: [], assets: [{ channel: 'Website', sections: [{ label: 'Hero Headline', text: 'V1' }] }], changes: [] },
            {
              number: 2,
              source: 'getrun',
              sellingPoints: [],
              assets: [{ channel: 'Website', sections: [{ label: 'Hero Headline', text: 'V2' }] }],
              changes: ['Updated'],
              referencedSources: [
                {
                  id: 'zh-1',
                  title: 'Test Zhihu',
                  url: 'https://www.zhihu.com/question/1/answer/2',
                  author: 'Tester',
                  excerpt: 'Snippet',
                  proofToken: 'secret-hmac-token-must-strip',
                },
              ],
            },
          ],
        },
        feedback: [
          {
            sourceIds: ['zh-1'],
            groundingStatus: 'grounded',
            persona: { id: 'p1', name: 'Lukas', profile: 'Munich Buyer', initials: 'LW' },
            comment: 'Looks solid.',
            purchaseInterest: 'High',
            messageClarity: 'Clear',
            trustConcerns: 'GPSR details',
            matchedSources: [
              {
                id: 'zh-1',
                title: 'Test Zhihu',
                url: 'https://www.zhihu.com/question/1/answer/2',
                author: 'Tester',
                excerpt: 'Snippet',
                proofToken: 'secret-hmac-token-must-strip',
              },
            ],
          },
        ],
      },
    },
    {
      stripProofTokens: true,
      creatorsSnapshot: {
        [creatorKey]: creatorValue,
        'malicious-key': 'should-be-ignored',
      },
    },
  );

  const deFlow = snapshot.flow;
  assert.equal(deFlow.status, 'feedback-ready');
  if (deFlow.status !== 'feedback-ready') return;
  const englishFlow = {
    status: 'generated' as const,
    result: {
      ...deFlow.result,
      config: { ...deFlow.result.config, copyLanguage: 'en' as const },
      versions: [{ ...deFlow.result.versions[0], assets: [{
        channel: 'Website' as const,
        sections: [{ label: 'Hero Headline', text: 'English draft' }],
      }] }],
    },
  };

  const multilingual = serializeCampaignSnapshot({
    ...snapshot,
    targetLocales: ['en', 'de', 'fr'],
    failedLocales: ['fr'],
    localeDrafts: { en: { flow: englishFlow, version: 1 } },
  });
  const migrated = parsePersistedCampaignJson(JSON.stringify(multilingual));
  assert.equal(migrated.ok, true);
  if (migrated.ok) {
    assert.deepEqual(migrated.snapshot.targetLocales, ['en', 'de', 'fr']);
    assert.deepEqual(migrated.snapshot.failedLocales, ['fr']);
    assert.equal(migrated.snapshot.localeDrafts?.en?.flow.result.versions[0].assets[0].sections[0].text, 'English draft');
    assert.equal(migrated.snapshot.flow.status, 'feedback-ready');
    assert.equal(migrated.snapshot.version, 2);
  }
  const legacy = parsePersistedCampaignJson(JSON.stringify({
    ...snapshot,
    targetLocales: undefined,
    localeDrafts: undefined,
    glossary: { ...snapshot.glossary, preferredTranslations: [{ source: '免埋线', target: 'kabellos' }] },
  }));
  assert.ok(legacy.ok);
  assert.deepEqual(legacy.snapshot.targetLocales, ['de']);
  assert.deepEqual(legacy.snapshot.glossary.preferredTranslations, { de: { '免埋线': 'kabellos' } });

  // Dead blob URL replaced by safe dataUrl; transient 'testing' downgraded to 'feedback-ready'
  assert.equal(snapshot.input.image?.src, 'data:image/png;base64,iVBORw0KGgo=');
  assert.equal(snapshot.flow.status, 'feedback-ready');

  // Malicious localStorage key filtered out; proofToken stripped
  assert.ok(!snapshot.creatorsSnapshot?.['malicious-key']);
  assert.equal(snapshot.creatorsSnapshot?.[creatorKey], creatorValue);
  const jsonText = JSON.stringify(snapshot);
  assert.ok(!jsonText.includes('secret-hmac-token-must-strip'));

  const parsed = parsePersistedCampaignJson(jsonText);
  assert.equal(parsed.ok, true);
  if (parsed.ok) {
    assert.equal(parsed.snapshot.copyLanguage, 'de');
    assert.equal(parsed.snapshot.version, 2);
    assert.deepEqual(parsed.snapshot.glossary.protectedTerms, ['Mammotion', 'LUBA 3 AWD']);
    assert.equal(parsed.snapshot.creatorsSnapshot?.[creatorKey], creatorValue);
  }
});

test('parsePersistedCampaignJson rejects corrupted, incomplete nested, or malicious payloads', () => {
  assert.equal(parsePersistedCampaignJson('{not-json').ok, false);
  assert.equal(parsePersistedCampaignJson(JSON.stringify({ schemaVersion: 2 })).ok, false);
  // Missing top-level fields
  assert.equal(
    parsePersistedCampaignJson(
      JSON.stringify({
        schemaVersion: 1,
        market: 'eu',
        copyLanguage: 'en',
        selected: ['Website'],
        version: 1,
        input: { description: 'ok' },
        flow: { status: 'empty' },
      }),
    ).ok,
    false,
  );
  // Incomplete nested result objects must be rejected instead of crashing Studio
  assert.equal(
    parsePersistedCampaignJson(
      JSON.stringify({
        schemaVersion: 1,
        savedAt: '2026-12-04T00:00:00Z',
        inStudio: true,
        market: 'eu',
        audience: 'tech',
        custom: '',
        dirty: false,
        copyLanguage: 'en',
        selected: ['Website'],
        channel: 'Website',
        version: 1,
        visualTheme: 'indigo',
        input: { description: 'ok' },
        flow: {
          status: 'generated',
          result: { profile: {}, config: {}, versions: [{}] },
        },
      }),
    ).ok,
    false,
  );
  // Malformed asset.visual and non-string config.glossary.protectedTerms must be rejected cleanly
  assert.equal(
    parsePersistedCampaignJson(
      JSON.stringify({
        schemaVersion: 1,
        savedAt: '2026-12-04T00:00:00Z',
        inStudio: true,
        market: 'eu',
        audience: 'tech',
        custom: '',
        dirty: false,
        copyLanguage: 'en',
        selected: ['Instagram'],
        channel: 'Instagram',
        version: 1,
        visualTheme: 'indigo',
        input: { description: 'ok' },
        flow: {
          status: 'generated',
          result: {
            profile: { name: 'LUBA', attributes: ['EU'], source: 'text' },
            config: {
              market: { id: 'eu', name: 'European Union', zh: '欧盟' },
              audience: { id: 'tech', name: 'Tech', zh: '科技' },
              channels: ['Instagram'],
              glossary: { protectedTerms: [42] },
            },
            risks: [],
            versions: [
              {
                number: 1,
                source: 'mock',
                sellingPoints: [{ localized: 'ok' }],
                assets: [
                  {
                    channel: 'Instagram',
                    sections: [{ label: 'Caption', text: 'Hi' }],
                    visual: { headline: 42, benefits: null, cta: {} },
                  },
                ],
                changes: [],
              },
            ],
          },
        },
      }),
    ).ok,
    false,
  );
  assert.equal(
    parsePersistedCampaignJson(
      JSON.stringify({
        schemaVersion: 1,
        savedAt: '2026-12-04T00:00:00Z',
        inStudio: true,
        market: 'eu',
        audience: 'tech',
        custom: '',
        dirty: false,
        copyLanguage: 'en',
        selected: ['Website'],
        channel: 'Website',
        version: 1,
        visualTheme: 'indigo',
        input: { description: 'ok' },
        flow: { status: 'empty' },
        creatorsSnapshot: { 'arbitrary-localStorage-key': 'evil' },
      }),
    ).ok,
    false,
  );
});


test('the project download contains JSON that the import parser accepts', async () => {
  const snapshot = serializeCampaignSnapshot({
    inStudio: true, input: { description: 'Portable draft' }, market: 'us', audience: 'general',
    custom: '', selected: ['TikTok'], copyLanguage: 'en', targetLocales: ['en', 'de'],
    glossary: { protectedTerms: [], preferredTranslations: {}, bannedTerms: [], enforceProtectedTerms: false },
    dirty: false, flow: { status: 'ready' }, channel: 'TikTok', version: 1, visualTheme: 'indigo',
  });
  let exported: Blob | undefined;
  const anchor = { href: '', download: '', rel: '', click() {} };
  const descriptors = ['window', 'document'].map(key => [key, Object.getOwnPropertyDescriptor(globalThis, key)] as const);
  const createObjectURL = URL.createObjectURL;
  try {
    Object.defineProperty(globalThis, 'window', { value: {}, configurable: true });
    Object.defineProperty(globalThis, 'document', { value: { createElement: () => anchor }, configurable: true });
    URL.createObjectURL = blob => { exported = blob; return 'blob:snapshot'; };
    assert.equal(downloadCampaignSnapshotJson(snapshot, 'QA Draft'), true);
    assert.equal(anchor.download, 'qa-draft-workspace.json');
    assert.ok(exported);
    const imported = parsePersistedCampaignJson(await exported.text());
    assert.ok(imported.ok);
    assert.deepEqual(imported.snapshot.targetLocales, ['en', 'de']);
    assert.equal(imported.snapshot.input.description, 'Portable draft');
  } finally {
    URL.createObjectURL = createObjectURL;
    for (const [key, descriptor] of descriptors) {
      if (descriptor) Object.defineProperty(globalThis, key, descriptor);
      else Reflect.deleteProperty(globalThis, key);
    }
  }
});
