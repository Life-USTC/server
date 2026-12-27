<script lang="ts">
import CollectionEmpty from "#lib/components/CollectionEmpty.svelte";
import PageHeader from "#lib/components/PageHeader.svelte";
import { Badge } from "#lib/components/ui/badge/index.js";
import { Button } from "#lib/components/ui/button/index.js";
import { Checkbox } from "#lib/components/ui/checkbox/index.js";
import { Input } from "#lib/components/ui/input/index.js";
import { NativeSelect } from "#lib/components/ui/native-select/index.js";
import { Textarea } from "#lib/components/ui/textarea/index.js";
import AdminWorkspace from "@/features/admin/components/AdminWorkspace.svelte";
import { sourceExcerpts } from "@/features/agent/lib/timeline";
import { parseDateInput } from "@/lib/time/parse-date-input";
import { formatShanghaiTimestamp } from "@/lib/time/shanghai-format";
import type { PageProps } from "./$types";

let { data, form }: PageProps = $props();
const c = $derived(data.copy);
const selected = $derived(data.selected);
const candidate = $derived(data.candidate);
const started = $derived(Boolean(data.control?.enabledAt));
const tokens = $derived(
  data.usage.reduce(
    (n, row) => n + (row._sum.inputTokens ?? 0) + (row._sum.outputTokens ?? 0),
    0,
  ),
);
const runs = $derived(data.usage.reduce((n, row) => n + row._count, 0));
const failures = $derived(
  data.usage.reduce(
    (n, row) => n + (row.status === "failed" ? row._count : 0),
    0,
  ),
);
const stats = $derived([
  [c.today, runs],
  [c.tokens, tokens.toLocaleString(data.locale)],
  [c.todayFailures, failures],
]);
const options = $derived(
  data.states.map((state) => ({
    value: state,
    label: `${c.state[state]} (${data.totals[state] ?? 0})`,
  })),
);
const excerpts = $derived(
  candidate ? sourceExcerpts(candidate.highlights, candidate.items) : [],
);
const stamp = (value: Date) =>
  formatShanghaiTimestamp(value).slice(0, 16).replace("T", " ");
const eventOptions = $derived([
  { value: "", label: c.linkNone },
  ...data.events.map((event) => ({
    value: event.youngId,
    label: [
      event.name,
      event.startAt ? stamp(event.startAt) : c.unknown,
      event.location,
    ]
      .filter(Boolean)
      .join(" · "),
  })),
]);
function dateLabel(input: string | null) {
  if (!input || input.length === 10) return input ?? c.unknown;
  const value = parseDateInput(input);
  return value ? stamp(value) : input;
}
</script>

