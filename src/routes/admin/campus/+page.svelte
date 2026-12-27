<script lang="ts">
import ChevronDown from "@lucide/svelte/icons/chevron-down";
import RefreshCw from "@lucide/svelte/icons/refresh-cw";
import Settings2 from "@lucide/svelte/icons/settings-2";
import { onMount } from "svelte";
import PageHeader from "#lib/components/PageHeader.svelte";
import { Button } from "#lib/components/ui/button/index.js";
import { Input } from "#lib/components/ui/input/index.js";
import { NativeSelect } from "#lib/components/ui/native-select/index.js";
import AdminWorkspace from "@/features/admin/components/AdminWorkspace.svelte";
import { formatShanghaiTimestamp } from "@/lib/time/shanghai-format";
import { invalidateAll } from "$app/navigation";
import type { PageProps } from "./$types";

let { data, form }: PageProps = $props();
const c = $derived(data.copy);
const running = $derived(Boolean(data.control?.enabledAt));
const daily = $derived(data.control?.dailyLimit ?? 200);
const jobs = $derived(data.view === "jobs");
const stats = $derived(data.summary);
const finished = $derived(stats.complete + stats.failed);
const pages = $derived(Math.ceil(data.total / data.limit));
const maximum = $derived(Math.max(1, ...data.trend.map((t) => t.calls)));
const statuses = $derived(
  jobs
    ? ["all", "published", "partial", "skipped", "failed", "queued", "running"]
    : ["all", "complete", "failed", "running"],
);
const number = (n: number) => n.toLocaleString(data.locale);
const duration = (ms: number | null) =>
  ms === null ? "—" : ms < 1000 ? `${ms} ms` : `${(ms / 1000).toFixed(2)} s`;
const stamp = (value: Date) =>
  formatShanghaiTimestamp(value).slice(5, 16).replace("T", " ");
const label = (strings: Record<string, string>, key: string | null) =>
  key && Object.hasOwn(strings, key) ? strings[key] : c.unknown;
const purpose = (key: string) =>
  label(c.purposes, key.startsWith("qq_") ? "qq" : key);
const url = (state: string, page = 1) =>
  `?${new URLSearchParams({ view: data.view, range: data.range, purpose: data.purpose, state, page: String(page) })}`;
const metrics = $derived([
  { name: c.calls, value: number(stats.calls) },
  {
    name: c.success,
    value: finished
      ? `${((100 * stats.complete) / finished).toFixed(1)}%`
      : "—",
  },
  { name: c.failures, value: number(stats.failed), alert: stats.failed > 0 },
  { name: c.latency, value: duration(stats.p95), hint: c.latencyHint },
  { name: c.tokens, value: number(stats.input + stats.output) },
]);
let loading = $state(false);
let settingsOpen = $state(false);
async function refresh() {
  if (loading) return;
  loading = true;
  try {
    await invalidateAll();
  } finally {
    loading = false;
  }
}
onMount(() => {
  const timer = setInterval(() => {
    if (!document.hidden && !settingsOpen) void refresh();
  }, 60000);
  return () => clearInterval(timer);
});
</script>

<svelte:head><title>{c.title} - Life@USTC</title></svelte:head>

