const header = "x-life-expected-viewer";

export function viewerHeaders(viewer: string) {
  return { [header]: encodeURIComponent(viewer) };
}

// The signed-in account can change in another tab. This hint only rejects an
// out-of-date request. It never selects the owner of a read or write.
export function matchesExpectedViewer(request: Request, userId: string) {
  const expected = request.headers.get(header);
  return expected === null || expected === encodeURIComponent(userId);
}

export function sessionChanged(response: Response) {
  return response.status === 401 || response.status === 409;
}
