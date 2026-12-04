import { withBrowserWorkflow } from "./browser-workflow";
import { test as workerTest } from "./owned-worker";
import {
  type BrowserWriteVerifier,
  type Protocol,
  type ProtocolChecks,
  withProtocol,
} from "./protocol-lifecycle";

export const test = workerTest.extend<{
  protocolRun: (
    work: (io: Protocol) => Promise<ProtocolChecks>,
    verifyBrowserWrite?: BrowserWriteVerifier,
  ) => Promise<void>;
}>({
  protocolRun: async ({ page, playwright, isolatedWorker, run }, use) => {
    await withBrowserWorkflow(page, async (workflow) => {
      await use((work, verifyBrowserWrite) =>
        workflow.run(() =>
          run(() =>
            withProtocol(
              {
                page,
                isolatedWorker,
                createRequest: (headers) =>
                  playwright.request.newContext({
                    baseURL: isolatedWorker.origin,
                    extraHTTPHeaders: headers,
                  }),
                runBody: workflow.body,
                verifyBrowserWrite,
              },
              work,
            ),
          ),
        ),
      );
    });
  },
});
