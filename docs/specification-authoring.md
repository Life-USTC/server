# Editing specifications

Read the relevant feature in [features/](features/) and follow its `policy_refs`
to shared requirements. Product requirements describe intended behavior;
executable tests demonstrate observed behavior.

- Put feature behavior and permissions in `features/<id>.yaml`, shared rules in
  `policies/`, and architectural decisions in `decisions/`.
- Keep requirement IDs stable and unique. Link to the owning requirement instead
  of repeating it. Use `rationale` to explain a decision.
- State acceptance in terms of inputs and observable outcomes. Keep test file
  names and individual assertions out of requirements; workflows may cover
  several requirements together.
- Keep model and wire shapes in [Prisma](../prisma/schema.prisma),
  [OpenAPI](../public/openapi.generated.json), and the
  [GraphQL SDL](graphql/schema.graphql), instead of duplicating their schemas.

Interface snapshot generation and compatibility checks:
[Contributing](../CONTRIBUTING.md).
