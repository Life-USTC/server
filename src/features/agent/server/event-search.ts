import { activityHref } from "@/features/activities/lib/activity";
import { standaloneActivitiesSql } from "@/features/activities/server/activity";
import { publicSearchTerms } from "@/features/search/lib/public-search";
import { Prisma } from "@/generated/prisma/client";
import { parseDateInput } from "@/lib/time/parse-date-input";
import {
  formatShanghaiTimestamp,
  nextShanghaiMidnightMs,
  startOfShanghaiDay,
} from "@/lib/time/shanghai-format";
import { type ItemState, itemState } from "../lib/timeline";
import {
  activitySearchEmbeddingVersion,
  agentSearchEmbeddingVersion,
} from "./search-index";
import { agentNeighborhoods, type Neighbor } from "./search-vectors";
import { campusNames, searchWords, withoutEventYear } from "./search-words";

type ActivitySearchInput = {
  date?: string;
  time?: string;
  keyword?: string;
  limit?: number;
  excludeRevisionId?: string;
};
export type ActivitySearchResult = {
  activityId: string;
  youngId: string | null;
  occurrence: string | null;
  href: string;
  name: string;
  startAt: string | null;
  endAt: string | null;
  startDay: boolean;
  endDay: boolean;
  applyEndAt: string | null;
  location: string | null;
  organizer: string | null;
  category: string | null;
  isActive: boolean;
  state?: ItemState;
};
type EventRow = {
  activityId: string;
  youngId: string | null;
  occurrence: string | null;
  name: string;
  startAt: Date | null;
  endAt: Date | null;
  location: string | null;
  organizer: string | null;
  applyEndAt: Date | null;
  active: boolean;
  category: string | null;
  change: string | null;
  startDay: boolean;
  endDay: boolean;
  exactTime: boolean;
  lexical: number;
};

const resultWindow = 7;
const lexicalWindow = 25;
const minVectorScore = 0.6;
const minUndatedVectorScore = 0.64;

function activityRows(
  now: Date,
  excludeRevisionId?: string,
  officialIds?: string[],
  occurrences?: string[],
) {
  const official =
    officialIds?.length === 0
      ? Prisma.sql`false`
      : officialIds
        ? Prisma.sql`e."youngId"=ANY(${officialIds}::text[]) AND
        e."searchEmbeddingVersion"=${agentSearchEmbeddingVersion}`
        : Prisma.sql`true`;
  const standalone = standaloneActivitiesSql(Prisma.sql`
    ${occurrences ? Prisma.sql`ci.occurrence=ANY(${occurrences}::text[])` : Prisma.sql`true`} AND
    ${excludeRevisionId ? Prisma.sql`ci."revisionId"<>${excludeRevisionId}` : Prisma.sql`true`}`);
  const checkpoint = occurrences
    ? Prisma.sql`i."searchEmbeddingVersion"=${activitySearchEmbeddingVersion}`
    : Prisma.sql`true`;
  return Prisma.sql`
    SELECT e."youngId" AS "activityId",e."youngId",NULL::text AS occurrence,
      e.name,e."startAt",e."endAt",e.location,e."applyEndAt",e.category,
      coalesce(o.name,e.organizer,e.department) AS organizer,e."isActive" AS active,
      NULL::text AS change,false AS "startDay",false AS "endDay",NULL::text AS details
    FROM "YoungEvent" e
    LEFT JOIN "YoungEventOrganizationMember" m ON m."eventId"=e.id AND m.role='organizing_unit'
    LEFT JOIN "YoungOrganization" o ON o."sourceId"=m."organizationSourceId"
    WHERE NOT e."sourceMissing" AND ${official}
    UNION ALL
    SELECT i."activityId",NULL::text AS "youngId",i.occurrence,
      i.title,i."startsAt",i."endsAt",array_to_string(i.locations,' · '),
      NULL::timestamp,NULL::text,NULL::text,
      i.change NOT IN ('cancelled','resolved') AND coalesce(
        i."endsAt" > ${now}, i."startsAt" >= ${startOfShanghaiDay(now)}, false
      ),
      i.change,i."startDay",i."endDay",concat_ws(' ',array_to_string(i.tags,' '),array_to_string(i.audiences,' '),i.action)
    FROM (${standalone}) i
    WHERE ${checkpoint}`;
}
const title = Prisma.sql`lower(normalize(a.name,NFKC))`;
const organizer = Prisma.sql`lower(normalize(coalesce(a.organizer,''),NFKC))`;
const location = Prisma.sql`lower(normalize(coalesce(a.location,''),NFKC))`;
const details = Prisma.sql`lower(normalize(coalesce(a.details,''),NFKC))`;

