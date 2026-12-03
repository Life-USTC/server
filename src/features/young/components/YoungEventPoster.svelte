<script lang="ts">
import { Button } from "#lib/components/ui/button/index.js";
import { Skeleton } from "#lib/components/ui/skeleton/index.js";

let {
  src,
  name,
  label,
  failedLabel,
  retryLabel,
}: {
  src: string;
  name: string;
  label: string;
  failedLabel: string;
  retryLabel: string;
} = $props();
let loaded = $state(false);
let failed = $state(false);
let portrait = $state(true);
let attempt = $state(0);
function checkCachedImage(image: HTMLImageElement) {
  if (!image.complete) return;
  portrait = image.naturalWidth <= image.naturalHeight * 1.2;
  loaded = image.naturalWidth > 0;
  failed = !loaded;
}
function retry() {
  loaded = false;
  failed = false;
  attempt += 1;
}
</script>

<div class="relative h-44 w-full overflow-hidden rounded-t-xl bg-muted sm:h-56 lg:h-64" data-testid="young-event-poster">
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
        {#if portrait}
          <img aria-hidden="true" alt="" class="absolute inset-0 size-full scale-110 object-cover opacity-35 blur-2xl" src={src} />
        {/if}
        <img use:checkCachedImage alt={name} class={portrait ? "absolute inset-y-0 right-0 h-full w-auto max-w-full object-contain mask-l-from-60% sm:right-[6%] sm:mask-x-from-65%" : "size-full object-cover object-[center_35%]"} src={src} onload={(event) => checkCachedImage(event.currentTarget as HTMLImageElement)} onerror={() => failed = true} />
      </a>
    {/key}
    {#if !loaded}
      <div class="pointer-events-none absolute inset-0" aria-busy="true" aria-label={label}><Skeleton class="size-full rounded-none" /></div>
    {/if}
  {/if}
  <div aria-hidden="true" class="pointer-events-none absolute inset-x-0 bottom-0 h-1/2 bg-linear-to-b from-transparent via-background/85 to-background to-85%"></div>
</div>
