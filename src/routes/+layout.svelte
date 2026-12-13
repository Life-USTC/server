<script lang="ts">
import { untrack } from "svelte";
import { online } from "svelte/reactivity/window";
import appIconUrl from "#lib/assets/life-ustc-icon-192.png";
import AppShell from "#lib/components/shell/AppShell.svelte";
import Toaster from "#lib/components/ui/toast/Toaster.svelte";
import { trackGoogleAnalyticsNavigation } from "@/lib/metrics/google-analytics";
import { page as routePage } from "$app/state";
import "./svelte.css";
import type { LayoutProps } from "./$types";

let { data, children }: LayoutProps = $props();

let socialMetadata = $derived(routePage.data.socialMetadata);
let documentTitle = $derived(socialMetadata?.title ?? "Life@USTC");

// SvelteKit reads these attributes at pointer time. Cover portalled links
// too, and restore the app template's policy when connectivity returns.
$effect(() => {
  if (online.current !== false) return;
  const { dataset } = document.body;
  const code = dataset.sveltekitPreloadCode;
  const data = dataset.sveltekitPreloadData;
  dataset.sveltekitPreloadCode = "false";
  dataset.sveltekitPreloadData = "false";
  return () => {
    if (code === undefined) delete dataset.sveltekitPreloadCode;
    else dataset.sveltekitPreloadCode = code;
    if (data === undefined) delete dataset.sveltekitPreloadData;
    else dataset.sveltekitPreloadData = data;
  };
});

trackGoogleAnalyticsNavigation(
  untrack(() => data.googleAnalyticsMeasurementId),
);
</script>


<svelte:head>
  <title>{documentTitle}</title>
  <link
    rel="icon"
    type="image/png"
    sizes="192x192"
    href={appIconUrl}
  />
  <link rel="canonical" href={socialMetadata.canonicalUrl} />
  <meta name="description" content={socialMetadata.description} />
  <meta property="og:title" content={socialMetadata.title} />
  <meta property="og:description" content={socialMetadata.description} />
  <meta property="og:type" content={socialMetadata.type} />

  <meta
    property="og:url"
    content={socialMetadata.canonicalUrl}
  />

  <meta
    property="og:site_name"
    content={socialMetadata.siteName}
  />

  <meta
    property="og:locale"
    content={socialMetadata.locale}
  />

  <meta
    property="og:locale:alternate"
    content={socialMetadata.alternateLocale}
  />
  <meta property="og:image" content={socialMetadata.image.url} />
  <meta property="og:image:type" content={socialMetadata.image.type} />
  <meta property="og:image:width" content={socialMetadata.image.width} />
  <meta property="og:image:height" content={socialMetadata.image.height} />
  <meta property="og:image:alt" content={socialMetadata.image.alt} />
  <meta name="twitter:card" content={socialMetadata.twitterCard} />
  <meta name="twitter:title" content={socialMetadata.title} />
  <meta name="twitter:description" content={socialMetadata.description} />
  <meta name="twitter:image" content={socialMetadata.image.url} />
  <meta name="twitter:image:alt" content={socialMetadata.image.alt} />
</svelte:head>

<AppShell data={data}>{@render children()}</AppShell>

<Toaster />
