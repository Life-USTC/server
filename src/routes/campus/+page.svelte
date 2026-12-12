<script lang="ts">
import CollectionPage from "#lib/components/CollectionPage.svelte";
import FeatureDirectory from "#lib/components/shell/FeatureDirectory.svelte";
import type { PageData } from "./$types";

let { data }: { data: PageData } = $props();
</script>
<svelte:head><title>{data.copy.shell.primaryDestinations.campus} · Life@USTC</title></svelte:head>
<CollectionPage title={data.copy.shell.primaryDestinations.campus} panel={false}>
  <FeatureDirectory copy={data.copy} publicOnly groupFilter={["courses", "campus"]}
    searchId="campus-feature-search" signInCallbackUrl="/campus" />
</CollectionPage>
