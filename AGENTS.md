# Life@USTC Server

- Setup: [README](README.md). Contribution workflow: [CONTRIBUTING](CONTRIBUTING.md).
- Start ordinary changes from `origin/dev` and squash-merge reviewed PRs into
  `dev`. Only [release PRs](CONTRIBUTING.md#releases) target `main`. When asked
  to publish, use a merge commit and preserve both long-lived branches.
- Specifications: [docs/index.md](docs/index.md);
  read the feature in `docs/features/` and follow its `policy_refs`.
- Testing: [business workflow tests](docs/test-runtime.md).
- Business code: `src/features/<domain>/server`.
- Markdown rendering: A single newline within a paragraph renders as a line
  break. A blank line separates paragraphs.

- Before using ui-sdk, follow the ui-sdk skill if installed and read
  `node_modules/@ui-sdk/svelte/docs/llms.txt`. To build a new component,
  search `node_modules/@ui-sdk/svelte/docs/core.md` by heading and read
  `node_modules/@ui-sdk/svelte/docs/rendering.md`.
