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
export const participation = z.enum(["event", "procedure", "uncertain"]);
export const participationTask =
  "请逐条判断这段时间安排对读者的用途，不能仅看文章是否叫通知、是否有具体时间地点。event 是面向公众或某一群体可自主选择参加、报名、观看或交流的独立场次，包括有名额和身份限制但向该群体招募参与者的活动，以及有明确主题、主讲人和场次的公开学术交流。procedure 是办事流程、资格与考核环节、指定人员履职、内部安排或公共服务时段，只有当事人需要执行；即使有会场或允许报名办理，也不是供人选择参加的活动。若流程里另有明确邀请旁听或交流的独立场次，可单独判为 event。证据不足以判断能否参与时用 uncertain。先核对这一场次本身的参与资格。可自行选择办理、使用服务或完成准备工作的时段仍属 procedure。仅限按名单或此前遴选结果到场接受评审的环节也属 procedure，不要把整个项目的报名资格推给每个环节。";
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
  // Older proposals predate this field. The provider requires every key.
  participation: participation.nullable().optional(),
  kind: itemKind,
  change: z.enum(["announcement", "update", "cancelled", "resolved"]),
  related: z.string().min(1).max(80).nullable(),
  title: z
    .string()
    .trim()
    .min(1)
    .max(160)
    .describe(
      "为每个事项单独概括简短、可独立阅读的名称。合集内不得用整篇标题代替具体活动。标题含发文动作或文种时，只保留标题中能独立阅读的活动名称和必要限定词，除多日重复的每日时段外，勿将时间、地点、参与方式拼进名称。",
    ),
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
    .describe("导语。提炼最重要的事实，省去卡片已给出的日期、时间和地点。"),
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
  items: z
    .array(statement)
    .max(12)
    .describe(
      "最多 12 个独立事项。大量重复安排请在摘要概括，逐项只列有明确证据的主要场次。",
    ),
});
// Optional generated fields may need cleaning before a strict proposal is stored.
const generatedAnalysis = analysis.extend({
  highlights: z.unknown(),
  // Skip an unsupported link without repeating a paid analysis.
  // Keep a long roundup within the publication limit without retrying it.
  items: z.preprocess(
    (value) => (Array.isArray(value) ? value.slice(0, 12) : value),
    z.array(statement.extend({ linkEvidence: linkEvidence.catch(null) })),
  ),
});
// Recorded by a separate, tool-free read of just the cited posters. This is
// never part of the analysis submission schema.
export const posterReadings = z
  .array(
    z.strictObject({
      imageId: evidenceImage,
      kind: itemKind,
      subject: z.string().trim().min(2).max(160),
      when: excerpt,
      place: z.string().trim().max(160),
    }),
  )
  .max(12);
