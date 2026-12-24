<script lang="ts">
import { toast } from "@ui-sdk/svelte/toast";
import { onDestroy, onMount, tick, untrack } from "svelte";
import CollectionEmpty from "#lib/components/CollectionEmpty.svelte";
import SignInButton from "#lib/components/SignInButton.svelte";
import SuspensionAlert from "#lib/components/SuspensionAlert.svelte";
import * as Alert from "#lib/components/ui/alert/index.js";
import { Button } from "#lib/components/ui/button/index.js";
import { Skeleton } from "#lib/components/ui/skeleton/index.js";
import type { ShellViewerState } from "@/lib/shell/shell-viewer";
import { createCampusTimestampFormatter } from "@/lib/time/shanghai-format";
import { fetchDescriptionPayload } from "../lib/description-card-client";
import DescriptionEditPanel from "./DescriptionEditPanel.svelte";
import DescriptionReadPanel from "./DescriptionReadPanel.svelte";
import type { DescriptionCardProps } from "./description-component-types";

let {
  targetType,
  targetId,
  initialData,
  locale,
  copy,
  heading,
  session,
  retryViewer,
}: DescriptionCardProps & {
  session: ShellViewerState;
  retryViewer: () => Promise<void>;
} = $props();

// The parent keys this card by target and shell account. Leaving either
// behind also retires every request started by this instance.
const actionId = $props.id();
const lifetime = new AbortController();
onDestroy(() => lifetime.abort());

let payload = $state.raw(untrack(() => initialData));
let editing = $state(false);
let reading = $state(false);
let readFailure = $state<"load" | "saved" | null>(null);
const formatDate = $derived(createCampusTimestampFormatter(locale));
const account = $derived(session.viewer?.id);
const viewer = $derived(payload.viewer);
const loading = $derived(session.status === "loading" || reading);
const failed = $derived(session.status === "error" || readFailure !== null);
const canEdit = $derived(
  !loading &&
    !failed &&
    account &&
    viewer.userId === account &&
    viewer.isAuthenticated &&
    !viewer.isSuspended,
);

async function read(afterSave = false) {
  if (reading || !account) return;
  reading = true;
  readFailure = null;
  const data = await fetchDescriptionPayload(
    { targetType, targetId },
    lifetime.signal,
  ).catch(() => undefined);
  if (lifetime.signal.aborted) return;
  reading = false;
  if (!data?.description || data.viewer?.userId !== account) {
    readFailure = afterSave ? "saved" : "load";
    return;
  }
  payload = data;
  if (afterSave) toast.success(copy.updateSuccess);
}

async function finishEdit(saved: boolean) {
  editing = false;
  if (saved) await read(true);
  await tick();
  if (!lifetime.signal.aborted && document.activeElement === document.body) {
    document.getElementById(actionId)?.focus();
  }
}

function revealSavedMessage(element: HTMLElement) {
  element.scrollIntoView({ block: "center" });
}

onMount(() => {
  if (session.status === "ready") void read();
});

function retry() {
  if (session.status === "error") void retryViewer();
  else void read(readFailure === "saved");
}
</script>

<div class="grid min-w-0 grid-cols-1 gap-3">
  <div class={["flex flex-wrap items-center justify-between gap-3", targetType === "section" ? "min-h-11 md:min-h-8" : "order-last"]}>
    <h2 class={targetType === "section" ? "section-heading min-w-0 wrap-anywhere" : "sr-only"}>{heading}</h2>
    {#if targetType !== "section" && !editing && !failed && !payload.description.content && !payload.description.lastEditedAt}
      <span class="text-sm text-muted-foreground">{copy.emptyTitle}</span>
    {/if}
    {#if loading}
      <Skeleton class="h-11 w-24 md:h-8" />
    {:else if canEdit && !editing}
      <Button id={actionId} variant="outline" onclick={() => { editing = true; }}>{copy.edit}</Button>
    {:else if !failed && !account}
      <SignInButton variant="secondary" class="max-w-full text-center whitespace-normal wrap-anywhere">{copy.loginToEdit}</SignInButton>
    {/if}
  </div>

  {#if failed}
    <div
      class={targetType === "section" ? "max-md:scroll-mb-20" : undefined}
      {@attach readFailure === "saved" ? revealSavedMessage : undefined}
    >
      <Alert.Root variant={readFailure === "saved" ? "default" : "destructive"}>
        <Alert.Description class="flex flex-wrap items-center gap-2">
          <span class="min-w-0 grow basis-44 wrap-anywhere">{readFailure === "saved" ? copy.savedRefreshFailed : copy.loadFailed}</span>
          <Button id={actionId} size="sm" class="ml-auto" variant="outline" onclick={retry}>{copy.retry}</Button>
        </Alert.Description>
      </Alert.Root>
    </div>
  {/if}

  {#if viewer.isSuspended}
    <SuspensionAlert {copy} {formatDate} {viewer} />
  {/if}

  {#if editing && canEdit && account}
    <DescriptionEditPanel
      {copy}
      {targetType}
      {targetId}
      viewerId={account}
      content={payload.description.content}
      onCancel={() => void finishEdit(false)}
      onSaved={() => void finishEdit(true)}
    />
  {:else if payload.description.content || payload.description.lastEditedAt}
    <DescriptionReadPanel {copy} description={payload.description} {formatDate} />
  {:else if targetType === "section" && readFailure !== "saved"}
    <CollectionEmpty variant="quiet" description={`${copy.emptyTitle} · ${copy.empty}`} />
  {/if}
</div>
