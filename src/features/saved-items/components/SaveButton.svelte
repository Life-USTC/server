<script lang="ts">
import RefreshCwIcon from "@lucide/svelte/icons/refresh-cw";
import StarIcon from "@lucide/svelte/icons/star";
import { toast } from "@ui-sdk/svelte/toast";
import { fromStore } from "svelte/store";
import SignInButton from "#lib/components/SignInButton.svelte";
import { getShellCopy } from "#lib/components/shell/app-shell-actions.js";
import { Button } from "#lib/components/ui/button/index.js";
import { getShellViewer } from "#lib/shell/shell-viewer.js";
import { cn } from "#lib/utils.js";
import SubscriptionCancelDialog from "@/features/subscriptions/components/SubscriptionCancelDialog.svelte";
import { invalidateAll } from "$app/navigation";
import { page } from "$app/state";
import { getSavedControls } from "../lib/saved-controls";
import type { SavedItemType } from "../lib/saved-target";

let {
  type,
  id,
  name,
  compact = false,
  onchange,
}: {
  type: SavedItemType;
  id: number | string;
  name: string;
  compact?: boolean;
  onchange?: (saved: boolean) => void;
} = $props();
const getCopy = getShellCopy();
const copy = $derived(getCopy().shell.directory);
const viewer = getShellViewer();
const owner = $derived(
  $viewer.status === "ready" ? $viewer.viewer?.id : undefined,
);
const control = getSavedControls();
const bookmark = $derived(control(owner, { type, id: String(id) }));
const favorite = $derived(fromStore(bookmark));
const failed = $derived(
  $viewer.status === "error" || favorite.current.status === "error",
);
const busy = $derived(
  $viewer.status === "loading" ||
    favorite.current.status === "loading" ||
    favorite.current.status === "pending",
);
const action = $derived(
  failed ? copy.retry : favorite.current.saved ? copy.remove : copy.save,
);
const style = $derived(
  cn(
    "min-h-11 shrink-0 md:min-h-9",
    compact ? "text-muted-foreground size-11 md:size-9" : "gap-2",
    favorite.current.saved && "text-amber-800! dark:text-amber-300!",
    favorite.current.saved &&
      !compact &&
      "border-amber-400/60 bg-amber-500/10!",
  ),
);
const effect = $derived(
  type === "section" || type === "event" || type === "organizer"
    ? copy.effects[type]
    : undefined,
);
let confirmation = $state.raw<typeof bookmark | null>(null);
function requestChange() {
  if (!failed && type === "section" && favorite.current.saved) {
    confirmation = bookmark;
    return;
  }
  void toggle();
}
async function toggle() {
  const identity = owner;
  if ($viewer.status === "error") {
    await viewer.retry();
    return false;
  }
  if (failed) {
    bookmark.retry();
    return false;
  }
  const saved = favorite.current.saved;
  const before = bookmark;
  const ok = await before.toggle();
  if (identity !== owner || before !== bookmark) return false;
  if (!ok) {
    if (!confirmation) toast.error(copy.failed);
    return false;
  }
  if (onchange) onchange(!saved);
  else
    toast.success(saved ? copy.removed : copy.added, {
      description: saved ? undefined : effect,
    });
  if (
    page.url.searchParams.get("list") === "saved" ||
    page.url.searchParams.get("sections.list") === "saved"
  ) {
    await invalidateAll();
  }
  return true;
}
</script>

{#if confirmation === bookmark && owner}
  <SubscriptionCancelDialog open {name} copy={getCopy().shell.sectionRemoval}
    onconfirm={() => confirmation === bookmark && favorite.current.saved && toggle()}
    onOpenChange={(open) => { if (!open) confirmation = null; }} />
{/if}
{#if $viewer.status === "ready" && !owner}
  <SignInButton variant={compact ? "ghost" : "outline"} class={style} size={compact ? "icon" : "sm"} aria-label={copy.signIn + " " + name} title={copy.signIn}>
    <StarIcon class="size-4" aria-hidden="true" />
    {#if !compact}{copy.save}{/if}
  </SignInButton>
{:else}
  <Button type="button" variant={compact ? "ghost" : "outline"} size={compact ? "icon" : "sm"} class={style}
    disabled={busy && !failed} aria-busy={busy && !failed} data-save-target={type + "/" + id}
    aria-pressed={failed ? undefined : favorite.current.saved} aria-label={action + " " + name}
    title={!failed && !favorite.current.saved && effect ? effect : action} onclick={requestChange}>
    {#if failed}<RefreshCwIcon class="size-4" aria-hidden="true" />
    {:else}<StarIcon class="size-4 {favorite.current.saved ? 'fill-amber-300 dark:fill-amber-500' : ''}" aria-hidden="true" />{/if}
    {#if !compact}{failed ? copy.retry : favorite.current.saved ? copy.saved : copy.save}{/if}
  </Button>
{/if}
