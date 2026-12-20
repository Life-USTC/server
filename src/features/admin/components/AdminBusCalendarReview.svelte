<script lang="ts">
import { Button } from "#lib/components/ui/button/index.js";
import type { reviewBusCalendar } from "@/features/bus/server/bus-release-review";
import type messages from "../../../../messages/zh-cn.json";

let {
  copy,
  preview,
  disabled,
  onConfirm,
}: {
  copy: typeof messages.adminBus;
  preview: Awaited<ReturnType<typeof reviewBusCalendar>>;
  disabled: boolean;
  onConfirm: () => void;
} = $props();
</script>

<section aria-labelledby="bus-review-title" class="grid min-w-0 gap-2 text-sm">
  <div class="flex flex-wrap items-baseline justify-between gap-2">
    <h2 id="bus-review-title" class="font-semibold">{copy.reviewTitle}</h2>
    <span class="tabular-nums text-muted-foreground">{preview.from} – {preview.until}</span>
  </div>
  <p class="wrap-anywhere">{preview.key} · {copy.previewStatus[preview.state]}</p>
  {#if preview.removed.length}
    <p class="text-destructive-text">{copy.removed} · {preview.removed.join("、")}</p>
  {/if}
  <details class="border-b py-2">
    <summary class="cursor-pointer font-medium">{copy.periods} · {preview.windows.length}</summary>
    <ul class="mt-2 divide-y">
      {#each preview.windows as period (period.from)}
        <li class="grid gap-1 py-2 sm:grid-cols-[14rem_1fr]">
          <a class="tabular-nums underline underline-offset-2" href={period.sourceUrl} rel="noreferrer" target="_blank">{period.from} – {period.until}</a>
          <div>
            <p>{copy.season[period.season]} · {copy.kind[period.kind]}</p>
            <p class="text-muted-foreground">{period.lines.map(line => `${line.name} (${copy.day[line.pattern]})`).join(" · ")}</p>
          </div>
        </li>
      {/each}
    </ul>
  </details>
  <ul class="min-w-0 divide-y">
    {#each preview.tables as table (table.key)}
      <li class="flex min-w-0 items-baseline gap-3 py-2">
        <details class="min-w-0 grow">
          <summary class="cursor-pointer wrap-anywhere">
            <span class="font-medium">{table.title}</span>
            <span class="ml-1 inline-block text-xs tabular-nums text-muted-foreground">{table.from} – {table.until}</span>
            <span class="ml-1 inline-block text-xs">{copy.diff} {table.changes.length}</span>
          </summary>
          {#if table.boarding}<p class="mt-2">{table.boarding}</p>{/if}
          {#if table.changes.length}
            <ul class="mt-2 grid gap-1 text-xs tabular-nums">
              {#each table.changes as change (change)}
                <li class="flex flex-wrap items-baseline gap-x-3">
                  <span class="text-muted-foreground">{copy.day[change.pattern]} · {change.route}</span>
                  {#if change.before}<del class="text-destructive-text">{change.before}</del>{/if}
                  {#if change.after}<ins class="font-medium no-underline">{change.after}</ins>{/if}
                </li>
              {/each}
            </ul>
          {:else}
            <p class="pt-2 text-muted-foreground">{copy.noChange}</p>
          {/if}
        </details>
        <a class="shrink-0 underline underline-offset-2" href={table.url} rel="noreferrer" target="_blank">{copy.source}</a>
      </li>
    {/each}
  </ul>
  {#if preview.state === "new"}
    <Button class="justify-self-end" {disabled} onclick={onConfirm}>{copy.importAction}</Button>
  {/if}
</section>
