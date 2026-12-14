<script lang="ts">
import type { ComponentProps } from "svelte";
import { getShellViewer } from "@/lib/shell/shell-viewer";
import CommentDiscussion from "./CommentDiscussion.svelte";
import CommentsPanelLoadingComposer from "./CommentsPanelLoadingComposer.svelte";

let props: Omit<ComponentProps<typeof CommentDiscussion>, "owner"> = $props();
const shell = getShellViewer();
const owner = $derived(
  $shell.status === "ready" ? ($shell.viewer?.id ?? null) : undefined,
);
</script>

{#if $shell.status === "loading"}
  {#if props.heading}<h2 class="section-heading">{props.heading}</h2>{/if}
  <CommentsPanelLoadingComposer />
{:else}
  {#key owner}
    <CommentDiscussion {...props} {owner} />
  {/key}
{/if}
