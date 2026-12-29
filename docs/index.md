# Documentation index

Start with [product.yaml](product.yaml), then the relevant [feature](features/)
and its referenced [policies](policies/). These describe intended behavior.
Interface contracts specify request and response shapes. Decisions record
the reasons for architectural choices.

| Need                                                             | Read                                                                 |
| ---------------------------------------------------------------- | -------------------------------------------------------------------- |
| Feature behavior, scope, permissions, fields, surfaces           | [features/](features/)                                               |
| Canonical names and cross-surface parity                         | [interface-hierarchy](policies/interface-hierarchy.yaml)             |
| Display hierarchy and shared UI                                  | [ui](policies/ui.yaml), [permission-ui](policies/permission-ui.yaml) |
| 全局导航、目录范围、个人收藏、跨端地址与兼容                     | [目录地址与导航](design/directory-navigation.md)                     |
| 教务术语、侧栏层级、班级详情和移动端验收                         | [教务导航与详情页 PRD](design/academic-navigation.md)                |
| 现有通知、收藏更新、数据库触发器与可选 QQ 投递                   | [统一通知设计](design/user-notifications.md)                         |
| 新闻与通知分类、主题词、历史处理和订阅                           | [文章分类与关键词](design/publication-analysis.md)                   |
| Course, section and homework visual reference                    | [Model UI reference](design/model-ui.md)                             |
| Public SSR, personal overlays, caching                           | [rendering-and-cache](policies/rendering-and-cache.yaml)             |
| Edge cases spanning features                                     | `policies/cases.*.yaml`                                              |
| Audit events and retention                                       | [audit](policies/audit.yaml)                                         |
| Homework writing guidance                                        | [homework-naming](policies/homework-naming.yaml)                     |
| Why a retained architectural choice was made                     | [decisions/](decisions/)                                             |
| GraphQL SDL                                                      | [schema.graphql](graphql/schema.graphql)                             |
| Published REST contract                                          | [openapi.generated.json](../public/openapi.generated.json)           |
| Models and enums                                                 | [schema.prisma](../prisma/schema.prisma)                             |
| Young organization IDs and existing follows                      | [Organizer migration](young-organizer-migration.md)                  |
| Editing specifications                                           | [Specification authoring](specification-authoring.md)                |
| Native business workflows and verification scope                 | [Test runtime](test-runtime.md)                                      |
| External API, operations, analytics and Agent documentation      | [docs.life-ustc.tiankaima.dev](https://docs.life-ustc.tiankaima.dev) |
| Making changes, updating interface snapshots and submitting a PR | [Contributing](../CONTRIBUTING.md)                                   |
