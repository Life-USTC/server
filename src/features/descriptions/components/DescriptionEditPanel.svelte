<script lang="ts">
import { onDestroy, tick, untrack } from "svelte";
import MarkdownEditor from "#lib/components/MarkdownEditor.svelte";
import * as Alert from "#lib/components/ui/alert/index.js";
import { Button } from "#lib/components/ui/button/index.js";
import { campusReferenceMarkdownPlugins } from "@/features/markdown/lib/campus-reference-markdown";
import { saveDescriptionPayload } from "../lib/description-card-client";
import { DESCRIPTION_CONTENT_MAX_LENGTH } from "../lib/description-limits";
import type { DescriptionCardProps } from "./description-component-types";

let {
  copy,
  targetType,
  targetId,
  viewerId,
  content,
  onCancel,
  onSaved,
}: Pick<DescriptionCardProps, "copy" | "targetType" | "targetId"> & {
  viewerId: string;
  content: string;
  onCancel: () => void;
  onSaved: () => void;
} = $props();

const lifetime = new AbortController();
onDestroy(() => lifetime.abort());
let draft = $state(untrack(() => content));
const length = $derived(draft.trim().length);
let saving = $state(false);
let error = $state("");

function revealActions(element: HTMLElement) {
  element.scrollIntoView({ block: "center" });
}

async function save(event: MouseEvent & { currentTarget: HTMLElement }) {
  const button = event.currentTarget;
  if (saving || length > DESCRIPTION_CONTENT_MAX_LENGTH) return;
  saving = true;
  error = "";
  const result = await saveDescriptionPayload(
    { targetId, targetType, content: draft.trim() },
    viewerId,
    lifetime.signal,
    copy,
  );
  if (lifetime.signal.aborted) return;
  if (result === "confirmed") {
    onSaved();
    return;
  }
  saving = false;
  error = result === "unconfirmed" ? copy.saveUnconfirmed : result.error;
  await tick();
  if (document.activeElement === document.body)
    button.focus({ preventScroll: true });
}
</script>

<MarkdownEditor
  bind:value={draft}
  {@attach (field: HTMLTextAreaElement) => field.focus()}
  aria-label={copy.title}
  disabled={saving}
  {copy}
  modeLabel={copy.title}
  placeholder={copy.editorPlaceholder}
  remarkPlugins={campusReferenceMarkdownPlugins}
/>
<div
  class={["grid min-w-0 grid-cols-1 gap-2", targetType === "section" && "max-md:scroll-mb-20"]}
  {@attach error ? revealActions : undefined}
>
  {#if error}
    <Alert.Message variant="destructive" class="wrap-anywhere">{error}</Alert.Message>
  {/if}
  <div class="flex flex-wrap items-center justify-end gap-2">
    {#if length > DESCRIPTION_CONTENT_MAX_LENGTH * 0.8}
      <span
        class="mr-auto text-sm tabular-nums text-muted-foreground"
        class:text-destructive={length > DESCRIPTION_CONTENT_MAX_LENGTH}
      >{length} / {DESCRIPTION_CONTENT_MAX_LENGTH}</span>
    {/if}
    <Button class="max-md:grow max-md:px-2" variant="outline" disabled={saving} onclick={onCancel}>{copy.cancel}</Button>
    <Button class="max-md:grow max-md:px-2" disabled={saving || length > DESCRIPTION_CONTENT_MAX_LENGTH} onclick={save}>
      {saving ? copy.saving : copy.save}
    </Button>
  </div>
</div>
