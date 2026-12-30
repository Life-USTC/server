# Life@USTC Server

[English README](README.en.md)

Life@USTC 的 Web 与 API 服务，为 Web、CLI、Bot、iOS 和 MCP 客户端提供统一的校园信息、活动与个人日程能力。

生产站点：[https://life-ustc.tiankaima.dev](https://life-ustc.tiankaima.dev)

## 主要功能

- 个人课表、日历、考试、作业和待办
- 新闻、通知和校园动态搜索
- 关键词订阅与个性化通知
- 新闻摘要、重点高亮、时间地点提取
- 通知与活动的自动关联、去重和统一展示
- 活动列表、日历、详情、收藏和订阅
- 校车、地图、教室和常用校园服务
- REST、GraphQL、MCP 与校园 Agent 接口
- Web、CLI、Bot、iOS 等多端统一数据服务

## 产品界面

| 新闻与通知                                                                                                                     | 活动列表                                                                                                                          |
| ------------------------------------------------------------------------------------------------------------------------------ | --------------------------------------------------------------------------------------------------------------------------------- |
| <strong>新闻与通知</strong><br><img src="docs/assets/readme/news-list-zh.png" alt="新闻与通知列表" width="100%" />             | <strong>活动列表</strong><br><img src="docs/assets/readme/activity-list-zh.png" alt="校园活动列表" width="100%" />                |
| <strong>活动详情</strong><br><img src="docs/assets/readme/activity-detail-zh.png" alt="统一活动详情与关联通知" width="100%" /> | <strong>校园活动日历</strong><br><img src="docs/assets/readme/campus-updates-zh.png" alt="校园活动日历与时间地点" width="100%" /> |
| <strong>个人日历</strong><br><img src="docs/assets/readme/calendar-zh.png" alt="个人日历视图" width="100%" />                  | <strong>MCP 助手</strong><br><img src="docs/assets/readme/mcp-zh.png" alt="通过 MCP 连接 AI 助手" width="100%" />                 |

## 文档

- [项目文档](https://docs.life-ustc.tiankaima.dev)
- [贡献与发布指南](CONTRIBUTING.md)

## Measure active accounts

The Worker counts verified interactive requests for DAU and retention. The QQ
delivery route counts as polling even when a client requests interactive
attribution. A manual inbox read can still count as active. Periodic work, automatic
refreshes and development or test requests have separate aggregate counters.
Raw feature calls and account lifecycle totals keep their original scope.

First-party clients can send `X-Life-Activity` with `interactive`, `background`
or `development` on requests to this origin. The hint affects only analytics.
Without a hint, the shell bootstrap and sync-prone reads from the verified
legacy iOS client count as background. Normal API reads keep their existing
eligibility. Never infer testing from an administrator role or polling frequency.

For production checks, mark requests before signing in or registering.
Use `X-Life-Activity: development` in scripts, or set the session cookie
`__Host-life-activity=development; Secure; Path=/; SameSite=Lax` on the site
in a dedicated test browser. Apply it before the first page load, including
for browser automation. The WebDriver hint covers application fetches only.
Document loads and sign-in redirects need the cookie or an explicit test
account. Remove the cookie to resume ordinary attribution.
For dedicated accounts the optional Worker secret `ACCOUNT_ACTIVITY_TEST_USER_IDS`
accepts comma-separated account IDs. Keep it out of source control.
Test traffic takes precedence over polling and background labels.
A development or test Worker with analytics enabled uses this classification
automatically. Local previews normally have no analytics binding.

The dashboard uses `account_reach_v2` for both registration and activity.
Historical v1 counts include automation and cannot be reclassified. Retention
requires complete dates in one Shanghai month under the same definition.
