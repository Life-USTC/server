<script lang="ts">
import ErrorRecoveryCard from "#lib/components/ErrorRecoveryCard.svelte";
import { Button } from "#lib/components/ui/button/index.js";
import type { DeviceCopy } from "./device-component-types";

let {
  copy,
  reason,
  title,
}: { copy: DeviceCopy; reason?: string; title: string } = $props();

let description = $derived.by(() => {
  if (reason === "missing_code") return copy.deviceMissingCode;
  if (reason === "invalid_or_expired") return copy.deviceInvalidOrExpired;
  if (reason === "not_found") return copy.deviceCodeNotFound;
  if (reason === "expired") return copy.deviceCodeExpired;
  if (reason === "used") return copy.deviceCodeUsed;
  return copy.deviceUnknownError;
});
</script>

<ErrorRecoveryCard {title} {description}>
  <Button href="/oauth/device">{copy.deviceTryAgain}</Button>
</ErrorRecoveryCard>
