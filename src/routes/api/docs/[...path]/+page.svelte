<script lang="ts">
import CloudAlertIcon from "@lucide/svelte/icons/cloud-alert";
import MenuIcon from "@lucide/svelte/icons/menu";
import { onMount } from "svelte";
import CollectionPage from "#lib/components/CollectionPage.svelte";
import { Button } from "#lib/components/ui/button/index.js";
import * as Empty from "#lib/components/ui/empty/index.js";
import * as Sheet from "#lib/components/ui/sheet/index.js";
import { helpHref } from "#lib/openapi/help-link.js";
import { OPENAPI_SPEC_API_PATH } from "#lib/openapi/spec.js";
import ApiDocsNavigation from "@/features/api-docs/components/ApiDocsNavigation.svelte";
import {
  type ApiDocsIndex,
  getApiDocsSelection,
  indexApiDocs,
  type OpenApiDocument,
} from "@/features/api-docs/lib/docs-navigation";
import { page } from "$app/state";
import "@scalar/api-reference/style.css";
import "@/features/api-docs/components/api-docs-scalar.css";
import type { PageData } from "./$types";

let { data }: { data: PageData } = $props();
const copy = $derived(data.copy.apiDocs);

let index = $state.raw<ApiDocsIndex>();
let createReference =
  $state.raw<
    typeof import("@/features/api-docs/lib/api-reference-client").mountApiReference
  >();
let loadError = $state(false);
let mobileNavigationOpen = $state(false);
let request: AbortController | undefined;

const selection = $derived(index && getApiDocsSelection(index, page.url));
const helpPath = $derived(selection?.operation?.path);
const showHelp = $derived(helpPath === "/api" || helpPath?.startsWith("/api/"));
const title = $derived(selection?.document.info.title);

onMount(() => {
  void loadSpec();
  return () => request?.abort();
});

function showLoadError(error: unknown) {
  console.error("Failed to load API documentation", error);
  index = undefined;
  createReference = undefined;
  mobileNavigationOpen = false;
  loadError = true;
}

async function loadSpec() {
  // The retry button also references this function in SSR. Keep Scalar out of the Worker bundle.
  if (import.meta.env.SSR) return;
  request?.abort();
  const current = new AbortController();
  request = current;
  loadError = false;
  try {
    const response = await fetch(OPENAPI_SPEC_API_PATH, {
      signal: current.signal,
    });
    if (!response.ok)
      throw new Error(`OpenAPI request failed: ${response.status}`);
    const document: OpenApiDocument = await response.json();
    if (current.signal.aborted) return;
    index = indexApiDocs(document);
    const { mountApiReference } = await import(
      "@/features/api-docs/lib/api-reference-client"
    );
    if (!current.signal.aborted) createReference = mountApiReference;
  } catch (error) {
    if (!current.signal.aborted) showLoadError(error);
  }
}

function mountReference(node: HTMLDivElement) {
  if (!createReference || !selection) return;
  try {
    return createReference(
      node,
      {
        content: selection.document,
        // SvelteKit owns all route and history entries, including Back and Forward.
        urlRouting: false,
        localization: { locale: data.locale === "zh-cn" ? "zh-CN" : "en" },
        layout: "modern",
        theme: "none",
        showSidebar: false,
        showDeveloperTools: "never",
        hideClientButton: true,
        hideTestRequestButton: selection.operation?.retired ?? false,
        hideDarkModeToggle: true,
        hiddenClients: true,
        hideModels: true,
        hideSearch: true,
        documentDownloadType: "none",
        withDefaultFonts: false,
        persistAuth: false,
        agent: { disabled: true },
        mcp: { disabled: true },
      },
      copy,
    );
  } catch (error) {
    showLoadError(error);
  }
}
</script>

<svelte:head>
  <title>{title ? `${title} · ` : ""}{data.copy.metadata.apiDocs} - Life@USTC</title>
</svelte:head>

{#snippet navigation(mobile = false)}
  {#if index && selection}
    <ApiDocsNavigation
      groups={index.groups}
      activeHref={selection.activeHref}
      labels={copy}
      clear={data.copy.common.clear}
      onSelect={mobile ? () => { mobileNavigationOpen = false; } : undefined}
    />
  {:else}
    <p>{data.copy.common.loading}</p>
  {/if}
{/snippet}

<CollectionPage panel={false} title={copy.title} width="full">
  {#snippet actions()}
    {#if !loadError}
      <div class={["api-docs-mobile-navigation min-w-0 flex-auto sm:flex-initial", showHelp && "max-sm:basis-full"]}>
        <Sheet.Root bind:open={mobileNavigationOpen}>
          <Sheet.Trigger>
            {#snippet render({ props })}
              <Button class="w-full min-w-0 px-3" type="button" {...props}>
                <span class="min-w-0 whitespace-normal [overflow-wrap:anywhere]">{copy.browseNavigation}</span>
                <MenuIcon data-icon="inline-end" aria-hidden="true" />
              </Button>
            {/snippet}
          </Sheet.Trigger>
          <Sheet.Content
            class="data-[side=left]:w-[min(24rem,calc(100%-1rem))] overflow-hidden p-0"
            side="left"
            initialFocus="content"
            closeLabel={data.copy.common.close}
          >
            <div data-slot="sheet-header" class="border-b pr-12">
              <Sheet.Title>{copy.navigationLabel}</Sheet.Title>
              <Sheet.Description class="sr-only">{copy.browseNavigation}</Sheet.Description>
            </div>
            <div class="flex min-h-0 flex-1 px-4 pb-4">
              {@render navigation(true)}
            </div>
          </Sheet.Content>
        </Sheet.Root>
      </div>
    {/if}
    {#if showHelp && helpPath}
      <Button class="min-w-0 flex-auto whitespace-normal px-3 sm:flex-initial" href={helpHref(helpPath)} variant="outline">{copy.endpointJson}</Button>
    {/if}
    <Button class="min-w-0 flex-auto whitespace-normal px-3 sm:flex-initial" aria-label={copy.rawSpecLink} href={OPENAPI_SPEC_API_PATH} variant="outline">OpenAPI JSON</Button>
  {/snippet}

  {#if loadError}
    <Empty.Root role="main" aria-label={copy.title} class="border border-border border-solid bg-card">
      <Empty.Header>
        <Empty.Media class="bg-destructive/10 text-destructive" variant="icon">
          <CloudAlertIcon aria-hidden="true" />
        </Empty.Media>
        <Empty.Title>{copy.loadErrorTitle}</Empty.Title>
        <Empty.Description>{copy.loadErrorDescription}</Empty.Description>
      </Empty.Header>
      <Empty.Content>
        <Button class="w-full sm:w-auto" onclick={loadSpec}>{data.copy.common.tryAgain}</Button>
      </Empty.Content>
    </Empty.Root>
  {:else}
    <div class="api-docs-shell">
      <aside class="api-docs-sidebar" aria-label={copy.navigationLabel}>
        {@render navigation()}
      </aside>

      <div
        id="api-reference"
        data-operation={selection?.operation?.method}
        class="api-reference min-w-0 min-h-[42rem] overflow-hidden rounded-xl border border-border bg-background"
        {@attach mountReference}
      >
        {#if !createReference}
          <div class="p-6" role="main" aria-label={copy.title}>
            <p class="text-muted-foreground text-sm">{data.copy.common.loading}</p>
          </div>
        {/if}
      </div>
    </div>
  {/if}
</CollectionPage>
