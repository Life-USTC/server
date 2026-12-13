<script lang="ts">
import ArrowUpRightIcon from "@lucide/svelte/icons/arrow-up-right";
import TerminalIcon from "@lucide/svelte/icons/terminal";
import { Button } from "#lib/components/ui/button/index.js";
import { cn } from "#lib/utils.js";
import CopyFeedback from "@/features/usage/components/CopyFeedback.svelte";
import ManualCopy from "@/features/usage/components/ManualCopy.svelte";
import { createGuideClipboard } from "@/features/usage/lib/guide-clipboard.svelte.js";
import {
  usageMarketingBlurbClass,
  usageMarketingHeroShellClass,
  usageMarketingIconClass,
  usageMarketingIconGlyphClass,
  usageMarketingPrimaryCtaClass,
  usageMarketingSectionTitleClass,
  usageMarketingStepIndex,
  usageMarketingStepIndexClass,
  usageMarketingTitleClass,
} from "@/features/usage/lib/usage-marketing-layout.js";
import type { PageProps } from "./$types";

let { data }: PageProps = $props();
const clipboard = createGuideClipboard();
const install = "go install github.com/Life-USTC/CLI/cmd/life-ustc@latest";
</script>

<svelte:head><title>{data.metadataTitle} - Life@USTC</title></svelte:head>

{#snippet command(value: string, label: string)}
  <div class="grid min-w-0 gap-2">
    <Button
      size="block"
      variant="outline"
      class="gap-3 rounded-lg bg-background font-normal"
      onclick={() => clipboard.copy(value, value)}
    >
      <span aria-hidden="true" class="self-start font-mono text-primary-text">$</span>
      <!-- Keep each flag with its value when a command wraps. -->
      <code class="min-w-0 flex-1 text-balance font-mono text-sm leading-5 wrap-anywhere">
        {#each value.split(/ (?=-)/) as part, index (index)}
          {index ? " " : ""}<span class="inline-block max-w-full">{part}</span>
        {/each}
      </code>
      <CopyFeedback copied={clipboard.copiedKey === value} {label} copiedLabel={data.clipboard.copied} />
    </Button>
    {#if clipboard.manual?.key === value}
      <ManualCopy label={data.clipboard.manual} {value} />
    {/if}
  </div>
{/snippet}

<!-- The captured Han characters occupy the odd positions and use two terminal cells each. -->
{#snippet terminalOutput(text: string)}
  {#each text.split(/(\p{Script=Han})/u) as fragment, index (index)}
    {#if index % 2}
      <span class="inline-block w-[2ch]">{fragment}</span>
    {:else}
      {fragment}
    {/if}
  {/each}
{/snippet}

<span class="sr-only" role="status">{clipboard.copiedKey ? data.clipboard.copied : ""}</span>

<section class="@container grid min-w-0 gap-7 sm:gap-8" data-usage-marketing="page">
  <div
    class={cn(usageMarketingHeroShellClass, "grid gap-6 px-4 pt-6 sm:px-5 sm:pt-8 lg:px-6 @3xl:gap-8")}
    data-usage-marketing="hero"
  >
    <header class="flex flex-wrap items-center justify-between gap-5">
      <div class="flex min-w-0 items-start gap-4">
        <div class={cn(usageMarketingIconClass, "hidden shrink-0 @xl:flex")}>
          <TerminalIcon class={usageMarketingIconGlyphClass} strokeWidth={1.8} />
        </div>
        <div class="grid gap-2">
          <h1 class={cn(usageMarketingTitleClass, "text-3xl sm:text-4xl lg:text-4xl @5xl:text-5xl")}>{data.copy.title}</h1>
          <p class={cn(usageMarketingBlurbClass, "sm:text-base")}>{data.copy.subtitle}</p>
        </div>
      </div>
      <Button
        class={usageMarketingPrimaryCtaClass}
        href="https://github.com/Life-USTC/CLI"
        rel="noreferrer"
        target="_blank"
      >
        {data.copy.primaryAction}
        <ArrowUpRightIcon data-icon="inline-end" />
      </Button>
    </header>

    <div class="grid min-w-0 items-center gap-3 @3xl:grid-cols-[auto_minmax(0,1fr)] @3xl:gap-5" data-usage-marketing="install">
      <h2 class="section-heading">{data.copy.installTitle}</h2>
      {@render command(install, data.copy.copyInstallAction)}
    </div>
  </div>

  <section class="grid min-w-0 gap-4" data-usage-marketing="examples">
    <div class="grid gap-1.5">
      <h2 class={usageMarketingSectionTitleClass}>{data.copy.startTitle}</h2>
      <p class="text-muted-foreground text-sm">{data.copy.sampleNotice}</p>
    </div>
    <div class="min-w-0 divide-y divide-border border-t border-border">
      {#each data.examples as example, index (example.command)}
        <article
          class="grid min-w-0 items-center gap-3 py-4 @3xl:grid-cols-2 @3xl:gap-8 @3xl:py-4"
          data-usage-marketing="example-card"
        >
          <div class="grid min-w-0 gap-3">
            <h3 class="flex items-baseline gap-3 font-semibold text-base">
              <span class={cn(usageMarketingStepIndexClass, "font-normal")}>{usageMarketingStepIndex(index)}</span>
              {example.title}
            </h3>
            {@render command(example.command, data.copy.copyCommandAction)}
          </div>
          <pre class="min-w-0 overflow-x-auto whitespace-pre rounded-lg bg-muted/55 px-3 py-3 font-mono text-xs leading-5 tabular-nums max-[350px]:-mx-4 max-[350px]:rounded-none @xl:px-4 @4xl:text-sm @4xl:leading-5">{@render terminalOutput(example.output)}</pre>
        </article>
      {/each}
    </div>
  </section>
</section>
