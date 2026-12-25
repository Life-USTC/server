<script lang="ts">
import type { OfficialAcademicProfile } from "@/features/catalog/lib/official-academic-profile";
import type { AppLocale } from "@/i18n/config";

let {
  profile,
  locale,
  kind,
  hiddenFacts = [],
  sectionHeading,
}: {
  profile: OfficialAcademicProfile;
  locale: AppLocale;
  kind: "course" | "section";
  hiddenFacts?: readonly (keyof OfficialAcademicProfile)[];
  sectionHeading?: string;
} = $props();

const labels = {
  zh: {
    course: "学校课程资料",
    credits: "学分",
    hours: "学时",
    department: "开课单位",
    language: "授课语言",
    prerequisites: "先修要求",
    assessment: "考核方式",
    grading: "评分制",
    textbook: "教材",
    references: "参考书",
    syllabus: "教学大纲",
  },
  en: {
    course: "Official course information",
    credits: "Credits",
    hours: "Contact hours",
    department: "Department",
    language: "Language of instruction",
    prerequisites: "Prerequisites",
    assessment: "Assessment",
    grading: "Grading scheme",
    textbook: "Textbooks",
    references: "References",
    syllabus: "Syllabus",
  },
};
const lang = $derived(locale === "en-us" ? "en" : "zh");
const copy = $derived(labels[lang]);
const factKeys = [
  "credits",
  "hours",
  "department",
  "language",
  "prerequisites",
  "assessment",
  "grading",
] as const;
const visibleFacts = $derived(
  factKeys.filter((key) => profile[key] !== null && !hiddenFacts.includes(key)),
);
const description = $derived(
  [
    profile.description[lang],
    profile.description[lang === "zh" ? "en" : "zh"],
  ].find((value) => value?.trim() && !/^(none|null)$/i.test(value.trim())),
);
const paragraphs = $derived(
  profile.syllabus[lang].length
    ? profile.syllabus[lang]
    : profile.syllabus[lang === "zh" ? "en" : "zh"],
);
const hasTextbooks = $derived(
  Boolean(profile.textbook || profile.textbooks.length),
);

function comparableText(value: string | null) {
  return (
    value
      ?.normalize("NFKC")
      .toLowerCase()
      .replace(/[^\p{L}\p{N}]/gu, "") ?? ""
  );
}

function citationIsbn(isbn: string) {
  return lang === "zh" ? `（ISBN：${isbn}）` : ` (ISBN: ${isbn})`;
}

const repeatedBook = $derived.by(() => {
  const [book] = profile.textbooks;
  if (
    kind !== "section" ||
    profile.textbooks.length !== 1 ||
    !book ||
    !profile.textbook
  )
    return null;
  const text = comparableText(profile.textbook);
  const isbn = comparableText(book.isbn);
  const name = comparableText(book.nameZh ?? book.nameEn);
  const author = comparableText(book.author);
  const matchesIsbn = isbn && text.includes(isbn);
  const matchesCitation =
    name && author && text.includes(name) && text.includes(author);
  return matchesIsbn || matchesCitation ? book : null;
});
</script>

{#snippet textbookContents()}
  {#if profile.textbook}<p class="whitespace-pre-wrap">{profile.textbook}{#if repeatedBook?.isbn && !comparableText(profile.textbook).includes(comparableText(repeatedBook.isbn))}{citationIsbn(repeatedBook.isbn)}{/if}</p>{/if}
  {#if !repeatedBook && profile.textbooks.length}
    <ul class="grid gap-1">
      {#each profile.textbooks as book (book)}
        <li>{[lang === "zh" ? book.nameZh ?? book.nameEn : book.nameEn ?? book.nameZh, book.author, kind === "course" ? book.isbn : null].filter(Boolean).join(" · ")}{#if kind === "section" && book.isbn}{citationIsbn(book.isbn)}{/if}</li>
      {/each}
    </ul>
  {/if}
{/snippet}

{#if description || visibleFacts.length || hasTextbooks || profile.references || paragraphs.length || profile.syllabus.topics.length}
  <section class="@container/profile grid min-w-0 gap-3 text-sm leading-relaxed [overflow-wrap:anywhere]">
    {#if kind === "course"}
      <h2 class="section-heading">{copy.course}</h2>
    {:else if sectionHeading}
      <h2 class="section-heading">{sectionHeading}</h2>
    {/if}
    {#if description}
      <p class={kind === "section" ? "max-w-[44rem] whitespace-pre-wrap text-[0.9375rem] leading-relaxed" : "max-w-[80ch] whitespace-pre-wrap leading-relaxed"}>{description}</p>
    {/if}
    {#if kind === "section" && (hasTextbooks || profile.references)}
      <dl class="grid grid-cols-[max-content_minmax(0,1fr)] gap-x-3 gap-y-1.5">
        {#if hasTextbooks}
          <dt class="text-muted-foreground">{copy.textbook}</dt>
          <dd class="grid min-w-0 gap-1">{@render textbookContents()}</dd>
        {/if}
        {#if profile.references}
          <dt class="text-muted-foreground">{copy.references}</dt>
          <dd class="whitespace-pre-wrap">{profile.references}</dd>
        {/if}
      </dl>
    {/if}
    {#if visibleFacts.length || (kind === "course" && (hasTextbooks || profile.references))}
      <dl class={['grid gap-x-8 border-t', kind === 'section' ? '@min-[40rem]/profile:grid-cols-2' : '@2xl/detail:grid-cols-2']}>
        {#each visibleFacts as key (key)}
          <div class={['academic-fact-row', kind === 'section' && 'grid-cols-[minmax(0,2fr)_minmax(0,3fr)] gap-x-3']}>
            <dt class="text-muted-foreground">{copy[key]}</dt>
            <dd class="whitespace-pre-wrap tabular-nums">{profile[key]}</dd>
          </div>
        {/each}
        {#if kind === "course" && hasTextbooks}
          <div class="col-span-full academic-fact-row">
            <dt class="text-muted-foreground">{copy.textbook}</dt>
            <dd class="grid min-w-0 gap-1">
              {@render textbookContents()}
            </dd>
          </div>
        {/if}
        {#if kind === "course" && profile.references}
          <div class="col-span-full academic-fact-row">
            <dt class="text-muted-foreground">{copy.references}</dt>
            <dd class="whitespace-pre-wrap">{profile.references}</dd>
          </div>
        {/if}
      </dl>
    {/if}
    {#if paragraphs.length || profile.syllabus.topics.length}
      <details open={!paragraphs.length}>
        <summary class="min-h-11 cursor-pointer py-2 font-medium">{copy.syllabus}</summary>
        {#each paragraphs as paragraph, index (index)}
          {#if paragraph.title}<h3 class="mt-3 font-medium">{paragraph.title}</h3>{/if}
          <p class="mt-1 whitespace-pre-wrap">{paragraph.content}</p>
        {/each}
        {#if profile.syllabus.topics.length}
          <ul class="mt-2 list-disc space-y-1 ps-5">
            {#each profile.syllabus.topics as topic, index (index)}
              <li>{topic.name}{topic.hours === null ? "" : ` · ${topic.hours} ${copy.hours}`}</li>
            {/each}
          </ul>
        {/if}
      </details>
    {/if}
  </section>
{/if}
