type ActionResult = {
  data?: { error?: unknown };
  type: string;
};

export function todoSubmitAction({
  fallbackMessage,
  onClose,
  onSuccess,
  setPending,
  setError,
  validate,
  actionResultError,
}: {
  fallbackMessage: string;
  onClose: () => void;
  onSuccess?: () => void;
  setPending: (value: boolean) => void;
  setError: (value: string) => void;
  validate: (formData: FormData) => string;
  actionResultError: (result: ActionResult, fallback: string) => string;
}) {
  return ({ cancel, formData }: { cancel: () => void; formData: FormData }) => {
    const error = validate(formData);
    setError(error);
    if (error) {
      cancel();
      return;
    }
    setPending(true);
    return async ({
      result,
      update,
    }: {
      result: ActionResult;
      update: (options?: { navigate?: boolean }) => Promise<void>;
    }) => {
      try {
        if (result.type === "failure") {
          setError(actionResultError(result, fallbackMessage));
          return;
        }
        await update({ navigate: false });
        setError("");
        onClose();
        onSuccess?.();
      } finally {
        setPending(false);
      }
    };
  };
}
