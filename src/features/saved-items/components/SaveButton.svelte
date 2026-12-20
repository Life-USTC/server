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
import { invalidateAll } from "$app/navigation";
import { page } from "$app/state";
import { getSavedControls } from "../lib/saved-controls";
import type { SavedItemType } from "../lib/saved-target";

let {
  type,
  id,
  name,
  compact = false,
  showJoined = false,
}: {
  type: SavedItemType;
  id: number | string;
  name: string;
  compact?: boolean;
  showJoined?: boolean;
} = $props();
const getCopy = getShellCopy();
const copy = $derived(getCopy().shell.directory);
const viewer = getShellViewer();
const owner = $derived(
  $viewer.status === "ready" ? $viewer.viewer?.id : undefined,
);
const control = getSavedControls();
const bookmark = $derived(control(owner, { type, id: String(id) }));
const state = $derived(fromStore(bookmark));
const failed = $derived(
  $viewer.status === "error" || state.current.status === "error",
);
const busy = $derived(
  $viewer.status === "loading" ||
    state.current.status === "loading" ||
    state.current.status === "pending",
);
const action = $derived(
  failed ? copy.retry : state.current.saved ? copy.remove : copy.save,
);
const style = $derived(
  cn(
    "min-h-11 shrink-0 md:min-h-9",
    compact ? "text-muted-foreground size-11 md:size-9" : "gap-2",
    state.current.saved && "text-amber-800! dark:text-amber-300!",
    state.current.saved && !compact && "border-amber-400/60 bg-amber-500/10!",
  ),
);
async function toggle() {
  const identity = owner;
  if ($viewer.status === "error") return viewer.retry();
  if (failed) return bookmark.retry();
  const saved = state.current.saved;
  const ok = await bookmark.toggle();
  if (identity !== owner) return;
  if (!ok) {
    toast.error(copy.failed);
    return;
  }
  if (saved && page.url.searchParams.get("list") === "saved")
    await invalidateAll();
  toast.success(saved ? copy.removed : copy.added);
}
</script>

{#if showJoined && state.current.joined}
  <span class="text-xs text-primary-text" data-joined>{copy.joined}</span>
{/if}
{#if $viewer.status === "ready" && !owner}
  <SignInButton variant={compact ? "ghost" : "outline"} class={style} size={compact ? "icon" : "sm"} aria-label={copy.signIn + " " + name} title={copy.signIn}>
    <StarIcon class="size-4" aria-hidden="true" />
    {#if !compact}{copy.save}{/if}
  </SignInButton>
{:else}
  <Button type="button" variant={compact ? "ghost" : "outline"} size={compact ? "icon" : "sm"} class={style}
    disabled={busy && !failed} aria-busy={busy && !failed} data-save-target={type + "/" + id}
    aria-pressed={failed ? undefined : state.current.saved} aria-label={action + " " + name}
    title={action} onclick={toggle}>
    {#if failed}<RefreshCwIcon class="size-4" aria-hidden="true" />
    {:else}<StarIcon class="size-4 {state.current.saved ? 'fill-amber-300 dark:fill-amber-500' : ''}" aria-hidden="true" />{/if}
    {#if !compact}{failed ? copy.retry : state.current.saved ? copy.saved : copy.save}{/if}
  </Button>
{/if}