<svelte:head><title>{c.title} - Life@USTC</title></svelte:head>
<AdminWorkspace>
  {#snippet header()}
    <PageHeader title={c.title} inlineActions>
      {#snippet actions()}<Badge variant="outline">{started ? c.active : c.paused}</Badge>{/snippet}
    </PageHeader>
  {/snippet}
  <div class="grid min-w-0 grid-cols-1 gap-5 wrap-anywhere [&_button]:max-w-full [&_button]:whitespace-normal">
    {#if form}<p
        class={form.saved ? "text-primary-text" : "text-destructive-text"}
        aria-live="polite"
      >
        {form.saved ? c.saved : c.conflict}
      </p>{/if}
    {#if !data.configured}<p class="text-muted-foreground text-sm">{c.notConfigured}</p>{/if}
    <div class="flex min-w-0 flex-wrap items-center gap-x-5 gap-y-3 border-b pb-4">
      <form method="GET" class="flex min-w-0 flex-wrap items-center gap-2">
        <NativeSelect name="state" aria-label={c.waiting} value={data.filter} {options} />
        <Button type="submit">{c.view}</Button>
      </form>
      {#if data.rows.length > 1 || data.page > 1}
        <details class="min-w-0 open:basis-full">
          <summary class="cursor-pointer text-sm font-medium">{c.switchArticle}</summary>
          <ul class="record-list max-h-64 overflow-y-auto">
            {#each data.rows as row (row.revisionId)}
              <li>
                <a
                  href={`?state=${data.filter}&page=${data.page}&revision=${encodeURIComponent(row.revisionId)}#review`}
                  class="grid gap-1 py-3 text-sm hover:text-primary-text aria-[current=page]:text-primary-text"
                  aria-current={selected?.revisionId === row.revisionId ? "page" : undefined}
                >
                  <span class="font-medium break-words">{row.title}</span>
                  <span class="text-muted-foreground text-xs">
                    {row.source} · {stamp(row.updatedAt)}
                  </span>
                </a>
              </li>
            {/each}
          </ul>
          <div class="flex flex-wrap gap-2">
            {#if data.page > 1}<Button
                href={`?state=${data.filter}&page=${data.page - 1}`}
                variant="outline"
              >
                {c.previous}
              </Button>{/if}
            {#if data.page * data.limit < data.totals[data.filter]}<Button
                href={`?state=${data.filter}&page=${data.page + 1}`}
                variant="outline"
              >
                {c.next}
              </Button>{/if}
          </div>
        </details>
      {/if}
      <details class="min-w-0 open:basis-full">
        <summary class="cursor-pointer text-sm font-medium">{c.settings}</summary>
        <p class="text-muted-foreground my-3 text-sm">
          {c.settingsHint}
          {data.control?.scanFinished ? c.archiveDone : ""}
        </p>
        <form method="POST" class="flex flex-wrap items-end gap-3 text-sm">
          <label class="grid min-w-0 grid-cols-1 gap-1">
            {c.days}<Input
              type="number"
              class="w-36 max-w-full"
              required
              name="archiveDays"
              min="0"
              max="36500"
              value={data.control?.archiveDays ?? 30}
            />
          </label>
          <label class="grid min-w-0 grid-cols-1 gap-1">
            {c.daily}<Input
              type="number"
              class="w-36 max-w-full"
              required
              name="dailyLimit"
              min="1"
              max="10000"
              value={data.control?.dailyLimit ?? 200}
            />
          </label>
          <Button type="submit" name="operation" value="start" disabled={!data.configured}>
            {started ? c.save : c.start}
          </Button>
          {#if started}<Button type="submit" variant="outline" name="operation" value="pause">
              {c.pause}
            </Button>{/if}
        </form>
        <form method="POST" class="mt-4 flex flex-wrap items-end gap-3 text-sm">
          <label class="grid min-w-0 gap-1">
            {c.manual}<Input name="target" maxlength={80} required />
          </label>
          <Button type="submit" name="operation" variant="outline" value="queue">{c.queue}</Button>
        </form>
      </details>
      <details class="min-w-0 open:basis-full">
        <summary class="cursor-pointer text-sm font-medium">{c.runDetails}</summary>
        <dl class="my-3 grid gap-3 sm:grid-cols-3">
          {#each stats as [label, value] (label)}
            <div>
              <dt class="text-muted-foreground text-sm">{label}</dt>
              <dd class="mt-1 text-lg font-semibold tabular-nums">{value}</dd>
            </div>
          {/each}
        </dl>
        <p class="text-muted-foreground my-2 text-sm">{c.privacy}</p>
        <ul class="divide-y text-sm">
          {#each data.latest as run (run.id)}
            <li class="flex flex-wrap gap-x-3 gap-y-1 py-2 tabular-nums">
              <time>{stamp(run.startedAt)}</time><strong>{run.purpose}</strong>
              <span>{run.model} · v{run.version}</span><span>{run.status}</span>
              <span>{run.elapsedMs ?? "—"} ms</span><span>
                {c.input}
                {run.inputTokens} · {c.output}
                {run.outputTokens}
              </span>
              <span class="text-muted-foreground break-all">
                {run.tools.join(" → ") || c.noTools}
              </span>
            </li>
          {:else}<li>{c.noData}</li>{/each}
        </ul>
      </details>
    </div>
    {#if selected}
      {#key selected.revisionId}
        <form
          method="POST"
          id="review"
          class="grid min-w-0 scroll-mt-20 items-start gap-5 [overflow-wrap:anywhere] lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)] lg:gap-x-10"
        >
          <input type="hidden" name="target" value={selected.revisionId} />
          <input type="hidden" name="runId" value={selected.runId ?? ""} />
          <header class="grid min-w-0 gap-1.5 lg:col-span-2">
            <h2 class="text-xl font-semibold">{selected.title}</h2>
            <div class="record-meta flex flex-wrap items-baseline gap-x-3 gap-y-1">
              <span>{selected.source}</span>
              <time datetime={selected.updatedAt.toISOString()}>{stamp(selected.updatedAt)}</time>
              <span>{selected.live ? c.live : c.history}</span>
              <a class="text-primary-text underline-offset-4 hover:underline" href={`/news/${encodeURIComponent(selected.publicationId)}`} target="_blank" rel="noreferrer">
                {c.source} ↗
              </a>
            </div>
          </header>
          {#if candidate}
            <div class="grid min-w-0 gap-3">
              <label class="grid gap-2 text-sm font-medium">
                {c.summary}<Textarea
                  class="font-normal leading-6"
                  name="summary"
                  required
                  maxlength={400}
                  value={candidate.summary}
                  readonly={data.filter !== "review"}
                />
              </label>
              {#if data.filter === "review"}
                <details class="text-sm">
                  <summary class="cursor-pointer text-muted-foreground hover:text-foreground">{c.editTags}</summary>
                  <label class="mt-2 grid gap-1">
                    {c.onePerLine}<Textarea name="tags" value={candidate.tags.join("\n")} />
                  </label>
                </details>
              {:else if candidate.tags.length}
                <p class="record-meta">{candidate.tags.join(" · ")}</p>
              {/if}
              {#each candidate.items as item, position (item)}
                {@const event = data.events.find((e) => e.youngId === item.youngId)}
                {@const prior = data.related.find((r) => r.occurrence === item.related)}
                {@const canChooseEvent =
                  data.filter === "review" &&
                  item.kind === "activity" &&
                  item.change === "announcement" &&
                  data.events.length > (event ? 1 : 0)}
                <section class="grid min-w-0 gap-2 border-t pt-4 text-sm">
                  <div class="flex flex-wrap items-baseline gap-x-3 gap-y-1">
                    <h3 class="font-medium text-base">{item.title}</h3>
                    <span class="record-meta">{c.kind[item.kind]}</span>
                    {#if item.change !== "announcement"}
                      <strong class="font-medium text-primary-text">{c.change[item.change]}</strong>
                    {/if}
                  </div>
                  <div class="flex flex-wrap items-baseline gap-x-3 gap-y-1 text-muted-foreground">
                    <span class="tabular-nums text-foreground">{dateLabel(item.start)} – {dateLabel(item.end)}</span>
                    {#if item.locations.length}<span>{item.locations.join("、")}</span>{/if}
                    {#if item.audiences.length}<span>{item.audiences.join("、")}</span>{/if}
                    {#if candidate.items.length > 1}
                      {@const number = excerpts.indexOf(item.evidence) + 1}
                      <a class="text-primary-text hover:underline" href={`#excerpt-${number}`}>{c.evidence} {number}</a>
                    {/if}
                  </div>
                  {#if item.action}<p class="leading-relaxed">{item.action}</p>{/if}
                  {#if event}
                    <div class="flex min-w-0 flex-wrap items-baseline gap-x-2 gap-y-1">
                      <a
                        class="text-primary-text underline"
                        href={`/catalog/young-events/${event.youngId}`}
                      >
                        {event.name} · {event.startAt ? stamp(event.startAt) : c.unknown}
                      </a>
                      {#if candidate.automaticLinks?.includes(event.youngId)}
                        <span class="record-meta">{c.linkAutomatic}</span>
                      {:else if data.filter === "review"}
                        <span class="record-meta">{c.linkPending}</span>
                      {/if}
                    </div>
                  {:else if canChooseEvent}
                    <p class="record-meta">{c.linkPending}</p>
                  {/if}
                  {#if prior}<a
                      class="text-primary-text underline"
                      href={`/news/${prior.publicationId}`}
                    >
                      {c.related} · {prior.title}
                    </a>
                  {:else if item.change !== "announcement"}<p class="text-destructive-text">
                      {c.linkMissing}
                    </p>{/if}
                  {#if data.filter === "review"}
                    <details>
                      <summary class="cursor-pointer">{c.edit}</summary>
                      <div class="mt-3 grid gap-3">
                        <label class="grid gap-1">
                          {c.itemTitle}<Input
                            name={`title-${position}`}
                            value={item.title}
                            maxlength={160}
                          />
                        </label>
                        {#if canChooseEvent}
                          <label class="grid min-w-0 gap-1">
                            {c.linkSelect}<NativeSelect
                              class="w-full min-w-0"
                              name={`youngId-${position}`}
                              value={item.youngId ?? ""}
                              options={eventOptions}
                            />
                          </label>
                        {/if}
                        <p class="text-muted-foreground">{c.precision}</p>
                        <div class="grid min-w-0 gap-2 md:grid-cols-2">
                          {#each ["start", "end"] as field (field)}
                            <label class="grid min-w-0 gap-1">
                              {field === "start" ? c.begins : c.ends}<Input
                                name={`${field}-${position}`}
                                maxlength={35}
                                value={(field === "start" ? item.start : item.end) ?? ""}
                              />
                            </label>
                          {/each}
                        </div>
                        <p class="text-muted-foreground">{c.onePerLine}</p>
                        <div class="grid min-w-0 gap-2 md:grid-cols-3">
                          <label class="grid gap-1">
                            {c.place}<Textarea
                              name={`locations-${position}`}
                              value={item.locations.join("\n")}
                            />
                          </label>
                          <label class="grid gap-1">
                            {c.audience}<Textarea
                              name={`audiences-${position}`}
                              value={item.audiences.join("\n")}
                            />
                          </label>
                          <label class="grid gap-1">
                            {c.tags}<Textarea
                              name={`tags-${position}`}
                              value={item.tags.join("\n")}
                            />
                          </label>
                        </div>
                        <label class="grid gap-1">
                          {c.action}<Textarea
                            name={`action-${position}`}
                            value={item.action ?? ""}
                            maxlength={300}
                          />
                        </label>
                      </div>
                    </details>
                    <div class="flex flex-wrap gap-3">
                      {#if item.youngId}<label class="flex items-center gap-2">
                          <Checkbox name={`unlink-${position}`} />{c.unlink}
                        </label>{/if}
                      <label class="flex items-center gap-2">
                        <Checkbox name={`skip-${position}`} />{c.skip}
                      </label>
                    </div>
                  {/if}
                </section>
              {/each}
            </div>
            {#if excerpts.length || candidate.imageIds.length}
              <aside class="grid min-w-0 gap-3 border-t pt-4 lg:border-t-0 lg:pt-0" aria-label={c.highlight}>
                <h3 class="font-medium text-sm">{c.highlight}</h3>
                {#each excerpts as quote, index (quote)}
                  <div id={`excerpt-${index + 1}`} class="grid scroll-mt-20 gap-1 border-l-2 pl-3 target:border-primary">
                    {#if candidate.items.length > 1}<span class="record-meta">{c.evidence} {index + 1}</span>{/if}
                    <blockquote class="text-sm leading-relaxed whitespace-pre-line">{quote}</blockquote>
                  </div>
                {/each}
                {#each candidate.imageIds as id (id)}
                  <a href={`/api/publications/images/${id}`} target="_blank" rel="noopener" class="text-primary-text text-sm underline">
                    {c.poster} ↗
                  </a>
                {/each}
              </aside>
            {/if}
          {:else}<p class="text-sm text-muted-foreground">{c.loading}</p>{/if}
          <div class="flex min-w-0 flex-wrap gap-2 border-t pt-4 lg:col-span-2">
            {#if data.filter === "review"}
              <Button
                type="submit"
                name="operation"
                value="approve"
                variant="primary"
                disabled={!candidate}
              >
                {c.approve}
              </Button>
              <Button
                type="submit"
                name="operation"
                value="reject"
                variant="outline"
                formnovalidate
              >
                {c.reject}
              </Button>
            {/if}
            {#if data.filter === "approved"}
              <Button type="submit" name="operation" value="retract" variant="destructive">
                {c.retract}
              </Button>
            {:else if data.filter !== "queued" && data.filter !== "running"}
              <Button
                type="submit"
                name="operation"
                value="retry"
                variant="outline"
                formnovalidate
              >
                {c.retry}
              </Button>
            {/if}
          </div>
        </form>
      {/key}
    {:else}
      <CollectionEmpty variant="quiet" title={c.noData} />
      {#if data.page > 1}<Button href={`?state=${data.filter}`}>{c.previous}</Button>{/if}
    {/if}
  </div>
</AdminWorkspace>
