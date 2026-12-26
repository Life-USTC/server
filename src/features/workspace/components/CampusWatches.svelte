<script lang="ts">
import { Badge } from "#lib/components/ui/badge/index.js";
import { Button } from "#lib/components/ui/button/index.js";
import { periodText } from "@/features/agent/lib/timeline";
import { calendarPeriod } from "@/features/workspace/lib/campus-calendar";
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

<section class="grid min-w-0 gap-3" aria-labelledby="campus-watches">
  <div class="flex flex-wrap items-center justify-between gap-2">
    <h2 class="section-heading" id="campus-watches">{copy.heading}</h2>
    <Button variant="outline" href="/news/campus">{copy.browse}</Button>
  </div>
  <div class="grid gap-1 text-sm leading-relaxed text-muted-foreground">
    <p>{copy.intro} {copy.limit.replace("{limit}", String(watches.limit))}</p>
    <p>{copy.schedule}</p>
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
          <div class="record-meta flex flex-wrap items-center gap-2">
            <Badge variant="secondary">{copy.kind[item.kind as keyof typeof copy.kind]}</Badge>
            {#if row.following}<span>{copy.active}</span>{/if}
            {#if item.change !== "announcement"}<span class="font-medium text-foreground">
                {item.change === "update"
                  ? copy.updated
                  : item.change === "cancelled"
                    ? copy.closed
                    : copy.restored}
              </span>{/if}
            <span>{item.source}</span>
          </div>
          <h3 class="record-title">
            <a class="hover:underline" href={`/news/${encodeURIComponent(item.publicationId)}`}>
              {item.title}
            </a>
          </h3>
          <p class="text-sm leading-relaxed tabular-nums">
            {[periodText(item, copy), ...item.locations].join(" · ")}
          </p>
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
                href={`/workspace/calendar?calendarView=day&calendarDay=${formatShanghaiDate(period.start)}`}
              >
                {copy.calendar}
              </Button>
            {/if}
            <Button variant="ghost" type="submit" name="action" value="unfollow">
              {copy.unfollow}
            </Button>
          {:else if item && !item.closed}
            <Button type="submit" name="action" value="follow">{copy.follow}</Button>
          {/if}
        </form>
      </li>
    {/each}
  </ul>
</section>
