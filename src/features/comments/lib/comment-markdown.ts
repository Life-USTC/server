export function appendMarkdown(value: string, currentValue: string) {
  const prefix = currentValue && !currentValue.endsWith("\n") ? "\n" : "";
  return `${currentValue}${prefix}${value}`;
}

function filenameLabel(name: string) {
  if (/^[\p{L}\p{M}\p{N} .()-]+$/u.test(name)) return name;
  // A code span keeps math, emoji and entities literal in both links and image alt text.
  let width = 1;
  for (const [ticks] of name.matchAll(/`+/g)) {
    width = Math.max(width, ticks.length + 1);
  }
  const fence = "`".repeat(width);
  return `${fence} ${name} ${fence}`;
}

export function attachmentMarkdown(
  file: File,
  upload: { filename: string; id: string },
) {
  const url = `/api/workspace/uploads/${upload.id}/download`;
  const label = filenameLabel(upload.filename);
  return file.type.startsWith("image/")
    ? `![${label}](${url})`
    : `[${label}](${url})`;
}
