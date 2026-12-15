<script lang="ts">
import { onDestroy } from "svelte";
import * as Alert from "#lib/components/ui/alert/index.js";
import { Button } from "#lib/components/ui/button/index.js";
import * as Field from "#lib/components/ui/field/index.js";
import { Input } from "#lib/components/ui/input/index.js";
import ProfileAvatarPicker from "@/features/profile/components/ProfileAvatarPicker.svelte";
import ProfileIdentityFields from "@/features/profile/components/ProfileIdentityFields.svelte";
import type { SubmitFunction } from "$app/forms";
import { enhance } from "$app/forms";
import type { WelcomePageData } from "./welcome-component-types";

let {
  data,
  formMessage,
}: {
  data: Extract<WelcomePageData, { step: "profile" }>;
  formMessage?: string | null;
} = $props();

const { user, copy } = $derived(data);
const { profile: profileCopy, welcome: welcomeCopy } = $derived(copy);
const currentImage = $derived(user.image ?? "");
let selectedImage = $derived(user.image ?? undefined);
let uploadedAvatarPreview = $state("");
let isCompletingProfile = $state(false);

const completeProfileAction: SubmitFunction = () => {
  isCompletingProfile = true;
  return async ({ update }) => {
    try {
      await update({ navigate: false, reset: false });
    } finally {
      isCompletingProfile = false;
    }
  };
};

function handleAvatarUpload(event: Event) {
  if (uploadedAvatarPreview) URL.revokeObjectURL(uploadedAvatarPreview);
  const input = event.currentTarget as HTMLInputElement;
  const file = input.files?.[0];
  uploadedAvatarPreview = file ? URL.createObjectURL(file) : "";
  if (file) selectedImage = undefined;
}

onDestroy(() => {
  if (uploadedAvatarPreview) URL.revokeObjectURL(uploadedAvatarPreview);
});
</script>

<form
  method="POST"
  action="?/complete"
  enctype="multipart/form-data"
  class="grid min-w-0 gap-5"
  use:enhance={completeProfileAction}
>
  <input type="hidden" name="callbackUrl" value={data.callbackUrl} />
  {#if formMessage}
    <Alert.Message variant="destructive">{formMessage}</Alert.Message>
  {/if}

  <Field.Group class="grid gap-4 md:grid-cols-2">
    <ProfileIdentityFields copy={profileCopy} {user} />
  </Field.Group>

  <ProfileAvatarPicker
    avatarOptions={user.profilePictures}
    label={profileCopy.profilePicture}
    avatarOptionLabel={copy.accessibility.avatarOption}
    {currentImage}
    previewImage={uploadedAvatarPreview || selectedImage || currentImage || "/images/icon.png"}
    bind:selectedImage
    {user}
  >
    <Field.Field for="avatar" label={profileCopy.avatarUpload}>
      <Input
        id="avatar"
        name="avatar"
        type="file"
        accept="image/avif,image/jpeg,image/png,image/webp"
        onchange={handleAvatarUpload}
      />
      <Field.Description>{profileCopy.avatarUploadHint}</Field.Description>
    </Field.Field>
  </ProfileAvatarPicker>

  <Button loading={isCompletingProfile} class="w-full" type="submit" disabled={isCompletingProfile}>
    {isCompletingProfile ? profileCopy.saving : welcomeCopy.continue}
  </Button>
</form>
