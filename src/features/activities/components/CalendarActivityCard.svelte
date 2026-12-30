<script lang="ts">
import { Badge } from "#lib/components/ui/badge/index.js";
import { activityDirectoryCopy } from "../lib/directory-copy";
import type { ActivityCalendarEvent } from "../server/directory";
import ActivityCardContent from "./ActivityCardContent.svelte";

interface Props {
  event: ActivityCalendarEvent;
  href: string;
  locale: string;
  time: string | null;
  conflictLabel?: string;
  sourceMissingLabel: string;
}

let { event, href, locale, time, conflictLabel, sourceMissingLabel }: Props =
  $props();
const copy = $derived(activityDirectoryCopy(locale));
const source = $derived(copy["activityId" in event ? "notice" : "young"]);
const cancelled = $derived(
  "activityId" in event && event.change === "cancelled",
);
</script>

<a class="record-row group min-h-11" {href}>
  <ActivityCardContent
    title={event.name}
    {source}
    location={event.location}
    facts={event.module?.trim() ? [event.module] : []}
    {time}
  >
    {#snippet status()}
      {#if cancelled}
        <Badge variant="destructive" class="h-auto max-w-full whitespace-normal wrap-anywhere">
          {copy.state.cancelled}
        </Badge>
      {:else if event.sourceMissing || conflictLabel}
        <Badge variant="secondary" class="h-auto max-w-full whitespace-normal wrap-anywhere">
          {event.sourceMissing ? sourceMissingLabel : conflictLabel}
        </Badge>
      {/if}
    {/snippet}
  </ActivityCardContent>
</a>
