import assert from 'node:assert/strict';
import { test } from 'node:test';
import { GET } from '../src/app/api/compliance-updates/route.ts';

const status = (market: string) => GET(new Request(`http://localhost/api/compliance-updates?market=${market}`));

test('official updates reject outside links and distinguish source failures', async t => {
  t.mock.method(globalThis, 'fetch', async (input: RequestInfo | URL) => {
    const url = String(input);
    if (url.includes('/vat-registration')) return new Response('', { status: 503 });
    if (url.includes('eur-lex.europa.eu')) return new Response(`<rss><channel>
      <item><title>VAT &amp; customs</title><link>https://eur-lex.europa.eu/legal-content/?uri=CELEX:1</link><pubDate>Fri, 04 Dec 2026 00:00:00 +0100</pubDate></item>
      <item><title>Appointment to a committee</title><link>https://eur-lex.europa.eu/legal-content/?uri=CELEX:2</link><pubDate>Fri, 04 Dec 2026 00:00:00 +0100</pubDate></item>
      <item><title>VAT</title><link>http://127.0.0.1/</link><pubDate>Fri, 04 Dec 2026 00:00:00 +0100</pubDate></item></channel></rss>`);
    if (url.includes('gov.uk')) return Response.json({ title: 'UK guidance', public_updated_at: '2026-05-01T10:10:00+01:00' });
    return Response.json({ results: [
      { title: 'New rule', publication_date: '2026-06-01', type: 'Rule', html_url: 'https://www.federalregister.gov/documents/notice' },
      { title: 'Outside link', publication_date: '2026-05-01', type: 'Rule', html_url: 'https://www.federalregister.gov.example.org/documents/example' },
    ] });
  });
  const usa = await status('us');
  assert.equal(usa.status, 200);
  const usaPayload = await usa.json();
  assert.equal(usaPayload.updates.length, 1);
  assert.equal(usaPayload.updates[0].title, 'New rule');
  const britain = await (await status('uk')).json();
  assert.equal(britain.status, 'partial');
  assert.equal(britain.updates.length, 2);
  const eu = await (await status('eu')).json();
  assert.equal(eu.updates.length, 1);
  assert.equal(eu.updates[0].title, 'VAT & customs');
  assert.equal(eu.updates[0].date, '2026-12-04');
  assert.equal((await (await status('unknown')).json()).status, 'unsupported');
});
