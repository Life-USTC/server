import { hash } from "node:crypto";
import * as z from "zod";
import { parseDateInput } from "@/lib/time/parse-date-input";
import { nextShanghaiMidnightMs } from "@/lib/time/shanghai-format";

export const ANALYSIS_VERSION = 1;
const term = z.string().trim().min(1).max(80);
const highlightLimit = 4;
const excerpt = z.string().trim().min(1).max(300);
const highlight = excerpt.refine((text) => Array.from(text).length > 1);
const stamp = z.string().trim().min(10).max(35).nullable();
export const evidenceImage = z.string().regex(/^[a-f0-9]{64}$/);
export const itemKind = z.enum(["activity", "service_change", "deadline"]);
const linkEvidence = z
  .strictObject({
    subject: term,
    when: excerpt,
    unique: z
      .boolean()
      .describe(
        "日期、主题、组织者及参加身份符合且只有一场合理候选时为 true。缺少具体时刻不等于有多个场次。若存在冲突、必要证据不足或多个合理候选，填 false。",
      ),
  })
  .nullable()
  .optional();
export const statement = z.strictObject({
  linkEvidence,
  kind: itemKind,
  change: z.enum(["announcement", "update", "cancelled", "resolved"]),
  related: z.string().min(1).max(80).nullable(),
  title: z.string().trim().min(1).max(160),
  start: stamp,
  end: stamp,
  locations: z.array(term).max(20),
  audiences: z.array(term).max(12),
  tags: z.array(term).max(10),
  action: excerpt.nullable(),
  evidence: excerpt,
  imageId: evidenceImage.nullable(),
  youngId: term.nullable(),
});
export const analysis = z.strictObject({
  summary: z
    .string()
    .trim()
    .min(1)
    .max(400)
    .describe(
      "导语。若有关联的二课场次，逐字摘录最有信息量的原文分句，仅用标点衔接，省去卡片已给出的日期、时间和地点。",
    ),
  intent: z.enum([
    "announcement",
    "opportunity",
    "report",
    "guide",
    "change",
    "other",
  ]),
  tags: z.array(term).max(12),
  highlights: z.array(excerpt).max(highlightLimit),
  items: z.array(statement).max(12),
});
// Optional generated fields may need cleaning before a strict proposal is stored.
const generatedAnalysis = analysis.extend({
  highlights: z.unknown(),
  // Skip an unsupported link without repeating a paid analysis.
  items: z
    .array(statement.extend({ linkEvidence: linkEvidence.catch(null) }))
    .max(12),
});
export const proposal = analysis.extend({
  // Written by the queue after checking the catalog, never by the model.
  automaticLinks: z.array(term).max(12).optional(),
  skipped: z
    .array(
      z.strictObject({
        position: z.number().int().min(0).max(11),
        reason: term,
      }),
    )
    .max(12)
    .optional(),
  eventChoices: z.array(term).max(18).optional(),
  imageIds: z.array(evidenceImage).max(8),
});
export type Proposal = z.infer<typeof proposal>;
export type Statement = z.infer<typeof statement>;

export function itemInterval({ start, end }: Pick<Statement, "start" | "end">) {
  function parse(value: string | null) {
    if (value === null) return null;
    const parsed = parseDateInput(
      value.length === 10 ? `${value}T00:00` : value,
    );
    if (!parsed) throw new Error("Invalid campus date");
    return parsed;
  }
  const startsAt = parse(start);
  let endsAt = parse(end);
  const startDay = start?.length === 10;
  const endDay = end?.length === 10;
  // Store the exclusive boundary of an inclusive last day, never an invented cutoff hour.
  if (endsAt && endDay) endsAt = new Date(nextShanghaiMidnightMs(endsAt));
  if (
    startsAt &&
    endsAt &&
    (endsAt < startsAt || (endDay && +endsAt === +startsAt))
  )
    throw new Error("Invalid campus interval");
  return { startsAt, endsAt, startDay, endDay };
}

function normalized(text: string) {
  return text.normalize("NFKC").toLowerCase().replace(/\s+/gu, "");
}
export function occurrenceId(
  item: Statement,
  revisionId: string,
  position: number,
) {
  if (item.related) return item.related;
  if (item.youngId) return `young:${item.youngId}`;
  const { startsAt, endsAt, startDay, endDay } = itemInterval(item);
  // Keep unknown times distinct. Similarity alone cannot establish identity.
  const identity =
    startsAt || endsAt
      ? [
          item.kind,
          normalized(item.title),
          startsAt,
          endsAt,
          startDay,
          endDay,
          item.locations.map(normalized).sort(),
          item.audiences.map(normalized).sort(),
        ]
      : [revisionId, position];
  return hash("sha256", JSON.stringify(identity), "hex");
}