{#snippet status(value:string)}
  <span class="inline-flex shrink-0 items-center gap-1.5 text-xs font-medium"
    class:text-destructive-text={value==="failed"||value==="abandoned"}
    class:text-muted-foreground={value==="skipped"||value==="queued"}
    class:text-primary-text={value==="complete"||value==="published"}>
    <span class="size-1.5 rounded-full bg-current"></span>
    {label(c.statuses,value)}
  </span>
{/snippet}

{#snippet usage(input:number,cached:number,output:number)}
  <span>{c.input} {number(input)}</span>
  <span>{c.cached} {number(cached)}</span>
  <span>{c.output} {number(output)}</span>
{/snippet}

<AdminWorkspace>
  {#snippet header()}
    <PageHeader title={c.title} inlineActions actionsClass="w-auto">
      {#snippet actions()}
        <span class="text-xs text-muted-foreground tabular-nums hidden sm:inline">{c.refreshed} {stamp(data.asOf)} · {c.zone}</span>
        <Button variant="outline" size="sm" onclick={refresh} disabled={loading}>
          <RefreshCw class={loading?"animate-spin":""} aria-hidden="true" />{c.update}
        </Button>
      {/snippet}
    </PageHeader>
  {/snippet}
  <div class="grid min-w-0 grid-cols-1 gap-5 wrap-anywhere">
    <div class="flex flex-wrap items-center justify-between gap-3 border-b">
      <nav class="flex gap-6 text-sm font-medium">
        {#each ["runs","jobs"] as tab (tab)}
          <a class="border-b-2 border-transparent pb-3 pt-2 text-muted-foreground hover:text-foreground aria-[current=page]:border-primary aria-[current=page]:text-primary-text"
            href={tab==="runs"?"?view=runs":"?view=jobs"} aria-current={data.view===tab?"page":undefined}>{tab==="runs"?c.runs:c.jobs}</a>
        {/each}
      </nav>
      <div class="mb-2 flex items-center gap-2 text-sm text-muted-foreground">
        <span>{c.automation}</span>
        <span class="inline-flex items-center gap-1.5 text-xs"><span class="size-1.5 rounded-full" class:bg-primary={running} class:bg-muted-foreground={!running}></span>{running?c.active:c.paused}</span>
        <Button aria-label={c.settings} title={c.settings} aria-expanded={settingsOpen} variant="ghost" size="icon" class="size-8" onclick={()=>settingsOpen=!settingsOpen}>
          <Settings2 aria-hidden="true" />
        </Button>
      </div>
    </div>
    {#if form}
      <p role="status" class="text-sm" class:text-destructive-text={!form.saved}>{form.saved?c.saved:c.conflict}</p>
    {/if}
    {#if !data.configured}
      <p class="text-sm text-muted-foreground">{c.unconfigured}</p>
    {:else if running && data.usedToday>=daily}
      <p class="text-sm text-muted-foreground">{c.limit}</p>
    {/if}
    {#if settingsOpen}
      <section class="grid gap-3 rounded-xl border p-4">
        <h2 class="font-semibold">{c.settings}</h2>
        <p class="text-sm text-muted-foreground">{c.hint}</p>
        <div class="flex flex-wrap items-end gap-3">
          <form method="POST" class="flex min-w-0 flex-wrap items-end gap-3 text-sm">
            <input type="hidden" name="operation" value="start"/>
            <label class="grid gap-1">{c.daily}<Input type="number" required name="dailyLimit" min="1" max="10000" value={daily}/></label>
            <label class="grid gap-1">{c.days}<Input type="number" required name="archiveDays" min="0" max="36500" value={data.control?.archiveDays??0}/></label>
            <Button type="submit" disabled={!data.configured}>{running?c.save:c.start}</Button>
          </form>
          {#if running}
            <form method="POST">
              <Button variant="outline" type="submit" name="operation" value="pause">{c.pause}</Button>
            </form>
          {/if}
        </div>
      </section>
    {/if}
    {#if !jobs}
      <form method="GET" class="flex min-w-0 flex-wrap items-center gap-2">
        <input type="hidden" name="view" value="runs"/>
        <NativeSelect name="range" aria-label={c.period} value={data.range} options={Object.entries(c.windows).map(([value,label])=>({value,label}))}/>
        <NativeSelect name="purpose" aria-label={c.scope} value={data.purpose} options={Object.entries(c.purposes).map(([value,label])=>({value,label}))}/>
        <Button type="submit" variant="outline">{c.filter}</Button>
      </form>
      <section class="grid min-w-0 gap-5 rounded-xl border px-4 py-4 sm:p-5" aria-label={c.trend}>
        <dl class="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-5">
          {#each metrics as metric (metric.name)}
            <div title={metric.hint}>
              <dt class="text-sm text-muted-foreground">{metric.name}</dt>
              <dd class="mt-1 text-xl font-semibold tabular-nums sm:text-2xl" class:text-destructive-text={metric.alert}>
                {#if metric.alert}
                  <a class="hover:underline" href={url("failed")}>{metric.value}</a>
                {:else}
                  {metric.value}
                {/if}
              </dd>
            </div>
          {/each}
        </dl>
        <div>
          <div class="flex justify-between gap-2 text-xs text-muted-foreground">
            <span>{c.trend}</span><span class="inline-flex items-center gap-1.5"><span class="size-2 rounded-sm bg-destructive"></span>{c.statuses.failed}</span>
          </div>
          <div class="mt-2 flex h-20 items-end gap-1 border-b">
            {#each data.trend as bucket (+bucket.at)}
              {@const tooltip = `${stamp(bucket.at)} · ${c.calls} ${bucket.calls} · ${c.statuses.failed} ${bucket.failed}`}
              <div class="flex h-full flex-1 flex-col justify-end rounded-t-sm bg-muted/30" role="img" aria-label={tooltip} title={tooltip}>
                <span class="rounded-t-sm bg-primary/75" style:height={`${100*(bucket.calls-bucket.failed)/maximum}%`}></span>
                <span class="bg-destructive" style:height={`${100*bucket.failed/maximum}%`}></span>
              </div>
            {/each}
          </div>
          <div class="mt-1.5 flex justify-between text-xs tabular-nums text-muted-foreground">
            {#each [0,0.25,0.5,0.75,1] as tick (tick)}
              {@const t = data.trend[Math.round((data.trend.length-1)*tick)].at}
              <span>{data.range==="24h"?stamp(t).slice(-5):stamp(t).slice(0,5)}</span>
            {/each}
          </div>
        </div>
        <div class="flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted-foreground tabular-nums">
          {@render usage(stats.input,stats.cached,stats.output)}
        </div>
      </section>
    {:else}
      <div class="flex min-w-0 flex-wrap items-center gap-x-6 gap-y-3 text-sm">
        <span>{c.today} <strong class="tabular-nums">{data.usedToday} / {daily}</strong></span>
        <span>{c.queue} <strong>{data.queue.queued}</strong></span>
        <span>{c.statuses.running} <strong>{data.queue.running}</strong></span>
        {#if data.control?.scanFinished}<span class="text-muted-foreground">{c.backfill}</span>{/if}
      </div>
    {/if}
    <section class="min-w-0">
      <div class="flex flex-wrap items-center justify-between gap-2">
        <h2 class="font-semibold">{jobs?c.jobDetails:c.runDetails} <span class="text-sm font-normal tabular-nums text-muted-foreground">{number(data.total)}</span></h2>
        <div class="flex flex-wrap gap-1 text-sm">
          {#each statuses as state (state)}
            <a class="rounded-lg px-2.5 py-1.5 text-muted-foreground hover:bg-muted aria-[current=page]:bg-muted aria-[current=page]:font-medium aria-[current=page]:text-foreground"
              href={url(state)} aria-current={state===data.state?"page":undefined}>
              {label(c.statuses,state)}
              {#if jobs && state!=="all"}{data.queue[state as keyof typeof data.queue]}{/if}
            </a>
          {/each}
        </div>
      </div>
      <p class="mt-2 text-xs leading-relaxed text-muted-foreground">{jobs?c.jobHint:c.runHint}</p>
      <div class="mt-3 divide-y border-y text-sm">
        {#each data.runs as run (run.id)}
          <details class="group min-w-0">
            <summary class="flex cursor-pointer list-none items-center gap-3 py-3.5 hover:bg-muted/40 [&::-webkit-details-marker]:hidden">
              <span class="grid min-w-0 flex-1 items-center gap-1 md:grid-cols-[9rem_minmax(0,1fr)_7rem_6rem] md:gap-4">
                <span class="text-xs text-muted-foreground tabular-nums">{stamp(run.startedAt)}</span>
                <span class="grid min-w-0 gap-1">
                  {#if run.publicationId && run.title}
                    <a class="truncate font-medium hover:text-primary-text hover:underline" href={`/news/${run.publicationId}`}>{run.title}</a>
                  {:else}
                    <span class="font-medium">{purpose(run.purpose)}</span>
                  {/if}
                  <span class="flex flex-wrap gap-x-2 text-xs text-muted-foreground">
                    {#if run.title}<span>{purpose(run.purpose)}</span>{/if}
                    <span>{run.model}</span>
                    {#if run.problem}<span class="text-destructive-text">{label(c.reasons,run.problem)}</span>{/if}
                  </span>
                </span>
                <span class="hidden text-right tabular-nums md:block">{number(run.inputTokens+run.outputTokens)} <span class="text-xs text-muted-foreground">Token</span></span>
                <span class="text-xs tabular-nums text-muted-foreground md:text-right md:text-sm">{duration(run.elapsedMs)}</span>
              </span>
              <span class="w-16 text-right">{@render status(run.status)}</span>
              <ChevronDown class="size-4 text-muted-foreground group-open:rotate-180" aria-hidden="true"/>
            </summary>
            <div class="grid min-w-0 gap-2 rounded-lg bg-muted/50 p-3 mb-3 text-xs leading-relaxed">
              {#if run.status==="failed"||run.status==="abandoned"}
                <div>{c.error} · {run.problem?label(c.reasons,run.problem):c.unrecorded}</div>
              {/if}
              <div class="flex flex-wrap gap-x-4 gap-y-1 tabular-nums">{@render usage(run.inputTokens,run.cachedTokens,run.outputTokens)}</div>
              <div class="flex flex-wrap items-center gap-2">
                <span>{c.tools}</span>
                {#each run.tools as tool, i (i)}<code>{tool}</code>{:else}<span>{c.noTools}</span>{/each}
              </div>
              <div class="flex flex-wrap gap-x-4 text-muted-foreground">
                <span>{c.runId} · {run.id}</span>
                <span>{c.version} · {run.version}</span>
                {#if run.purpose.startsWith("qq_")}<span>{run.purpose}</span>{/if}
              </div>
            </div>
          </details>
        {/each}
        {#each data.jobs as job (job.publicationId)}
          <details class="group min-w-0">
            <summary class="flex cursor-pointer list-none items-center gap-3 py-3.5 hover:bg-muted/40 [&::-webkit-details-marker]:hidden">
              <span class="grid min-w-0 flex-1 gap-1">
                <a class="truncate font-medium hover:text-primary-text hover:underline" href={`/news/${job.publicationId}`}>{job.title}</a>
                <span class="flex flex-wrap gap-x-2 text-xs text-muted-foreground">
                  <span>{job.source}</span>
                  <span>{stamp(job.updatedAt)}</span>
                  {#if job.linkCount}<span>{c.links} {job.linkCount}</span>{/if}
                  {#if job.problem && job.status==="failed"}<span class="text-destructive-text">{label(c.reasons,job.problem)}</span>{/if}
                </span>
              </span>
              {@render status(job.status)}
              <ChevronDown class="size-4 text-muted-foreground group-open:rotate-180" aria-hidden="true"/>
            </summary>
            <div class="mb-3 grid min-w-0 gap-2 rounded-lg bg-muted/50 p-3 text-xs leading-relaxed">
              <div class="flex flex-wrap gap-x-4 gap-y-1">
                {#if job.summary}<span>{c.summary}</span>{/if}
                {#if job.tagCount}<span>{c.tags} {job.tagCount}</span>{/if}
                {#if job.highlightCount}<span>{c.highlights} {job.highlightCount}</span>{/if}
                {#if job.itemCount}<span>{c.items} {job.itemCount}</span>{/if}
                {#if job.linkCount}<span>{c.links} {job.linkCount}</span>{/if}
                {#if !job.itemCount&&!job.tagCount&&!job.summary&&!job.highlightCount}<span>{c.noOutput}</span>{/if}
              </div>
              {#each job.skipped as entry (entry.position)}
                <div>{c.items} {entry.position+1} · {c.skipped} <span>{label(c.reasons,entry.reason)}</span></div>
              {:else}
                {#if job.problem}
                <div>{job.status==="skipped"?c.skipped:c.error} · {label(c.reasons,job.problem)}</div>{/if}
              {/each}
              <div class="flex flex-wrap gap-x-4 gap-y-1 text-muted-foreground">
                <span>{job.live?c.live:c.archive}</span><span>{c.attempts} {job.attempts}</span>
                {#if job.status==="queued" && job.problem}<span>{c.retry} {stamp(job.nextAt)}</span>{/if}
                {#if job.runId}<span>{c.runId} · {job.runId}</span>{/if}
              </div>
            </div>
          </details>
        {/each}
        {#if !data.total}<p class="py-12 text-center text-muted-foreground">{c.empty}</p>{/if}
      </div>
      {#if pages>1}
        <div class="mt-4 flex items-center justify-center gap-3 text-sm">
          {#if data.page>1}<Button size="sm" variant="outline" href={url(data.state,data.page-1)}>{c.previous}</Button>{/if}
          <span class="tabular-nums">{data.page} / {pages}</span>
          {#if data.page<pages}<Button size="sm" variant="outline" href={url(data.state,data.page+1)}>{c.next}</Button>{/if}
        </div>
      {/if}
    </section>
  </div>
</AdminWorkspace>
