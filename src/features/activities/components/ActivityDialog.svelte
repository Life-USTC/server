<script lang="ts">
import ArrowUpRight from "@lucide/svelte/icons/arrow-up-right";
import { Button } from "#lib/components/ui/button/index.js";
import * as Dialog from "#lib/components/ui/dialog/index.js";
import { createYoungEventClock } from "@/features/young/lib/young-event-clock.svelte";
import { youngEventStatus } from "@/features/young/lib/young-event-status";
import { type ActivityDetailData, activityHref } from "../lib/activity";
import ActivityFollow from "./ActivityFollow.svelte";
import ActivityIdentity from "./ActivityIdentity.svelte";
import ActivityOverview from "./ActivityOverview.svelte";

let {
  data,
  onClose,
}: {
  data: ActivityDetailData;
  onClose: () => void;
} = $props();

const activity = $derived(data.activity);
const zh = $derived(data.locale === "zh-cn");
const now = createYoungEventClock(() => (data.event ? [data.event] : []));
const status = $derived(
  data.event
    ? youngEventStatus(data.event, now(), data.copy.youngEvents)
    : undefined,
);
</script>

<Dialog.Root open onOpenChange={(open) => { if (!open) onClose(); }}>
  <Dialog.Content class="dialog-reflow grid-cols-[minmax(0,1fr)] gap-5 p-5 sm:max-w-lg sm:p-6" closeLabel={zh ? "关闭" : "Close"}>
    <Dialog.Header>
      <Dialog.Description>
        <ActivityIdentity {data} {status} />
      </Dialog.Description>
      <Dialog.Title class="text-balance text-lg leading-snug font-semibold tracking-tight wrap-anywhere sm:text-xl">{activity.title}</Dialog.Title>
    </Dialog.Header>
    <ActivityOverview {data} compact />
    <div class="flex min-w-0 flex-wrap items-start gap-2 border-t pt-4">
      <ActivityFollow activityId={activity.activityId} title={activity.title} locale={data.locale} youngCopy={data.copy.youngEvents.workspace} reminders />
      <Button class="ml-auto min-h-11 md:min-h-9" data-activity-page="" href={activityHref(activity.activityId)} size="sm">
        {zh ? "查看详情" : "Full details"}<ArrowUpRight class="size-4" aria-hidden="true" />
      </Button>
    </div>
  </Dialog.Content>
</Dialog.Root>