export const analysisTask = [
  "逐篇分析公开原文。summary 是读者直接阅读的导语，用一两句话概括最有信息量的具体事实，力求不超过 100 字。新闻和回顾直接从有用的结论、做法、成果或发现写起，省略出席人数、流程和主办单位罗列。预告突出本场特色与参与条件。通知交代受影响的人、时间、范围和明确要求。摘要中的资格、费用和报名要求必须直接引用原文中的表述，不要推论。不要重复标题、宣传套话或泛泛表态。不要根据当前日期补充活动状态，也不要写原文未提及哪些后续安排。原文明示取消、延期或截止时间的须保留。",
  "关联二课活动的预告，卡片会列出时间地点。其 summary 请直接摘取原文中最有信息量、可独立阅读的完整分句，按原意用标点连接成自然的一两句话，保留原词和限定条件，不换词或添加解释。不要重复卡片信息。",
  "提取用途、多维标签和一至三处逐字连续的原文高亮，优先选择有用的做法、独特信息、关键条件或时间地点。每处只取最关键的短语或短句，力求 8 至 25 字，避免连续整段、宣传语、名单和单字，不够精彩时可以少选。时间使用上海本地 ISO 8601，精确到天时只写 YYYY-MM-DD，依据发布时间理解相对日期，未知填 null。不要用发布日期、届别或历史节点代替有效时间。",
  "按独立时间、地点和场次拆分事项。同一活动在同一时间与地点提供多种参与方式时，只提取一个 activity，保留原文明确的人群与参与条件。原文明示分场、不同地点或不同可参加时间时分别提取。activity 为可参加的活动，service_change 为服务影响，deadline 为可行动的机会及申请窗口。原文同时明确报名窗口和实际参加日期时，两段时间分别建立 deadline 和 activity，各自引用对应原文。仅提及或回顾不建立事项。action 仅限原文写明的行动。tags 是本事项的主题词。不要推断未给出的报名资格。",
  "每个 activity 先查 search_activities。优先用专有名称，并传入原文明示的日期、时刻。核对主题、主办方、时间、地点和参与身份。相同主题的不同任务或分场不等同。确认匹配二课场次且只是预告时，填实际返回的 youngId，related 为 null。确认匹配通知活动时，youngId 为 null，related 填该活动返回的 occurrence。同一条不同时填写两者。新活动两个字段都填 null。start 和 end 只用原文的时间精度，不从检索结果反填时间、受众和报名要求。",
  "有关联时必须给出 linkEvidence。subject 是文章标题或正文和活动名称共同包含的最有辨识度的连续短语，when 是逐字摘自正文的活动日期短句，优先包含明确的月日和时间。核实变更时引述原场次的日期，而 start 和 end 填更新后的日期。没有关联填 null。",
  "判断 unique 时，先排除不同日期、不同用途或面向不同参与身份的记录，再比较剩余候选。原文精确到天，且该日只有一个与原文主题、主办方、参与身份相符的场次，可以确定关联，start 仍然只填日期。若同日还有其他符合的场次且无法区分，或证据不足、资料冲突，则不确定。",
  "新事项的 change 为 announcement。非活动事项的变更、取消、恢复先查 search_items，related 仅限同一事项的 occurrence。活动变更使用 search_activities 的 occurrence。取消没有另给日期时，start 和 end 填 null。查不到填 null。地点相同不足以合并。",
  "evidence 必须逐字复制支持该事项的一段连续正文，尽量包含该事项的起止时间和影响范围。使用海报时 imageId 填图像对应的编号，evidence 抄录海报关键文字，highlights 仍只取文字正文，无正文时必须为空数组。其余 imageId 为 null。不要包含私人联系方式、会议口令等敏感值。",
].join("\n");

function missingLookup(items: Statement[], tools: string[]) {
  if (
    !tools.includes("search_activities") &&
    items.some((i) => i.kind === "activity")
  )
    return "search_activities";
  if (
    !tools.includes("search_items") &&
    items.some((i) => i.kind !== "activity" && i.change !== "announcement")
  )
    return "search_items";
}

export function missingAnalysisLookup(value: unknown, tools: string[]) {
  return missingLookup(generatedAnalysis.parse(value).items, tools);
}

export function verifyProposal(
  value: unknown,
  source: {
    body: string;
    imageIds: string[];
    events: Set<string>;
    related: Map<string, string>;
    tools: string[];
  },
) {
  const result = generatedAnalysis.parse(value);
  const highlights = new Set<string>();
  if (Array.isArray(result.highlights)) {
    for (const candidate of result.highlights) {
      const text = highlight.safeParse(candidate);
      if (text.success && source.body.includes(text.data))
        highlights.add(text.data);
      if (highlights.size === highlightLimit) break;
    }
  }
  for (const item of result.items) {
    if (
      item.related &&
      (item.youngId ||
        (item.kind !== "activity" && item.change === "announcement"))
    )
      throw Error("unexpected relation");
    itemInterval(item);
    if (
      item.imageId
        ? !source.imageIds.includes(item.imageId)
        : !source.body.includes(item.evidence)
    )
      throw Error("unverified evidence");
    if (
      item.youngId !== null &&
      (item.kind !== "activity" || !source.events.has(item.youngId))
    )
      throw Error("unverified event evidence");
    if (item.related !== null && source.related.get(item.related) !== item.kind)
      throw Error("unverified relation");
  }
  const required = missingLookup(result.items, source.tools);
  if (required === "search_activities") throw Error("missing lookup");
  if (required === "search_items") throw Error("missing related lookup");
  return { ...result, highlights: [...highlights], imageIds: source.imageIds };
}
