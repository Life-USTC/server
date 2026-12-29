<script lang="ts">
import { Badge } from "#lib/components/ui/badge/index.js";
import YoungEventStatus from "@/features/young/components/YoungEventStatus.svelte";
import type { youngEventStatus } from "@/features/young/lib/young-event-status";
import type { ActivityDetailData } from "../lib/activity";
import { activityDirectoryCopy } from "../lib/directory-copy";

let {
  data,
  status,
}: {
  data: ActivityDetailData;
  status?: ReturnType<typeof youngEventStatus>;
} = $props();

const activity = $derived(data.activity);
const directory = $derived(activityDirectoryCopy(data.locale));
const variant = $derived(
  activity.state === "cancelled"
    ? "destructive"
    : activity.state === "ended" || activity.state === "past"
      ? "status-ended"
      : activity.state === "active"
        ? "status-active"
        : "outline",
);
</script>

<span data-activity-identity class="inline-flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1.5 text-sm">
  {#if status}
    <YoungEventStatus {status} />
  {:else}
    <Badge {variant}>{directory.state[activity.state]}</Badge>
  {/if}
</span>
