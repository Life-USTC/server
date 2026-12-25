# Editing specifications

Read the relevant feature in [features/](features/) and follow its `policy_refs`
to shared requirements. Product requirements describe intended behavior;
executable tests demonstrate observed behavior.

- Put feature behavior and permissions in `features/<id>.yaml`, shared rules in
  `policies/`, and architectural decisions in `decisions/`.
- Keep requirement IDs stable and unique. Link to the owning requirement instead
  of repeating it. Use `rationale` to explain a decision.
- Use `expectation.kind` and typed fields for repeated operations, limits,
  ordering and failure behavior. Include units in field names and distinguish
  omission from invalid input. Use `rule` for behavior that needs prose.
- Reference shared expectations through `requirement_refs`. Keep protocol
  defaults with the owning protocol and link to them from feature capabilities.
- State acceptance in terms of inputs and observable outcomes. Keep test file
  names and individual assertions out of requirements; workflows may cover
  several requirements together.
- Keep model and wire shapes in [Prisma](../prisma/schema.prisma),
  [OpenAPI](../public/openapi.generated.json), and the
  [GraphQL SDL](graphql/schema.graphql), instead of duplicating their schemas.

## Typed inputs

Use one `input_constraints` expectation for the inputs governed by the same
operation. Put the operation on each input when it differs. For a shared
contract across protocols, map each surface to its operation under `operations`.

```yaml
expectation:
  kind: input_constraints
  operations:
    rest: GET /api/workspace/schedules
    mcp: workspace_schedule_list
  inputs:
    weekday: { type: integer, minimum: 1, maximum: 7, required: false }
    limit: { type: integer, minimum: 1, maximum: 300, default: 150 }
```

Bounds are inclusive. A default applies only to omitted input. Omit a field
when the requirement leaves it unspecified. Use `min_length` and `max_length`
for strings, `min_items` and `max_items` for arrays, and `values` for enums.
Keep the accepted and rejected boundary cases in the owning feature.

Interface snapshot generation and compatibility checks:
[Contributing](../CONTRIBUTING.md).
