export function buildCommentVisibilityOptions(commentCopy: {
  visibilityPublic: string;
  visibilityLoggedIn: string;
}) {
  return [
    { value: "public", label: commentCopy.visibilityPublic },
    { value: "logged_in_only", label: commentCopy.visibilityLoggedIn },
  ];
}
