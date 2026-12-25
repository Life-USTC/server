function buildSitemapXml(urls: readonly string[]) {
  return `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls.map((loc) => `  <url><loc>${loc}</loc></url>`).join("\n")}\n</urlset>\n`;
}

const MAX_URLS = 50_000;

// The first document always lives at /sitemap.xml. Its children are one-based.
export function buildSitemapDocuments(origin: string, urls: readonly string[]) {
  if (urls.length <= MAX_URLS) return [buildSitemapXml(urls)];

  const parts: string[] = [];
  for (let start = 0; start < urls.length; start += MAX_URLS) {
    parts.push(buildSitemapXml(urls.slice(start, start + MAX_URLS)));
  }
  const entries = parts.map(
    (_, index) =>
      `  <sitemap><loc>${origin}/sitemap.xml?part=${index + 1}</loc></sitemap>`,
  );
  const root = `<?xml version="1.0" encoding="UTF-8"?>\n<sitemapindex xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${entries.join("\n")}\n</sitemapindex>\n`;
  return [root, ...parts];
}
