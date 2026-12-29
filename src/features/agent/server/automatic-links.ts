import { Prisma, type YoungEvent } from "@/generated/prisma/client";
import {
  formatShanghaiTimestamp,
  nextShanghaiMidnightMs,
  startOfShanghaiDayMs,
} from "@/lib/time/shanghai-format";
import {
  isParticipationEvent,
  itemInterval,
  type Proposal,
  type Statement,
} from "./analysis";
import { currentItemsSql } from "./items";
import type { PosterSource } from "./poster-source";
import { quotedSchedule } from "./schedule-evidence";

type Session = Pick<
  YoungEvent,
  "youngId" | "name" | "startAt" | "endAt" | "location" | "organizer"
>;
type Source = { title: string; body: string };

function normalized(value: string) {
  return value
    .normalize("NFKC")
    .toLowerCase()
    .replace(/[\p{P}\s]+/gu, "");
}

const segmenter = new Intl.Segmenter("zh", { granularity: "word" });
function titleSupported(name: string, source: string) {
  const terms = Array.from(segmenter.segment(name)).filter(
    (part) => part.isWordLike && part.segment.length > 1,
  );
  return (
    terms.length > 0 && terms.every((part) => source.includes(part.segment))
  );
}

// Only publish an unattended lead when its clauses can be read in the
// original. An unsupported lead should not suppress a valid event card.
const sentences = new Intl.Segmenter("zh", { granularity: "sentence" });
export function automaticSummary(
  summary: string,
  body: string,
  highlights: readonly string[],
) {
  const compact = (text: string) => text.normalize("NFKC").replace(/\s+/gu, "");
  const source = compact(body);
  const clauses = summary
    .split(/[，。！？；,!?;\n]+/u)
    .map(compact)
    .filter(Boolean);
  if (clauses.length && clauses.every((clause) => source.includes(clause)))
    return summary;

  // The model often paraphrases. Recover the complete source sentences
  // around its verified highlights, skipping isolated headings and lists.
  const excerpts = new Set<string>();
  let length = 0;
  for (const part of sentences.segment(body)) {
    const sentence = part.segment.trim();
    if (
      !/[。！？!?.][”’」』"]?$/u.test(sentence) ||
      !highlights.some((quote) => sentence.includes(quote)) ||
      excerpts.has(sentence) ||
      length + sentence.length > 100
    )
      continue;
    excerpts.add(sentence);
    length += sentence.length;
    if (excerpts.size === 2) break;
  }
  return [...excerpts].join("");
}

const englishDay = new Intl.DateTimeFormat("en-GB", {
  day: "2-digit",
  month: "long",
  timeZone: "Asia/Shanghai",
});

// The model can distinguish different roles at the same event. It cannot
// certify a link on its own, or fill missing source evidence from the catalog.
export function verifiedSession(
  item: Statement,
  article: Source,
  sessions: Session[],
) {
  const proof = item.linkEvidence;
  if (
    !proof?.unique ||
    !item.youngId ||
    item.kind !== "activity" ||
    item.change !== "announcement" ||
    item.related ||
    item.imageId
  )
    return;
  const source = normalized(`${article.title}\n${article.body}`);
  const subject = normalized(proof.subject);
  if (
    Array.from(subject).length < 2 ||
    !source.includes(subject) ||
    !article.body.includes(proof.when) ||
    Array.from(proof.when).length < 2 ||
    !article.body.includes(item.evidence)
  )
    return;
  const selected = sessions.find((s) => s.youngId === item.youngId);
  if (!selected?.startAt || !normalized(selected.name).includes(subject))
    return;
  const { startsAt, endsAt, startDay, endDay } = itemInterval(item);
  if (!startsAt) return;
  const day = startOfShanghaiDayMs(startsAt);
  const selectedStart = +selected.startAt;
  const schedule = quotedSchedule(proof.when, article.body);
  const local = formatShanghaiTimestamp(selected.startAt);
  if (
    !schedule ||
    (schedule.year && schedule.year !== local.slice(0, 4)) ||
    (schedule.month && schedule.month !== local.slice(5, 7)) ||
    (schedule.day && schedule.day !== local.slice(8, 10)) ||
    (schedule.time && schedule.time !== local.slice(11, 19))
  )
    return;
  // Tool results include precise times. Only a clock in the original
  // passage can rule out a different showing on that same day.
  const precise = Boolean(schedule.time);
  if (
    startOfShanghaiDayMs(selected.startAt) !== day ||
    (!startDay && +startsAt !== +selected.startAt)
  )
    return;
  if (
    endsAt &&
    selected.endAt &&
    (endDay
      ? +endsAt !== nextShanghaiMidnightMs(selected.endAt)
      : +endsAt !== +selected.endAt)
  )
    return;

  // Compare the entire day, not just the first tool page. A shared name
  // cannot choose between two showings without a specific published time.
  const name = normalized(selected.name);
  if (!source.includes(name) && !titleSupported(name, source)) return;
  const others = sessions.filter(
    (s) =>
      s.youngId !== selected.youngId &&
      s.startAt &&
      startOfShanghaiDayMs(s.startAt) === day &&
      (!precise || +s.startAt === selectedStart) &&
      normalized(s.name).includes(subject),
  );
  if (
    others.some(
      (s) =>
        normalized(s.name) === name ||
        (s.startAt && +s.startAt === selectedStart),
    )
  )
    return;
  if (!schedule.day) {
    // A relative expression or time alone is insufficient. Check for a
    // corroborating calendar date, e.g. in a bilingual poster caption.
    const calendar = quotedSchedule(article.body);
    if (!calendar) return;
    const organizer = normalized(selected.organizer ?? "");
    const dated = calendar.day
      ? (!calendar.year || calendar.year === local.slice(0, 4)) &&
        calendar.month === local.slice(5, 7) &&
        calendar.day === local.slice(8, 10)
      : article.body
          .toLowerCase()
          .replace(/\s+/gu, " ")
          .includes(englishDay.format(selected.startAt).toLowerCase());
    if (
      !dated ||
      !source.includes(local.slice(0, 4)) ||
      !organizer ||
      !source.includes(organizer)
    )
      return;
  }
  if (!precise && others.length) {
    // With only a date, require more than a shared topic. The article must
    // identify the organizer, and the candidate must describe its purpose.
    const organizer = normalized(selected.organizer ?? "");
    if (!organizer || !source.includes(organizer)) return;
    if (others.some((s) => titleSupported(normalized(s.name), source))) return;
  }
  return selected;
}

export async function automaticItems(
  tx: Prisma.TransactionClient,
  article: Source,
  draft: Proposal,
  posters?: ReadonlyMap<number, PosterSource>,
) {
  const candidates = draft.items.flatMap((proposed, position) => {
    const item = posters?.get(position)?.item ?? proposed;
    if (
      !item.youngId ||
      !item.linkEvidence?.unique ||
      !isParticipationEvent(item) ||
      item.change !== "announcement" ||
      !item.start ||
      item.imageId ||
      draft.items.some(
        (other) =>
          other !== proposed &&
          isParticipationEvent(other) &&
          other.youngId === item.youngId,
      )
    )
      return [];
    const { startsAt } = itemInterval(item);
    return startsAt ? [{ item, position, startsAt }] : [];
  });
  if (
    !candidates.length ||
    draft.intent === "report" ||
    draft.intent === "change"
  )
    return [];
  const days = [
    ...new Set(
      candidates.map(({ startsAt }) => startOfShanghaiDayMs(startsAt)),
    ),
  ];
  const sessions = await tx.youngEvent.findMany({
    where: {
      sourceMissing: false,
      OR: days.map((day) => ({
        startAt: {
          gte: new Date(day),
          lt: new Date(nextShanghaiMidnightMs(new Date(day))),
        },
      })),
    },
    select: {
      youngId: true,
      name: true,
      startAt: true,
      endAt: true,
      location: true,
      organizer: true,
    },
    take: 501,
  });
  if (sessions.length > 500) return [];
  const occurrences = candidates.map(({ item }) => `young:${item.youngId}`);
  const latest = await tx.$queryRaw<{ occurrence: string; change: string }[]>`
    SELECT occurrence,change FROM (${currentItemsSql(Prisma.sql`ci.occurrence=ANY(${occurrences}::text[])`)}) previous`;
  return candidates.flatMap(({ item, position }) => {
    const session = verifiedSession(
      item,
      posters?.get(position)?.article ?? article,
      sessions,
    );
    if (!session) return [];
    const occurrence = `young:${session.youngId}`;
    if (
      latest.some(
        (row) => row.occurrence === occurrence && row.change !== "announcement",
      )
    )
      return [];
    // Use the official session for the schedule. Never turn free-form model
    // instructions, signup conditions or audience guesses into event facts.
    return [
      {
        position,
        occurrence,
        kind: item.kind,
        change: item.change,
        youngId: session.youngId,
        title: session.name,
        startsAt: session.startAt,
        endsAt: session.endAt,
        locations: session.location ? [session.location] : [],
        evidence: item.evidence,
        audiences: [] as string[],
        tags: item.tags.filter(
          (tag) => article.body.includes(tag) || article.title.includes(tag),
        ),
      },
    ];
  });
}
