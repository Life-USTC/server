import { emit } from "./ci-profile.mjs";
export default class ProfileReporter {
  onBegin(config, suite) {
    emit("suite.begin", {
      tests: suite.allTests().length,
      workers: config.workers,
    });
  }
  onStepEnd(test, _result, step) {
    if (step.category === "fixture" || step.category === "hook")
      emit("playwright.step", {
        case: test.id,
        category: step.category,
        title: step.title,
        start_ms: step.startTime.getTime(),
        duration_ms: step.duration,
        ok: !step.error,
      });
  }
  onTestEnd(test, result) {
    emit("test.end", {
      case: test.id,
      duration_ms: result.duration,
      status: result.status,
      retry: result.retry,
      worker: result.workerIndex,
    });
  }
  onEnd(result) {
    emit("suite.end", { status: result.status });
  }
}
