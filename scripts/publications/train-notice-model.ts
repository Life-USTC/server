/**
 * bun scripts/publications/train-notice-model.ts path/to/crawler.sqlite
 * Train on explicitly labelled campus sections. No crawler classifications,
 * source names, article text or account information are shipped with the model.
 */
import { Database } from "bun:sqlite";
import {
  articleText,
  featureNames,
  NEWS_THRESHOLD,
  NOTICE_THRESHOLD,
  noticeFeatures,
} from "../../src/features/publications/server/notice-features";

if (!Bun.argv[2]) throw new Error("Pass a read-only crawler.sqlite path");
const db = new Database(Bun.argv[2], { readonly: true });
// Bound input in SQLite. Sections provide weak labels. Reserve a later year
// and keep reprints out of both training and evaluation duplicates.
const rows = db.query<
  {
    sourceId: string;
    title: string;
    category: string;
    summary: string | null;
    bodyText: string | null;
    year: string;
  },
  []
>(`
  SELECT a.source_id AS sourceId,a.title,a.category,substr(a.summary,1,600) AS summary,
    substr(a.body_text,1,600) AS bodyText,substr(a.published_at,1,4) AS year
  FROM articles a JOIN sources s ON s.id=a.source_id
  WHERE NOT s.discovery_only AND a.publication_type IN ('news','notice')
    AND a.published_at>='2010' AND a.published_at<'2027'
    AND a.category<>'' AND a.title<>''
  ORDER BY a.published_at,a.url
`);
type Sample = { x: number[]; y: number };
const train: Sample[] = [],
  test: Sample[] = [];
const titles = new Set<string>();
for (const row of rows.iterate()) {
  const positive = /通知|公告|公示/u.test(row.category);
  const negative = /新闻|要闻|报道|科研动态|党建动态|交流动态/u.test(
    row.category,
  );
  if (positive === negative) continue;
  const { title, text } = articleText(row);
  if (titles.has(title)) continue;
  titles.add(title);
  const x = noticeFeatures(title, text).map((name) =>
    featureNames.indexOf(name),
  );
  (row.year < "2026" ? train : test).push({ x, y: Number(positive) });
}
db.close();
if (train.length < 1000 || !train.some((s) => s.y) || train.every((s) => s.y))
  throw new Error("Insufficient labeled articles");

// L2-regularized logistic regression with deterministic full-batch updates.
const w = new Float64Array(featureNames.length);
function probability(x: number[]) {
  return 1 / (1 + Math.exp(-x.reduce((sum, i) => sum + w[i], 0)));
}
for (let step = 0; step < 1200; step++) {
  const gradient = w.map((weight, i) => (i === 0 ? 0 : -2 * weight));
  for (const { x, y } of train) {
    const residual = y - probability(x);
    for (const i of x) gradient[i] += residual;
  }
  for (let i = 0; i < w.length; i++) w[i] += (2 * gradient[i]) / train.length;
}
// Evaluate the same rounded coefficients that ship in the Worker.
for (let i = 0; i < w.length; i++) w[i] = Number(w[i].toFixed(4));
const counts = { tp: 0, fp: 0, tn: 0, fn: 0, deferred: 0 };
for (const { x, y } of test) {
  const p = probability(x);
  if (p >= NOTICE_THRESHOLD) counts[y ? "tp" : "fp"]++;
  else if (p <= NEWS_THRESHOLD) counts[y ? "fn" : "tn"]++;
  else counts.deferred++;
}
console.error({ train: train.length, test: test.length, counts });
console.log(
  JSON.stringify(
    Object.fromEntries(featureNames.map((name, i) => [name, w[i]])),
    null,
    2,
  ),
);
