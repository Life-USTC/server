<script lang="ts">
import { Button } from "#lib/components/ui/button/index.js";
import { Skeleton } from "#lib/components/ui/skeleton/index.js";

let {
  src,
  name,
  label,
  failedLabel,
  retryLabel,
  testId,
}: {
  src: string;
  name: string;
  label: string;
  failedLabel: string;
  retryLabel: string;
  testId?: string;
} = $props();
let loaded = $state(false);
let failed = $state(false);
let attempt = $state(0);
function checkCachedImage(image: HTMLImageElement) {
  if (!image.complete) return;
  loaded = image.naturalWidth > 0;
  failed = !loaded;
}
function retry() {
  loaded = false;
  failed = false;
  attempt += 1;
}
</script>

<div class="relative h-[clamp(11rem,31vw,21rem)] w-full overflow-hidden bg-muted" data-testid={testId}>
  {#if failed}
    <div class="absolute inset-x-0 top-0 bottom-10 flex flex-col items-center justify-center gap-3 p-4 text-center text-sm" role="alert">
      <p>{failedLabel}</p>
      <div class="flex flex-wrap justify-center gap-2">
        <Button size="sm" variant="outline" onclick={retry}>{retryLabel}</Button>
        <Button size="sm" variant="ghost" href={src} target="_blank" rel="noreferrer noopener">{label}</Button>
      </div>
    </div>
  {:else}
    {#key `${src}:${attempt}`}
      <a class="absolute inset-0 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ring" href={src} rel="noreferrer noopener" target="_blank" aria-label={label}>
        <span aria-hidden="true" class="absolute inset-0 scale-110 bg-cover bg-center opacity-35 blur-2xl" style:background-image={'url("' + encodeURI(src) + '")'}></span>
        <img use:checkCachedImage alt={name} class="relative size-full object-contain" src={src} onload={(event) => checkCachedImage(event.currentTarget as HTMLImageElement)} onerror={() => failed = true} />
      </a>
    {/key}
    {#if !loaded}
      <div class="pointer-events-none absolute inset-0" aria-busy="true" aria-label={label}><Skeleton class="size-full rounded-none" /></div>
    {/if}
  {/if}
  <div aria-hidden="true" class="pointer-events-none absolute inset-x-0 bottom-0 h-1/3 bg-linear-to-b from-transparent to-background"></div>
</div>
