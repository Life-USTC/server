<script lang="ts">
import ImagePlus from "@lucide/svelte/icons/image-plus";
import { onDestroy } from "svelte";
import * as Alert from "#lib/components/ui/alert/index.js";
import { Button, buttonVariants } from "#lib/components/ui/button/index.js";
import * as Field from "#lib/components/ui/field/index.js";
import { Input } from "#lib/components/ui/input/index.js";
import ProfileAvatarPicker from "@/features/profile/components/ProfileAvatarPicker.svelte";
import ProfileIdentityFields from "@/features/profile/components/ProfileIdentityFields.svelte";
import {
  PROFILE_AVATAR_INPUT_TYPES,
  validateProfileAvatar,
} from "@/features/profile/lib/profile-avatar";
import type { SubmitFunction } from "$app/forms";
import { enhance } from "$app/forms";
import type { WelcomePageData } from "./welcome-component-types";

let {
  data,
  form,
}: {
  data: Extract<WelcomePageData, { step: "profile" }>;
  form?: { message?: string } | null;
} = $props();

const { user, copy } = $derived(data);
const { profile: profileCopy, welcome: welcomeCopy } = $derived(copy);
const currentImage = $derived(user.image ?? "");
let selectedImage = $derived(user.image ?? undefined);
let avatarInput = $state<HTMLInputElement | null>(null);
let files = $state<FileList>();
const upload = $derived(files?.[0]);
const photoLabel = $derived(
  upload ? welcomeCopy.replaceAvatar : profileCopy.avatarUpload,
);
let uploadError = $state("");
let uploadPreview = $state("");
let formMessage = $derived(form?.message);
let isCompletingProfile = $state(false);

onDestroy(() => {
  if (uploadPreview) URL.revokeObjectURL(uploadPreview);
});

function chooseFiles(next: FileList | undefined) {
  const file = next?.[0];
  const error = file && validateProfileAvatar(file);
  if (error) {
    uploadError =
      error === "too_large"
        ? welcomeCopy.avatarUploadTooLarge
        : welcomeCopy.avatarUploadInvalid;
    // Reject the new pick without replacing the last accepted file.
    const previous = new DataTransfer();
    if (upload) previous.items.add(upload);
    files = previous.files;
    return;
  }
  uploadError = "";
  if (uploadPreview) URL.revokeObjectURL(uploadPreview);
  uploadPreview = file ? URL.createObjectURL(file) : "";
  files = next;
}

function chooseSavedImage(image: string | undefined) {
  selectedImage = image || currentImage || undefined;
  formMessage = undefined;
  if (upload || uploadError) chooseFiles(new DataTransfer().files);
}

const completeProfileAction: SubmitFunction = ({ cancel }) => {
  if (isCompletingProfile) return cancel();
  isCompletingProfile = true;
  return async ({ update }) => {
    try {
      await update({ navigate: false, reset: false });
    } finally {
      isCompletingProfile = false;
    }
  };
};
</script>

<form
  method="POST"
  action="?/complete"
  enctype="multipart/form-data"
  class="grid min-w-0 gap-5"
  oninput={() => { formMessage = undefined; }}
  use:enhance={completeProfileAction}
>
  <input type="hidden" name="callbackUrl" value={data.callbackUrl} />
  {#if formMessage}
    <Alert.Message variant="destructive">{formMessage}</Alert.Message>
  {/if}

  <Field.Group class="grid gap-4 md:grid-cols-2">
    <ProfileIdentityFields copy={profileCopy} {user} disabled={isCompletingProfile} />
  </Field.Group>

  <ProfileAvatarPicker
    avatarOptions={user.profilePictures}
    label={profileCopy.profilePicture}
    avatarOptionLabel={copy.accessibility.avatarOption}
    {currentImage}
    previewImage={uploadPreview || selectedImage || "/images/icon.png"}
    bind:selectedImage={() => (upload ? undefined : selectedImage), chooseSavedImage}
    disabled={isCompletingProfile}
    {user}
  >
    <div class="grid min-w-0 gap-2">
      <Input
        id="avatar"
        name="avatar"
        type="file"
        accept={PROFILE_AVATAR_INPUT_TYPES.join(",")}
        aria-label={photoLabel}
        aria-describedby={uploadError ? "avatar-hint avatar-feedback" : "avatar-hint"}
        class={avatarInput ? "peer sr-only h-px w-px p-0" : undefined}
        bind:ref={avatarInput}
        bind:files={() => files, chooseFiles}
        disabled={isCompletingProfile}
      />
      {#if avatarInput}
        <label
          for="avatar"
          class={buttonVariants({ variant: "outline", class: "h-auto min-h-10 max-w-full cursor-pointer justify-self-start whitespace-normal peer-disabled:pointer-events-none peer-disabled:opacity-50 peer-focus-visible:ring-3 peer-focus-visible:ring-ring/50" })}
        >
          <ImagePlus aria-hidden="true" />
          {photoLabel}
        </label>
      {/if}
      {#if upload}
        <div class="flex flex-wrap items-center gap-x-3 rounded-lg bg-muted px-3 py-1">
          <span class="min-w-0 flex-[1_1_10rem] wrap-anywhere text-sm">{upload.name}</span>
          <Button
            variant="ghost"
            size="sm"
            type="button"
            disabled={isCompletingProfile}
            onclick={() => {
              chooseSavedImage(selectedImage);
              avatarInput?.focus();
            }}
          >
            {welcomeCopy.removeAvatar}
          </Button>
        </div>
      {/if}
      <Field.Description id="avatar-hint">{profileCopy.avatarUploadHint}</Field.Description>
      {#if uploadError}
        <Alert.Message id="avatar-feedback" variant="destructive">{uploadError}</Alert.Message>
      {/if}
    </div>
  </ProfileAvatarPicker>

  <Button loading={isCompletingProfile} class="w-full" type="submit" disabled={isCompletingProfile}>
    {isCompletingProfile ? profileCopy.saving : welcomeCopy.continue}
  </Button>
</form>
