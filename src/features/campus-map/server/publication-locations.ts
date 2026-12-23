import { locate } from "./locations";

function markdownText(markdown: string) {
  return markdown
    .replace(/!\[([^\]]*)\]\([^)]*\)/g, "$1")
    .replace(/\[([^\]]+)\]\([^)]*\)/g, "$1")
    .replace(/<https?:\/\/[^>]+>/g, "")
    .replace(/https?:\/\/\S+/g, "")
    .replace(/`{1,3}([^`]+)`{1,3}/g, "$1")
    .replace(/(^|\s)[#>*_~`]+(?=\S)/g, "$1");
}

export function publicationLocations(revision: {
  title: string | null;
  summary: string | null;
  bodyText: string | null;
  bodyMarkdown?: string | null;
}) {
  return locate(
    [
      revision.title,
      revision.summary,
      revision.bodyText?.trim()
        ? revision.bodyText
        : revision.bodyMarkdown
          ? markdownText(revision.bodyMarkdown)
          : null,
    ].join("\n"),
  );
}