export const proposal = analysis.extend({
  posterReadings: posterReadings.optional(),
  // Only recorded by the reader, never accepted from the model.
  unavailableImages: z.boolean().optional(),
  documentId: evidenceImage.optional(),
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

export function isParticipationEvent(item: Statement) {
  return (
    item.kind === "activity" &&
    (item.participation === undefined || item.participation === "event")
  );
}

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
  "关联二课活动的预告，卡片会列出时间地点。请用自然的一两句话概括活动特色，保留必要的限定条件。不要重复卡片信息。",
  "提取用途、按重要性排序的三至五个文章关键词（不足时少选）和一至三处逐字连续的原文高亮，优先选择有用的做法、独特信息、关键条件或时间地点。每处只取最关键的短语或短句，力求 8 至 25 字，避免连续整段、宣传语、名单和单字，不够精彩时可以少选。时间使用上海本地 ISO 8601，精确到天时只写 YYYY-MM-DD，依据发布时间理解相对日期，未知填 null。不要用发布日期、届别或历史节点代替有效时间。",
  participationTask,
  "只有 event 可建立 activity，participation 填 event。行政安排或不确定的情形保留在文章摘要中，有独立截止时间、服务影响时再提取 deadline、service_change，两者 participation 填 null。每篇最多 12 条。日程表或分组超过容量时，概述整体安排并提示查看原文，只列最重要的少量独立场次，不要穷举表格中的每一行或把不同日程编成一个场次。不要拆分同一流程的每个步骤。",
  "按独立时间、地点和场次拆分事项。同一活动在同一时间与地点提供多种参与方式时，只提取一个 activity，保留原文明确的人群与参与条件。原文明示分场、不同地点或不同可参加时间时分别提取。activity 为可参加的活动，service_change 为服务影响，deadline 为可行动的机会及申请窗口。原文同时明确报名窗口和实际参加日期时，两段时间分别建立 deadline 和 activity，各自引用对应原文。活动附带的报名、提交作品等待办，优先引用同时写明活动名和行动的连续原文，尤其注意区分同篇不同场次。独立奖学金申请等只建立 deadline，活动开始和结束本身不建立待办。仅提及或回顾不建立事项。title 简洁概括该事项的主题，避开发文套语，locations 只写该场次的实际地点，保留校区、楼栋与房间号。action 仅限原文写明的行动。tags 是本事项的主题词。不要推断未给出的报名资格。",
  "区分事件发生时间、办理窗口、最迟完成期限和历史日期。只有明确在哪天举行的事项才可生成活动。最晚完成日期不能当作举行日。只有原文明示读者可采取的行动和期限时才生成 deadline，截止日不能兼作开始日。单场活动和单次截止只要写明几点，必须保留到分钟（如 2027-01-05T14:30），即使日期与时刻分行也不要省略时刻。时间不明的场次不补全。只有连续多天每天在固定时段举办的活动（如日期范围后另列中午一小时）不是跨夜连续活动。用起止日期 YYYY-MM-DD 表示整个活动期，在 title 末尾注明每日时段，如「读书会（每日 14:00–15:00）」。不可将首日开始和末日结束拼成一个连续时段。重复时段必须保留原文的开放日、休息日或闭馆例外。有限定时写明适用星期或例外，禁止概括为每日。",
  "每次检索只传一段短语，keyword 最多 160 个字符，日期和时刻分别用 YYYY-MM-DD 和 HH:MM。任何关联标识必须逐字复制本轮返回的对应字段。普通通知的重复发布仍是 announcement，非活动的 announcement 不填写 related，返回 null。",
  "有 activity 时先查 search_activities。多活动合集最多检索三次，优先查有二课报名、演出或明确场次的活动。未查到的保留独立场次，禁止编造关联。优先用专有名称，并传入原文明示的日期、时刻。核对主题、主办方、时间、地点和参与身份。相同主题的不同任务或分场不等同。确认匹配二课场次且只是预告时，填实际返回的 youngId，related 为 null。确认匹配通知活动时，youngId 为 null，related 填该活动返回的 occurrence。同一条不同时填写两者。新活动两个字段都填 null。start 和 end 只用原文的时间精度，不从检索结果反填时间、受众和报名要求。",
  "有关联时必须给出 linkEvidence。subject 是文章标题或正文和活动名称共同包含的最有辨识度的连续短语，when 是逐字摘自正文或所引海报的活动日期短句，优先包含明确的月日和时间。核实变更时引述原场次的日期，而 start 和 end 填更新后的日期。没有关联填 null。",
  "判断 unique 时，先排除不同日期、不同用途或面向不同参与身份的记录，再比较剩余候选。原文精确到天，且该日只有一个与原文主题、主办方、参与身份相符的场次，可以确定关联，start 仍然只填日期。若同日还有其他符合的场次且无法区分，或证据不足、资料冲突，则不确定。",
  "新事项的 change 为 announcement。非活动事项的变更、取消、恢复先查 search_items，related 仅限同一事项的 occurrence。活动变更使用 search_activities 的 occurrence。取消没有另给日期时，start 和 end 填 null。查不到填 null。地点相同不足以合并。",
  "时间须按先后顺序，禁止猜测或用不同年份修正原文冲突。原文时间颠倒或无效时，省略该事项，保留其他可信信息。正文只有链接的内容不可推测。未实际读取的附件、标题、描述和工具结果都不能充当正文证据。",
  "没有图片编号时，evidence 只能从给出的 body 中直接复制。时间只写在完整标题、地点只写在简短正文时，完整引用标题并逐字提取正文中的地点，不要自行拼接改写。正文很短时宁可完整复制该段正文。海报上的信息与正文不一致或未在 body 中时，必须引用实际提供的 imageId。",
  "evidence 必须逐字复制支持该事项的一段连续正文，尽量包含该事项的起止时间和影响范围。使用海报时 imageId 填图像对应的编号，title 使用海报上的完整主题，evidence 逐字抄录同一场次的时间和地点（保留上午、下午和完整起止范围），地点也按原文填写；能在正文中逐字找到对应证据时优先使用正文并将 imageId 设为 null，highlights 仍只取文字正文，无正文时必须为空数组。其余 imageId 为 null。不要包含私人联系方式、会议口令等敏感值。",
].join("\n");

function missingLookup(items: Statement[], tools: string[]) {
  if (!tools.includes("search_activities") && items.some(isParticipationEvent))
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

// Whitespace introduced by wrapping a document or rendering Markdown is not
// evidence. Recover the original span, rejecting any substitution or omission.
function verbatim(body: string, quote: string) {
  if (body.includes(quote)) return quote;
  const offsets: number[] = [];
  let compact = "";
  for (let i = 0; i < body.length; i++) {
    if (/\s/u.test(body[i])) continue;
    offsets.push(i);
    compact += body[i];
  }
  const text = quote.replace(/\s/gu, "");
  const at = compact.indexOf(text);
  if (!text || at < 0 || compact.lastIndexOf(text) !== at) return;
  const literal = body.slice(offsets[at], offsets[at + text.length - 1] + 1);
  if (literal.length <= 300) return literal;
}

// Some short notices put the slot in the headline and the venue in the
// body. Only a complete, contiguous pair is eligible, never a bare title.
export function headlineAndVenue(
  item: Statement,
  source: { title?: string; body: string },
) {
  const { title, body } = source;
  if (
    !title ||
    !body.trim() ||
    item.imageId ||
    item.kind !== "activity" ||
    item.change !== "announcement" ||
    item.youngId ||
    item.related ||
    !item.locations.some(
      (location) => location.length >= 3 && body.includes(location),
    )
  )
    return;
  const text = `${title}\n${body}`;
  if (text.length <= 300 && (item.evidence === title || item.evidence === text))
    return text;
}

export function verifyProposal(
  value: unknown,
  source: {
    title?: string;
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
    if (item.imageId) {
      if (!source.imageIds.includes(item.imageId))
        throw Error("unverified evidence");
    } else {
      const literal =
        verbatim(source.body, item.evidence) ??
        (result.items.length === 1
          ? headlineAndVenue(item, source)
          : undefined);
      // The projection skips unsupported entries individually. A bad quote
      // in a roundup should not discard the other sessions or its summary.
      if (literal) item.evidence = literal;
      else if (result.items.length === 1) throw Error("unverified evidence");
    }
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
