import assert from "node:assert/strict";
import { test } from "node:test";
import { buildSitemapDocuments } from "./sitemap-xml";

const origin = "https://example.org";
const urls = Array.from(
  { length: 100_001 },
  (_, i) => `${origin}/catalog/sections/${i}`,
);

function locations(xml: string) {
  return Array.from(xml.matchAll(/<loc>([^<]+)<\/loc>/g), (match) => match[1]);
}

test("the root stays a URL set through 50,000 URLs", () => {
  const pages = urls.slice(0, 50_000);
  const docs = buildSitemapDocuments(origin, pages);
  assert.equal(docs.length, 1);
  assert.deepEqual(locations(docs[0]), pages);
});

for (const count of [50_001, 94_295, 100_000, 100_001]) {
  test(`sitemap index covers ${count} URLs exactly once`, () => {
    const pages = urls.slice(0, count);
    const [index, ...parts] = buildSitemapDocuments(origin, pages);
    assert.ok(index.includes("<sitemapindex "));
    assert.equal(parts.length, Math.ceil(count / 50_000));
    assert.deepEqual(
      locations(index),
      parts.map((_, i) => `${origin}/sitemap.xml?part=${i + 1}`),
    );
    for (const part of parts) assert.ok(locations(part).length <= 50_000);
    assert.deepEqual(parts.flatMap(locations), pages);
  });
}
