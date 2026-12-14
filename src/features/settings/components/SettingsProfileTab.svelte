<script lang="ts">
import { Button } from "#lib/components/ui/button/index.js";
import * as Field from "#lib/components/ui/field/index.js";
import ProfileAvatarPicker from "@/features/profile/components/ProfileAvatarPicker.svelte";
import ProfileIdentityFields from "@/features/profile/components/ProfileIdentityFields.svelte";
import { enhance, type SubmitFunction } from "$app/forms";
import type { SettingsCopy, SettingsUser } from "./settings-component-types";

let {
  copy,
  isMounted,
  user,
}: {
  copy: SettingsCopy;
  isMounted: boolean;
  user: SettingsUser;
} = $props();

let selectedImage = $derived(user.image ?? undefined);
const currentImage = $derived(user.image ?? "");
const previewImage = $derived(
  selectedImage || currentImage || "/images/icon.png",
);
let saving = $state(false);
const disabled = $derived(!isMounted || saving);

const updateProfile: SubmitFunction = ({ cancel }) => {
  if (disabled) return cancel();
  saving = true;
  return async ({ update }) => {
    try {
      await update({ navigate: false });
    } finally {
      saving = false;
    }
  };
};
</script>

<form
  class="grid gap-5"
  method="POST"
  action="?/updateProfile"
  use:enhance={updateProfile}
>
  <input type="hidden" name="expectedUserId" value={user.id} />
  <ProfileAvatarPicker
    avatarOptions={user.profilePictures}
    label={copy.profile.profilePicture}
    avatarOptionLabel={copy.accessibility.avatarOption}
    {currentImage}
    {disabled}
    {previewImage}
    bind:selectedImage
    {user}
  />

  <Field.Group class="grid gap-4 md:grid-cols-2">
    <ProfileIdentityFields
      copy={copy.profile}
      {user}
      {disabled}
      showUsernameRequiredIndicator={false}
    />
  </Field.Group>

  <Button loading={saving} class="w-fit" type="submit" {disabled}>
    {saving ? copy.profile.pleaseWait : copy.profile.save}
  </Button>
</form>
