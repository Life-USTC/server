<script lang="ts">
import ArrowUp from "@lucide/svelte/icons/arrow-up";
import BookOpen from "@lucide/svelte/icons/book-open";
import { onDestroy, onMount, tick } from "svelte";
import CollectionPage from "#lib/components/CollectionPage.svelte";
import { Button } from "#lib/components/ui/button/index.js";
import { Checkbox } from "#lib/components/ui/checkbox/index.js";
import { Textarea } from "#lib/components/ui/textarea/index.js";
import { getShellViewer } from "@/lib/shell/shell-viewer";
import { browser } from "$app/env";
import { enhance, type SubmitFunction } from "$app/forms";
import { invalidateAll, replaceState } from "$app/navigation";
import { page } from "$app/state";
import type { PageProps } from "./$types";

let { data, form }: PageProps = $props();
const c = $derived(data.copy);
const thread = $derived(data.thread);
const viewer = getShellViewer();
const current = $derived(
  !browser ||
    ($viewer?.viewer?.id === data.userId && $viewer.status === "ready"),
);
let editor = $state<HTMLTextAreaElement | null>(null);
let processing = $state(false);
let personal = $state(false);
let agree = $state(false);
let removing = $state(false);
let abort: AbortController | undefined;
onDestroy(() => abort?.abort());
let draft: App.PageState["assistantDraft"];
onMount(() => {
  const { assistantDraft, ...rest } = page.state;
  if (!assistantDraft) return;
  replaceState("", rest);
  if (assistantDraft.owner !== data.userId) return;
  draft = assistantDraft;
  if (thread && !thread.question) void useExample(assistantDraft.query);
});
const submit: SubmitFunction = ({ cancel, controller, formData }) => {
  if (processing || !current) return cancel();
  processing = true;
  const owner = data.userId;
  abort = controller;
  return async ({ result, update }) => {
    try {
      if (!current || data.userId !== owner) return;
      await update({ reset: false });
      if (result.type === "failure") await invalidateAll();
      if (result.type === "redirect") {
        agree = false;
        personal = false;
        removing = false;
        if (
          formData.get("action") === "start" &&
          draft?.owner === data.userId
        ) {
          await tick();
          await useExample(draft.query);
        }
        draft = undefined;
      }
    } finally {
      processing = false;
      abort = undefined;
    }
  };
};
async function useExample(value: string) {
  if (!editor) return;
  editor.value = value;
  editor.dispatchEvent(new Event("input", { bubbles: true }));
  await tick();
  editor?.focus();
}
</script>

<svelte:head><title>{c.title} · Life@USTC</title></svelte:head>

