export const PROFILE_AVATAR_MAX_BYTES = 5 * 1024 * 1024;
export const PROFILE_AVATAR_INPUT_TYPES = [
  "image/avif",
  "image/jpeg",
  "image/png",
  "image/webp",
];

export function validateProfileAvatar(file: File) {
  if (!file.size) return "empty";
  if (file.size > PROFILE_AVATAR_MAX_BYTES) return "too_large";
  if (!PROFILE_AVATAR_INPUT_TYPES.includes(file.type.toLowerCase())) {
    return "invalid_image";
  }
  return null;
}