function contains(field: Prisma.Sql, word: string) {
  return Prisma.sql`strpos(${field},${word})>0`;
}

function allWords(groups: string[][], fields: Prisma.Sql[]) {
  return Prisma.join(
    groups.map((group) => {
      const predicates = group.flatMap((word) =>
        fields.map((field) => contains(field, word)),
      );
      return Prisma.sql`(${Prisma.join(predicates, " OR ")})`;
    }),
    " AND ",
  );
}

function lexicalScore(phrase: string, words: string[]) {
  if (!phrase) return Prisma.sql`0`;
  const groups = (words.length ? words : [phrase]).map((word) => [
    word,
    ...(publicSearchTerms(word)[0]?.aliases ?? []).map((alias) =>
      alias.toLowerCase(),
    ),
  ]);
  const entered = publicSearchTerms(phrase);
  if (entered.length === 1 && entered[0].aliases.length) {
    const names = [
      phrase,
      ...entered[0].aliases.map((alias) => alias.toLowerCase()),
    ];
    groups.splice(0, groups.length, names);
  }
  return Prisma.sql`CASE
    WHEN ${title}=${phrase} THEN 4
    WHEN ${contains(title, phrase)} THEN 3
    WHEN ${allWords(groups, [title])} THEN 2
    WHEN ${allWords(groups, [title, location, organizer, details])} THEN 1
    ELSE 0 END`;
}

function eventScope(date?: string, time?: string) {
  if (!date)
    return {
      eligible: Prisma.sql`true`,
      exactTime: Prisma.sql`false`,
    };
  const day = parseDateInput(`${date}T00:00`);
  const minute = time && parseDateInput(`${date}T${time}`);
  if (!day || (time && !minute)) throw new RangeError("Invalid event date");
  const nextDay = new Date(nextShanghaiMidnightMs(day));
  return {
    eligible: Prisma.sql`a."startAt">=${day.toISOString()}::timestamp
      AND a."startAt"<${nextDay.toISOString()}::timestamp`,
    exactTime: minute
      ? Prisma.sql`coalesce(NOT a."startDay" AND a."startAt">=${minute.toISOString()}::timestamp
          AND a."startAt"<${minute.toISOString()}::timestamp+interval '1 minute',false)`
      : Prisma.sql`false`,
  };
}

function timestamp(d: Date | null) {
  return d ? formatShanghaiTimestamp(d) : null;
}

function combinedScore(row: EventRow, similarity?: number) {
  // Keep chronological order among equally literal titles. A small
  // cosine difference should not bury upcoming sessions of a popular topic.
  if (row.lexical >= 3) return row.lexical;
  const semantic = Math.min(0.99, Math.max(0, ((similarity ?? 0) - 0.5) * 3));
  return row.lexical + semantic;
}

function positiveScores(neighbors: Neighbor[]) {
  return new Map(
    neighbors
      .filter(({ score }) => score > 0.5)
      .map(({ id, score }) => [id, score]),
  );
}

