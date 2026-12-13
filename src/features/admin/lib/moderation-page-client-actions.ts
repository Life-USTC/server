export function createModerationQueueRefresh(input: {
  getUpdateFailedCopy: () => string;
  invalidateAll: () => Promise<void>;
  setIsRefreshingQueue: (value: boolean) => void;
  setRefreshError: (value: string) => void;
}) {
  return async function refreshQueue() {
    input.setIsRefreshingQueue(true);
    input.setRefreshError("");
    try {
      await input.invalidateAll();
    } catch {
      input.setRefreshError(input.getUpdateFailedCopy());
    } finally {
      input.setIsRefreshingQueue(false);
    }
  };
}
