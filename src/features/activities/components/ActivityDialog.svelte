<script lang="ts">
import ArrowUpRight from "@lucide/svelte/icons/arrow-up-right";
import { Button } from "#lib/components/ui/button/index.js";
import * as Dialog from "#lib/components/ui/dialog/index.js";
import type { ActivityDetailData } from "../lib/activity";
import { activityHref } from "../lib/activity";
import ActivityFacts from "./ActivityFacts.svelte";
import ActivityFollow from "./ActivityFollow.svelte";

interface Props {
  data: ActivityDetailData;
  onClose: () => void;
}
let { data, onClose }: Props = $props();
const activity = $derived(data.activity);
const zh = $derived(data.locale === "zh-cn");
</script>

<Dialog.Root open onOpenChange={(open)=>{ if (!open) onClose(); }}>
  <Dialog.Content class="dialog-reflow grid-cols-[minmax(0,1fr)] gap-5 p-5 sm:max-w-lg sm:p-6" closeLabel={zh?"关闭":"Close"}>
    <Dialog.Header class="pr-0!">
      <Dialog.Description class="pr-10 text-xs font-medium text-muted-foreground">
        {#if activity.source==="young"}{zh?"第二课堂":"Second Classroom"} · {/if}{data.campusUpdates.state[activity.state]}
      </Dialog.Description>
      <Dialog.Title class="text-balance text-lg sm:text-xl leading-snug font-semibold tracking-tight [overflow-wrap:anywhere]">{activity.title}</Dialog.Title>
    </Dialog.Header>
    <ActivityFacts {activity} labels={data.campusUpdates} locale={data.locale} />
    <div class="flex min-w-0 flex-wrap items-center gap-2 border-t pt-4">
      <ActivityFollow activityId={activity.activityId} title={activity.title} locale={data.locale} youngCopy={data.copy?.youngEvents.workspace} reminders />
      <Button class="ml-auto" data-activity-page="" href={activityHref(activity.activityId)} size="sm">
        {zh?"查看详情":"Full details"}<ArrowUpRight class="size-4" aria-hidden="true"/>
      </Button>
    </div>
  </Dialog.Content>
</Dialog.Root>
