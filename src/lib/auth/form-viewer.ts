// The session supplies the actor. A form may only confirm it is still current.
export function matchesFormViewer(form: FormData, userId: string): boolean {
  const viewers = form.getAll("expectedUserId");
  return viewers.length === 1 && viewers[0] === userId;
}
