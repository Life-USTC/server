<script lang="ts">
import BellIcon from "@lucide/svelte/icons/bell";
import RefreshCwIcon from "@lucide/svelte/icons/refresh-cw";
import StarIcon from "@lucide/svelte/icons/star";
import { toast } from "@ui-sdk/svelte/toast";
import { fromStore } from "svelte/store";
import SignInButton from "#lib/components/SignInButton.svelte";
import { getShellCopy } from "#lib/components/shell/app-shell-actions.js";
import { Button } from "#lib/components/ui/button/index.js";
import SaveButton from "@/features/saved-items/components/SaveButton.svelte";
import YoungReminderSettings from "@/features/young/components/YoungReminderSettings.svelte";
import { sessionChanged, viewerHeaders } from "@/lib/api/expected-viewer";
import type { AppPageCopy } from "@/lib/shell/page-copy";
import { getShellViewer } from "@/lib/shell/shell-viewer";
import { browser } from "$app/env";
import { invalidateAll } from "$app/navigation";
import { page } from "$app/state";
import { activityOccurrence } from "../lib/activity";
import { type FollowState, noticeFollowControls } from "../lib/follow-controls";

type FollowAction = "follow" | "unfollow" | "remind" | "mute";

let {
  activityId,
  locale,
  title = "",
  compact = false,
  reminders = false,
  youngCopy,
}: {
  activityId: string;
  locale: string;
  title?: string;
  compact?: boolean;
  reminders?: boolean;
  youngCopy?: AppPageCopy["youngEvents"]["workspace"];
} = $props();

const shell = getShellCopy();
const viewer = getShellViewer();
const controls = noticeFollowControls(viewer);
const owner = $derived(
  $viewer.status === "ready" ? $viewer.viewer?.id : undefined,
);
const copy = $derived(shell().shell.directory);
const occurrence = $derived(activityOccurrence(activityId));
const endpoint = $derived(
  `/_internal/activities/${encodeURIComponent(activityId)}/follow`,
);
const key = $derived(JSON.stringify([owner, activityId]));
const subscription = $derived(
  fromStore(
    controls.watch(browser && occurrence ? owner : undefined, activityId),
  ),
);
const watch = $derived(subscription.current);
let busyKey = $state<string | null>(null);
const busy = $derived(
  busyKey === key ||
    $viewer.status === "loading" ||
    (!!owner && watch === undefined),
);
const failed = $derived($viewer.status === "error" || watch === null);
const scope = $derived(
  compact ? "min-h-11 w-11 shrink-0 md:min-h-9 md:w-9" : "min-h-11 md:min-h-9",
);
const label = $derived(
  failed ? copy.retry : watch?.following ? copy.remove : copy.save,
);
const reminderLabel = $derived(
  locale.toLowerCase() === "zh-cn"
    ? watch?.reminder
      ? "关闭提醒"
      : "开启提醒"
    : watch?.reminder
      ? "Turn off reminder"
      : "Turn on reminder",
);

async function update(action?: FollowAction) {
  if ($viewer.status === "error") {
    await viewer.retry();
    return;
  }
  if (!owner || busy) return;
  const requested = key;
  const actor = owner;
  const id = activityId;
  busyKey = requested;
  try {
    if (!watch || !action) {
      controls.refresh(actor, id);
      return;
    }
    const response = await fetch(endpoint, {
      method: "PUT",
      cache: "no-store",
      headers: { ...viewerHeaders(owner), "Content-Type": "application/json" },
      body: JSON.stringify({ action, version: watch.version || undefined }),
    });
    if (!response.ok) {
      if (sessionChanged(response)) {
        await viewer.retry();
        if (requested === key) controls.refresh(actor, id);
      }
      throw new Error();
    }
    const data: FollowState = await response.json();
    controls.update(actor, id, data);
    if (requested !== key) return;
    if (action === "follow" || action === "unfollow") {
      toast.success(data.following ? copy.added : copy.removed);
      if (page.url.searchParams.get("list") === "saved") await invalidateAll();
    }
  } catch {
    if (requested === key) toast.error(copy.failed);
  } finally {
    if (busyKey === requested) busyKey = null;
  }
}
</script>

{#if !occurrence}
  <SaveButton type="event" id={activityId} name={title} {compact} />
  {#if reminders && youngCopy}<YoungReminderSettings id={activityId} copy={youngCopy} />{/if}
{:else}
  <div class="flex min-w-0 flex-wrap items-center gap-2">
    {#if $viewer.status === "ready" && !owner}
        <SignInButton variant={compact ? "ghost" : "outline"} size={compact ? "icon" : "sm"} class={scope}
          aria-label={`${copy.signIn} ${title}`.trim()} title={copy.signIn}>
          <StarIcon class="size-4" aria-hidden="true" />
          {#if !compact}{copy.save}{/if}
        </SignInButton>
    {:else}
        <Button type="button" variant={compact ? "ghost" : "outline"} size={compact ? "icon" : "sm"}
          class={scope} disabled={(busy && !failed) || (watch?.closed && !watch.following)}
          aria-busy={busy && !failed} aria-pressed={failed ? undefined : watch?.following ?? false}
          data-save-target={`activity/${activityId}`} aria-label={`${label} ${title}`.trim()} title={label}
          onclick={() => update(watch?.following ? "unfollow" : "follow")}>
          {#if failed}<RefreshCwIcon class="size-4" aria-hidden="true" />
          {:else}<StarIcon class={["size-4", watch?.following && "fill-amber-300 text-amber-800 dark:fill-amber-500 dark:text-amber-300"]} aria-hidden="true" />{/if}
          {#if !compact}{failed ? copy.retry : watch?.following ? copy.saved : copy.save}{/if}
        </Button>
    {/if}
    {#if reminders && watch?.following && !watch.closed && (watch.reminderAt || watch.reminder)}
      <Button type="button" variant="outline" size="sm" class="min-h-11 md:min-h-9"
        disabled={busy} aria-pressed={watch.reminder} onclick={() => update(watch?.reminder ? "mute" : "remind")}>
        <BellIcon class="size-4" aria-hidden="true" />{reminderLabel}
      </Button>
    {/if}
  </div>
{/if}
