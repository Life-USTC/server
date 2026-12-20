<script lang="ts">
import Plus from "@lucide/svelte/icons/plus";
import { toast } from "@ui-sdk/svelte/toast";
import { onDestroy, tick, untrack } from "svelte";
import { Button } from "#lib/components/ui/button/index.js";
import { Input } from "#lib/components/ui/input/index.js";
import { noticeTopics } from "@/features/publications/lib/notice-topics";
import { publicationListHref } from "@/features/publications/lib/publication-page-navigation";
import { viewerHeaders } from "@/lib/api/expected-viewer";
import {
  NOTICE_KEYWORD_LIMIT,
  noticeKeyword,
  noticeKeywordState,
} from "@/lib/api/schemas/notice-keywords";
import type { AppPageCopy } from "@/lib/shell/page-copy";
import { invalidateAll } from "$app/navigation";

let {
  userId,
  copy,
  items,
  suggested,
}: {
  userId: string;
  copy: AppPageCopy["inbox"]["keywords"];
  items: string[];
  suggested: string;
} = $props();

let draft = $state(untrack(() => suggested));
let saving = $state(false);
let error = $state("");
let field = $state<HTMLInputElement | null>(null);
const full = $derived(items.length >= NOTICE_KEYWORD_LIMIT);
const requested = $derived(noticeKeyword.safeParse(draft).data);
let destroyed = false;
onDestroy(() => {
  destroyed = true;
});

function history(keyword: string) {
  return publicationListHref({ type: "notice", keyword, fold: true });
}

async function change(value: string, subscribed: boolean) {
  if (saving) return;
  const keyword = noticeKeyword.safeParse(value).data;
  if (!keyword) {
    error = copy.invalid;
    field?.focus();
    return;
  }
  if (subscribed && items.includes(keyword)) {
    error = copy.duplicate;
    field?.focus();
    return;
  }
  saving = true;
  error = "";
  const target = document.activeElement;
  try {
    const response = await fetch("/api/workspace/notice-keywords", {
      method: "PUT",
      headers: { ...viewerHeaders(userId), "Content-Type": "application/json" },
      body: JSON.stringify({ keyword, subscribed }),
    });
    if (destroyed) return;
    if (!response.ok) throw new Error("Could not update keywords");
    const result = noticeKeywordState.parse(await response.json());
    if (result.keyword !== keyword || result.subscribed !== subscribed)
      throw new Error("Unexpected keyword state");
    if (destroyed) return;
    if (requested === keyword) draft = "";
    await invalidateAll();
    if (!destroyed) toast.success(subscribed ? copy.added : copy.removed);
  } catch {
    if (!destroyed) error = copy.failed;
  } finally {
    saving = false;
    await tick();
    if (!destroyed && document.activeElement === document.body) {
      if (target instanceof HTMLElement && target.isConnected) target.focus();
      else field?.focus();
    }
  }
}
</script>

{#snippet suggestions(words:readonly string[])}
  <div class="flex flex-wrap gap-2">
    {#each words as word (word)}
      {#if !items.includes(word)}
        <Button type="button" variant="outline" disabled={saving || full}
          aria-label={copy.addKeyword.replace("{keyword}",word)}
          onclick={() => change(word,true)}>
          <Plus aria-hidden="true" />{word}
        </Button>
      {/if}
    {/each}
  </div>
{/snippet}

<div class="grid min-w-0 gap-6" data-sveltekit-preload-data={false}>
  <section class="grid min-w-0 gap-3" aria-labelledby="follow-notices">
    <h2 class="section-heading" id="follow-notices">{copy.heading}</h2>
    <p class="text-sm leading-relaxed text-muted-foreground">{copy.description}</p>
    <form class="flex min-w-0 flex-wrap items-center gap-2" onsubmit={(event) => {
      event.preventDefault();
      void change(draft,true);
    }}>
      <div class="min-w-0 flex-1 basis-36">
        <Input bind:ref={field} bind:value={draft} aria-label={copy.label} placeholder={copy.placeholder}
          autocomplete="off" maxlength={40} required aria-describedby="keyword-help"
          oninput={() => { error=""; }} />
      </div>
      <Button type="submit" variant="primary" disabled={saving || full || !draft.trim()}>{copy.add}</Button>
    </form>
    <div id="keyword-help" class="flex flex-wrap items-center justify-between gap-1 text-sm text-muted-foreground">
      <span>{full ? copy.full : copy.help}</span>
      {#if requested}<a class="text-primary-text hover:underline" href={history(requested)}>{copy.preview}</a>{/if}
    </div>
    {#if error}<p role="alert" class="text-sm text-destructive-text">{error}</p>{/if}
    {@render suggestions(noticeTopics.slice(0,5))}
    <details>
      <summary class="mb-2 w-fit cursor-pointer py-1 text-sm font-medium text-primary-text">{copy.more}</summary>
      {@render suggestions(noticeTopics.slice(5))}
    </details>
  </section>
  <section class="grid min-w-0 gap-2 border-t pt-5" aria-labelledby="followed-notices">
    <h2 class="section-heading" id="followed-notices">{copy.saved} · {items.length}/{NOTICE_KEYWORD_LIMIT}</h2>
    {#if items.length}
      <ul class="divide-y">
        {#each items as keyword (keyword)}
          <li class="flex min-w-0 flex-wrap items-center gap-x-4 gap-y-1 py-2">
            <a class="min-w-0 flex-1 basis-28 py-2 text-sm font-medium text-primary-text [overflow-wrap:anywhere] hover:underline"
              href={history(keyword)}>{keyword}<span class="ml-2 text-xs text-muted-foreground">{copy.preview}</span></a>
            <Button variant="ghost" disabled={saving} aria-label={copy.removeKeyword.replace("{keyword}",() => keyword)}
              onclick={() => change(keyword,false)}>{copy.remove}</Button>
          </li>
        {/each}
      </ul>
    {:else}
      <p class="text-sm text-muted-foreground">{copy.empty}</p>
    {/if}
  </section>
</div>