{#snippet actor()}
  <input type="hidden" name="expectedUserId" value={data.userId} />
{/snippet}
{#snippet state()}
  {@render actor()}
  <input type="hidden" name="threadId" value={thread?.threadId} />
  <input type="hidden" name="stateId" value={thread?.stateId} />
{/snippet}

{#if current}
  <CollectionPage
    title={c.title}
    inlineActions
    width="reading"
    panel={false}
  >
    {#snippet actions()}<Button href="/search" variant="link" class="px-0">{c.toSearch}</Button>{/snippet}
    {#if !thread}<p class="text-muted-foreground">{c.intro}</p>{/if}
    {#if form?.error}<p role="alert" class="text-destructive-text">{form.error}</p>{/if}
    {#if !data.available}<p role="status" class="text-muted-foreground">{c.off}</p>{/if}
    {#if !thread && data.available}
      <form method="POST" use:enhance={submit} class="grid min-w-0 grid-cols-1 gap-5 text-sm leading-relaxed wrap-anywhere">
        {@render actor()}
        <input type="hidden" name="action" value="start" />
        <div class="grid gap-1 border-t pt-5">
          <label class="flex items-start gap-3 font-medium">
            <Checkbox class="mt-1" name="consent" value="yes" aria-describedby="assistant-privacy" bind:checked={agree} required />
            {c.consent}
          </label>
          <div id="assistant-privacy" class="grid gap-1 ps-7 text-muted-foreground">
            <p>{c.privacy}</p>
            <p>{c.storage}</p>
          </div>
        </div>
        <div class="grid gap-1">
          <label class="flex items-start gap-3 font-medium">
            <Checkbox class="mt-1" name="personal" value="yes" aria-describedby="assistant-personal" bind:checked={personal} />
            {c.personal}
          </label>
          <p id="assistant-personal" class="ps-7 text-muted-foreground">{c.details}</p>
        </div>
        <Button class="max-w-full justify-self-start whitespace-normal" type="submit" disabled={!agree || processing}>{c.open}</Button>
      </form>
    {:else if thread}
      <div class="flex flex-wrap items-center justify-between gap-2 text-sm">
        <span class="text-muted-foreground">
          {thread.personal ? c.private : c.public} · DeepSeek Flash
        </span>
        <Button
          variant="ghost"
          disabled={processing}
          onclick={() => (removing = !removing)}
          aria-expanded={removing}
        >
          {c.erase}
        </Button>
      </div>
      {#if removing}
        <form method="POST" use:enhance={submit} class="grid gap-3 rounded-lg border p-4 text-sm">
          {@render actor()}<input type="hidden" name="threadId" value={thread.threadId} />
          <p>{c.removeHint}</p>
          <div class="flex flex-wrap gap-2">
            <Button type="button" variant="outline" onclick={() => (removing = false)}>
              {c.cancel}
            </Button>
            <Button
              type="submit"
              variant="destructive"
              name="action"
              value="erase"
              disabled={processing}
            >
              {c.remove}
            </Button>
          </div>
        </form>
      {/if}
      {#if !thread.turns.length && !thread.question}
        <section class="grid gap-3">
          <h2 class="section-heading">{c.examples}</h2>
          <div class="flex flex-wrap gap-2">
            {#each [c.example1, c.example2, ...(thread.personal ? [c.example3] : [])] as example (example)}
              <Button
                class="h-auto max-w-full whitespace-normal text-start"
                variant="outline"
                onclick={() => useExample(example)}
                disabled={processing}
              >
                {example}
              </Button>
            {/each}
          </div>
        </section>
      {/if}
      <ol class="grid min-w-0 gap-6 leading-relaxed [overflow-wrap:anywhere]">
        {#each thread.turns as turn, i (turn.at)}
          <li class="grid min-w-0 gap-3">
            <div
              class="ms-auto max-w-[92%] rounded-2xl rounded-br-sm bg-muted px-4 py-2 whitespace-pre-wrap"
            >
              <span class="sr-only">{c.me} </span>{turn.question}
            </div>
            <p class="whitespace-pre-wrap">{turn.answer}</p>
            {#if turn.sources.length}
              <ul class="grid gap-1 text-sm" aria-label={c.references}>
                {#each turn.sources as link (link)}
                  <li>
                    <a
                      class="inline-flex items-start gap-2 py-1 text-primary-text hover:underline"
                      href={link.href}
                    >
                      <BookOpen class="mt-1 size-4 shrink-0" aria-hidden="true" />{link.label}
                    </a>
                    {#if link.occurrence}
                      <div class="ms-6">
                        <Button
                          size="sm"
                          class="px-0"
                          variant="link"
                          href={`/workspace/campus?occurrence=${encodeURIComponent(link.occurrence)}`}
                        >
                          {c.follow}
                        </Button>
                      </div>
                    {/if}
                  </li>
                {/each}
              </ul>
            {/if}
            {#if turn.proposal}
              {@const action = turn.proposal}
              {#if turn.outcome === "pending" && i === thread.turns.length - 1 && thread.pending}
                <form
                  method="POST"
                  use:enhance={submit}
                  class="grid gap-2 rounded-xl border p-4 text-sm"
                >
                  {@render state()}
                  <p class="font-medium">
                    {c.proposed} · {action.type === "todo" ? c.todo : c.keyword}
                  </p>
                  {#if action.type === "todo"}
                    <p>{action.title}</p>
                    <p class="tabular-nums">{action.due?.replace("T", " ") ?? c.noDue}</p>
                  {:else}<p>{action.keyword}</p>{/if}
                  <p class="text-muted-foreground">{c.hint}</p>
                  <div class="flex flex-wrap gap-2">
                    <Button type="submit" name="action" value="save" disabled={processing}>
                      {c.save}
                    </Button>
                    <Button
                      type="submit"
                      name="action"
                      value="dismiss"
                      variant="outline"
                      disabled={processing}
                    >
                      {c.dismiss}
                    </Button>
                  </div>
                </form>
              {:else if turn.outcome === "saved" && turn.target}
                <a
                  class="text-sm font-medium text-primary-text hover:underline"
                  href={turn.target.href}
                >
                  {c.saved} · {turn.target.label}
                </a>
              {:else}<span class="text-sm text-muted-foreground">{c.expired}</span>{/if}
            {/if}
          </li>
        {/each}
      </ol>
      <div id="latest" class="grid scroll-mt-16 gap-3">
        {#if thread.busy}
          <p role="status">{c.busy}</p>
          <div>
            <Button href="/assistant" data-sveltekit-reload variant="outline">{c.reload}</Button>
          </div>
        {:else if !thread.pending && data.available}
          {#if thread.question}<p class="text-sm text-muted-foreground" role="status">
              {c.failed}
            </p>{/if}
          {#key thread.stateId}
            <form method="POST" use:enhance={submit} class="grid gap-2">
              {@render state()}
              <input type="hidden" name="action" value="ask" />
              <Textarea
                name="question"
                maxlength={1200}
                required
                bind:ref={editor}
                aria-label={c.question}
                placeholder={c.placeholder}
                defaultValue={thread.question ?? ""}
                class="min-h-24 px-3 py-3"
                readonly={processing}
              />
              <div class="flex items-center justify-between gap-3">
                <span role="status" class="text-sm text-muted-foreground">
                  {processing ? c.thinking : c.warning}
                </span>
                <Button type="submit" disabled={processing}>
                  <ArrowUp aria-hidden="true" />{c.send}
                </Button>
              </div>
            </form>
          {/key}
        {/if}
      </div>
    {/if}
  </CollectionPage>
{/if}