export async function searchActivities(
  db: Prisma.TransactionClient,
  {
    date,
    time,
    keyword,
    limit = resultWindow,
    excludeRevisionId,
  }: ActivitySearchInput,
): Promise<ActivitySearchResult[]> {
  const entered = keyword?.normalize("NFKC").trim().toLowerCase() ?? "";
  if (!date && !entered) return [];
  const phrase =
    excludeRevisionId && date
      ? withoutEventYear(entered, date) || entered
      : entered;
  const { eligible: scope, exactTime } = eventScope(date, time);
  const count = Math.min(25, Math.max(1, Math.floor(limit)));
  const now = new Date();
  const campuses = campusNames(phrase);
  const eligible = campuses.length
    ? Prisma.sql`${scope} AND ${allWords([campuses], [title, location])}`
    : scope;
  const words = searchWords(phrase);
  const lexical = lexicalScore(phrase, words);
  const anchors = words.filter((word) => word.length >= 2);
  const chronology = date
    ? Prisma.sql`"startAt" ASC`
    : Prisma.sql`active DESC,"startAt" DESC NULLS LAST`;
  const semanticCandidates = async () => {
    const scores = new Map<string, number>();
    const threshold = date ? minVectorScore : minUndatedVectorScore;
    if (!phrase) return { rows: [], scores };
    const neighbors = await agentNeighborhoods(["event", "activity"], phrase);
    const official = positiveScores(neighbors.get("event") ?? []);
    const extracted = positiveScores(neighbors.get("activity") ?? []);
    if (!official.size && !extracted.size) return { rows: [], scores };
    const similarity = (row: EventRow) =>
      row.youngId
        ? official.get(row.youngId)
        : row.occurrence
          ? extracted.get(row.occurrence)
          : undefined;

    const current = await db.$queryRaw<
      (EventRow & { eligible: boolean })[]
    >(Prisma.sql`
      SELECT a.*,${exactTime} AS "exactTime",${lexical} AS lexical,(${eligible}) AS eligible
      FROM (${activityRows(now, excludeRevisionId, [...official.keys()], [...extracted.keys()])}) a`);
    // A date can exclude the strongest match. Do not turn the tail of the
    // neighborhood into a high-confidence result just because it survived.
    const floor =
      0.9 * Math.max(0, ...current.map((row) => similarity(row) ?? 0));
    const rows = current.filter((row) => {
      if (!row.eligible) return false;
      const score = similarity(row);
      if (score === undefined) return false;
      scores.set(row.activityId, score);
      if (row.lexical > 0) return true;
      if (score < floor) return false;
      if (score >= threshold) return true;
      // Weaker neighbors need independent support from the event title.
      const name = row.name.normalize("NFKC").toLowerCase();
      return score >= 0.55 && anchors.some((word) => name.includes(word));
    });
    return { rows, scores };
  };
  const keywords = db.$queryRaw<EventRow[]>(Prisma.sql`
      SELECT * FROM (
        SELECT a.*,${exactTime} AS "exactTime",${lexical} AS lexical
        FROM (${activityRows(now, excludeRevisionId)}) a
        WHERE ${eligible}
      ) candidates
      WHERE ${phrase ? Prisma.sql`lexical>0` : Prisma.sql`true`}
      ORDER BY "exactTime" DESC,lexical DESC,${chronology},"activityId"
      LIMIT ${phrase ? lexicalWindow : count}`);
  // A bounded day lookup is cheap. An exact title on that day already
  // identifies every literal showing, including competing sessions.
  const literalDay = date ? await keywords : undefined;
  const exactDayMatch = literalDay?.some(
    (row) => row.lexical === 4 && (!time || row.exactTime),
  );
  const [literal, semantic] = await Promise.all([
    literalDay ?? keywords,
    exactDayMatch
      ? { rows: [], scores: new Map<string, number>() }
      : semanticCandidates(),
  ]);
  const { scores } = semantic;
  const candidates = [
    ...new Map(
      [...semantic.rows, ...literal].map((row) => [row.activityId, row]),
    ).values(),
  ];
  candidates.sort((a, b) => {
    const relevance =
      combinedScore(b, scores.get(b.activityId)) -
      combinedScore(a, scores.get(a.activityId));
    const chronological = date
      ? +(a.startAt ?? 0) - +(b.startAt ?? 0)
      : Number(b.active) - Number(a.active) ||
        +(b.startAt ?? -Infinity) - +(a.startAt ?? -Infinity);
    return (
      Number(b.exactTime) - Number(a.exactTime) ||
      relevance ||
      chronological ||
      a.activityId.localeCompare(b.activityId)
    );
  });
  return candidates.slice(0, count).map((row) => ({
    activityId: row.activityId,
    youngId: row.youngId,
    occurrence: row.occurrence,
    href: activityHref(row.activityId),
    name: row.name,
    startAt: timestamp(row.startAt),
    endAt: timestamp(row.endAt),
    startDay: row.startDay,
    endDay: row.endDay,
    applyEndAt: timestamp(row.applyEndAt),
    location: row.location?.slice(0, 160) ?? null,
    organizer: row.organizer?.slice(0, 160) ?? null,
    category: row.category,
    isActive: row.active,
    state: row.change
      ? itemState(
          {
            startsAt: row.startAt,
            endsAt: row.endAt,
            startDay: row.startDay,
            endDay: row.endDay,
            change: row.change,
          },
          now,
        )
      : undefined,
  }));
}
