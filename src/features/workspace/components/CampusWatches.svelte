<script lang="ts">
import { Button } from "#lib/components/ui/button/index.js";
import { periodText } from "@/features/agent/lib/timeline";
import {
  calendarPeriod,
  watchedItemHref,
} from "@/features/workspace/lib/campus-calendar";
import type { watchList } from "@/features/workspace/server/campus-watches";
import type { AppPageCopy } from "@/lib/shell/page-copy";
import {
  formatShanghaiDate,
  formatShanghaiTime,
} from "@/lib/time/shanghai-format";

let {
  userId,
  copy,
  watches,
}: {
  userId: string;
  copy: AppPageCopy["inbox"]["watches"];
  watches: Awaited<ReturnType<typeof watchList>>;
} = $props();
</script>

<section class="grid min-w-0 grid-cols-1 gap-3 wrap-anywhere [&_button]:max-w-full [&_button]:whitespace-normal" aria-labelledby="campus-watches">
  <div class="flex flex-wrap items-center justify-between gap-2">
    <h2 class="section-heading" id="campus-watches">{copy.heading}</h2>
    <div class="flex flex-wrap gap-2">
      <Button class="max-w-full whitespace-normal" variant="outline" href="/activities?list=saved">{copy.kind.activity}</Button>
      <Button class="max-w-full whitespace-normal" variant="outline" href="/notices/updates">{copy.browse}</Button>
    </div>
  </div>
  {#if watches.missing}<p role="status">{copy.unavailable}</p>{:else if !watches.rows.length}<p
      class="py-6 text-center text-muted-foreground"
    >
      {copy.empty}
    </p>{/if}
  <ul class="record-list">
    {#each watches.rows as row (row.occurrence)}
      {@const item = row.entry}
      {@const period = item && !item.closed ? calendarPeriod(item) : null}
      <li class="record-row grid min-w-0 gap-2">
        {#if item}
          <h3 class="record-title text-base leading-6 text-pretty">
            <a class="hover:underline" href={watchedItemHref({ ...item, occurrence: row.occurrence })}>
              {item.title}
            </a>
          </h3>
          <div class="record-meta flex flex-wrap items-center gap-x-3 gap-y-1">
            {#if item.change !== "announcement"}
              <span class={["font-medium", item.change === "cancelled" ? "text-destructive-text" : "text-primary-text"]}>
                {item.change === "update" ? copy.updated : item.change === "cancelled" ? copy.closed : copy.restored}
              </span>
            {:else if row.following}<span>{copy.active}</span>{/if}
            <span>{item.source}</span>
          </div>
          {#if !item.closed}
            <p class="text-sm leading-relaxed tabular-nums">
              {[periodText(item, copy), ...item.locations].join(" · ")}
            </p>
          {/if}
          {#if item.reminderAt}
            <p class="text-sm text-muted-foreground tabular-nums">
              {row.reminder ? copy.reminderAt : copy.optional} · {formatShanghaiDate(item.reminderAt)}
              {formatShanghaiTime(item.reminderAt)}
            </p>
          {/if}
        {:else}
          <p>{copy.unavailable}</p>
        {/if}
        <form method="POST" class="flex flex-wrap items-center gap-2">
          <input type="hidden" name="expectedUserId" value={userId} />
          <input type="hidden" name="occurrence" value={row.occurrence} />
          {#if item}<input type="hidden" name="version" value={item.version} />{/if}
          {#if row.following}
            {#if row.reminder}<Button variant="outline" type="submit" name="action" value="mute">
                {copy.mute}
              </Button>
            {:else if item?.reminderAt}<Button type="submit" name="action" value="remind">
                {copy.remind}
              </Button>{/if}
            {#if period}
              <Button
                variant="outline"
                class="max-w-full whitespace-normal"
                href={`/workspace/calendar?calendarView=day&calendarDay=${formatShanghaiDate(period.start)}`}
              >
                {copy.calendar}
              </Button>
            {/if}
            <Button variant="ghost" type="submit" name="action" value="unfollow">
              {copy.unfollow}
            </Button>
          {:else if item && !item.closed && !(item.kind === "activity" && item.youngId)}
            <Button type="submit" name="action" value="follow">{copy.follow}</Button>
          {/if}
        </form>
      </li>
    {/each}
  </ul>
  <details class="border-t pt-3 text-sm leading-relaxed text-muted-foreground">
    <summary class="cursor-pointer hover:text-foreground">{copy.rules}</summary>
    <p class="mt-2">{copy.intro} {copy.limit.replace("{limit}", String(watches.limit))}</p>
    <p class="mt-1">{copy.schedule}</p>
  </details>
</section>
