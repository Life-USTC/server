<script lang="ts">
import ErrorRecoveryCard from "#lib/components/ErrorRecoveryCard.svelte";
import { Button } from "#lib/components/ui/button/index.js";
import { getOAuthErrorDetails } from "@/features/oauth/lib/oauth-errors";
import type { AppLocale } from "@/i18n/config";
import { buildReauthenticationPageUrl } from "@/lib/auth/auth-routing";

let { locale, code }: { locale: AppLocale; code: string | null } = $props();
let details = $derived(getOAuthErrorDetails(locale, code));
</script>

<ErrorRecoveryCard
  title={details.title}
  description={details.description}
  guidance={details.guidance}
>
  {#if details.signInAgain}
    <Button href={buildReauthenticationPageUrl("/")}>{details.signInAgain}</Button>
  {/if}
  <Button href="/" variant={details.signInAgain ? "outline" : "default"}>
    {details.returnHome}
  </Button>
</ErrorRecoveryCard>
