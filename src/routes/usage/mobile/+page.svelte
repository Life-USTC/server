<script lang="ts">
import type { PageData } from "./$types";
import MobileAppPage from "./MobileAppPage.svelte";
export let data: PageData;
</script>


  <MobileAppPage {data} />
