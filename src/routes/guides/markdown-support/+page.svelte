<script lang="ts">
import CollectionPage from "#lib/components/CollectionPage.svelte";
import RenderedMarkdown from "#lib/components/RenderedMarkdown.svelte";
import { Badge } from "#lib/components/ui/badge/index.js";
import type { PageProps } from "./$types";

let { data }: PageProps = $props();
</script>

<CollectionPage class="pb-12" description={data.subtitle} panel={false} title={data.title}>
  <div class="grid gap-6">
    {#each data.sections as section, index (section.title)}
      <section class="grid gap-6 lg:grid-cols-2">
        <div class="grid min-w-0 grid-cols-1 gap-3 wrap-anywhere">
          <div class="grid min-w-0 grid-cols-1 gap-1">
            <div class="flex items-center gap-2">
              <Badge variant="outline">{String(index + 1).padStart(2, "0")}</Badge>
              <h2 class="font-medium text-sm">{section.title}</h2>
            </div>
            <p class="text-muted-foreground text-sm">{section.description}</p>
          </div>
          <pre class="overflow-x-auto wrap-anywhere whitespace-pre-wrap rounded-md border border-border bg-muted p-4 font-mono text-sm"><code>{section.code}</code></pre>
        </div>

        <div class="grid min-w-0 grid-cols-1 gap-3 wrap-anywhere">
          <h2 class="font-medium text-sm">{data.previewTitle}</h2>
          <div class="min-w-0 overflow-x-auto rounded-md border border-border bg-background p-5">
            <RenderedMarkdown html={section.html} />
          </div>
        </div>
      </section>
    {/each}
  </div>
</CollectionPage>
