<script lang="ts">
import type { ComponentProps } from "svelte";
import type { PluggableList } from "unified";
import { Button } from "#lib/components/ui/button/index.js";
import * as Field from "#lib/components/ui/field/index.js";
import * as InputGroup from "#lib/components/ui/input-group/index.js";
import * as Tabs from "#lib/components/ui/tabs/index.js";
import LazyMarkdownPreview from "./LazyMarkdownPreview.svelte";

type MarkdownEditorProps = Omit<
  ComponentProps<typeof InputGroup.Textarea>,
  "value"
> & {
  copy: {
    markdownGuide: string;
    previewEmpty: string;
    tabPreview: string;
    tabWrite: string;
  };
  guideHref?: string;
  isDragActive?: boolean;
  modeLabel?: string;
  name?: string;
  previewLayout?: "tabs" | "split";
  remarkPlugins?: PluggableList;
  value?: string;
};

let {
  copy,
  disabled = false,
  guideHref = "/guides/markdown-support",
  isDragActive = false,
  modeLabel = "",
  name = undefined,
  placeholder = "",
  previewLayout = "tabs",
  remarkPlugins = [],
  rows = 6,
  value = $bindable(""),
  class: className = "",
  ...restProps
}: MarkdownEditorProps = $props();

let activeTab = $state<"write" | "preview">("write");

function stringRestProp(name: string) {
  const propValue = (restProps as Record<string, unknown>)[name];
  return typeof propValue === "string" && propValue.length > 0
    ? propValue
    : undefined;
}

let labelledBy = $derived(stringRestProp("aria-labelledby"));
let label = $derived(stringRestProp("aria-label"));

function setActiveTab(value: string) {
  if (value === "write" || value === "preview") {
    activeTab = value;
  }
}
</script>

<div
  aria-label={labelledBy ? undefined : label}
  aria-labelledby={labelledBy}
  class={`grid grid-cols-1 gap-3 ${className}`}
  data-slot="markdown-editor"
  role={labelledBy || label ? "group" : undefined}
>
  {#if name}
    <input type="hidden" {name} {value} />
  {/if}

  {#snippet editorField()}
    <div
      class="rounded-md border border-transparent transition-colors data-[drag-active=true]:border-primary-text data-[drag-active=true]:bg-primary/5"
      data-drag-active={isDragActive}
    >
      <InputGroup.Root class="h-auto min-h-32">
        <InputGroup.Textarea
          aria-label={labelledBy ? undefined : label}
          aria-labelledby={labelledBy}
          class="min-h-32 resize-y [overflow-wrap:anywhere]"
          bind:value
          {disabled}
          {placeholder}
          {rows}
          {...restProps}
        ></InputGroup.Textarea>
      </InputGroup.Root>
    </div>
  {/snippet}

  {#snippet markdownPreview()}
    <LazyMarkdownPreview content={value} emptyLabel={copy.previewEmpty} {remarkPlugins} />
  {/snippet}

  {#if previewLayout === "split"}
    <div class="grid gap-3" data-preview-layout="split">
      <div
        aria-label={copy.tabWrite || undefined}
        class="grid gap-1"
        role={copy.tabWrite ? "region" : undefined}
      >
        {#if copy.tabWrite}<Field.Title>{copy.tabWrite}</Field.Title>{/if}
        {@render editorField()}
      </div>
      <div
        aria-label={copy.tabPreview || undefined}
        class="grid min-h-32 content-start gap-3 rounded-md border p-3"
        data-slot="markdown-editor-preview"
        role={copy.tabPreview ? "region" : undefined}
      >
        {#if copy.tabPreview}<Field.Title>{copy.tabPreview}</Field.Title>{/if}
        {@render markdownPreview()}
      </div>
    </div>
  {:else}
    <Tabs.Root
      value={activeTab}
      onValueChange={setActiveTab}
      class="gap-3"
    >
      <Tabs.List aria-label={modeLabel || undefined}>
        <Tabs.Trigger class="text-foreground/70" value="write">{copy.tabWrite}</Tabs.Trigger>
        <Tabs.Trigger class="text-foreground/70" value="preview">{copy.tabPreview}</Tabs.Trigger>
      </Tabs.List>

      <Tabs.Content value="write" class="m-0">
        {@render editorField()}
      </Tabs.Content>
      <Tabs.Content value="preview" class="m-0 min-h-32 p-3">
        {#if activeTab === "preview"}
          {@render markdownPreview()}
        {/if}
      </Tabs.Content>
    </Tabs.Root>
  {/if}

  {#if copy.markdownGuide}
    <div class="flex justify-end">
      <Button href={guideHref} variant="ghost" class="max-w-full whitespace-normal wrap-anywhere">{copy.markdownGuide}</Button>
    </div>
  {/if}
</div>
