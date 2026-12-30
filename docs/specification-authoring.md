# Editing specifications

Read the relevant [feature](features/) and its linked [policies](policies/).
Features own behavior and permissions. Policies own shared rules. Use
[decisions](decisions/) for architectural choices.

- Keep each requirement's `id` stable and unique. Give it either a `rule` or a
  typed `expectation` with a `kind`, according to the shared product schema.
  Link related requirements with `requirement_refs`.
- State inputs, outcomes and failure behavior at the owning requirement.
  Describe unique edge cases in the rule, or use a short `acceptance` sentence
  or list when an outcome needs separate explanation. Keep a scenario when its
  starting state and action change the outcome. Leave fixture setup and test execution
  steps in the tests. Avoid restating an expected result that is already
  covered by a rule or typed field.
- Use capability bindings for supported surfaces, authorization differences
  and cross-surface equivalence. A binding inherits its capability's auth
  unless it declares a different value. A capability with exactly one binding
  per surface already pairs those operations. Name explicit counterparts when
  a capability covers multiple operations. Field views need only the relevant
  priority groups. Omit empty groups and duplicated titles or topic indexes.
- Use `rationale` for a reason or trade-off needed to understand a decision.
  Describe what remains true today.
- Use [Prisma](../prisma/schema.prisma), the
  [REST contract](../public/openapi.generated.json),
  [GraphQL SDL](graphql/schema.graphql) and the executable MCP registry for
  model and wire schemas. Feature specs record the semantics those shapes
  alone cannot express.

## Typed inputs

Use one `input_constraints` expectation for the inputs governed by an
operation. Map surfaces through `operations` when they share the constraint.

```yaml
- id: schedule.example
  expectation:
    kind: input_constraints
    operations:
      rest: GET /api/workspace/schedules
      mcp: workspace_schedule_list
    inputs:
      weekday: { type: integer, minimum: 1, maximum: 7, required: false }
      limit: { type: integer, minimum: 1, maximum: 300, default: 150 }
```

Bounds are inclusive. A default applies only to omitted input. Use units in
field names and distinguish omission from invalid input. Use `min_length`
and `max_length` for strings, `min_items` and `max_items` for arrays, and
`values` for enums.

See [Contributing](../CONTRIBUTING.md) for contract snapshots and
[Testing business workflows](test-runtime.md) for behavioral verification.
