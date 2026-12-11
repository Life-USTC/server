<script lang="ts">
import OAuthErrorPage from "@/features/oauth/components/OAuthErrorPage.svelte";
import type { AppLocale } from "@/i18n/config";
import { page } from "$app/state";

let locale = $derived((page.data.locale ?? "zh-cn") as AppLocale);
</script>

<OAuthErrorPage {locale} code={page.url.searchParams.get("error")} />
