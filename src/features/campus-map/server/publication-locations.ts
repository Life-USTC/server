import { locate } from "./locations";

export function publicationLocations(revision: {
  title: string | null;
  summary: string | null;
  bodyText: string | null;
}) {
  return locate(
    [revision.title, revision.summary, revision.bodyText].join("\n"),
  );
}
