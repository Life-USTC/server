# 目录地址与导航

## 先确定用户在看什么

| 要表达的内容             | 表达位置            | 示例                                              |
| ------------------------ | ------------------- | ------------------------------------------------- |
| 哪类对象                 | 目录路径            | `/catalog/sections`                               |
| 哪一条记录               | 详情标识            | `/catalog/sections/9902001`                       |
| 一条记录的独立子页       | 子资源路径          | `/catalog/teachers/1/sections?page=2`             |
| 同一页里的位置           | 锚点                | `/catalog/sections/9902001#exams`                 |
| 用户和对象的关系         | `list`              | `/catalog/sections?list=saved`                    |
| 目录内的条件             | `search` 和字段筛选 | `/catalog/sections?list=saved&search=热力学`      |
| 结果如何组织             | `groupBy`           | `/catalog/sections?list=saved&groupBy=teacher`    |
| 借另一类对象筛选当前目录 | 相关目录名前缀      | `/catalog/teachers?sections.list=saved&search=林` |
| 跨目录检索               | `/search` 和 `q`    | `/search?list=saved&type=teacher&q=林`            |

先确定返回的对象和总数。按教师分组时，结果依然是班级。同一班可在多名教师下出现，班级总量去重。按组分页，每页至多十组，每组预览五条。查看完整组会保留来源条件。打开相关教师时，每名教师只出现一次。所有 `sections.*` 条件须由**同一个班**满足，顶层条件筛选教师。

例如，`/catalog/teachers?sections.list=saved&sections.kind=auditor&sections.semesterJwId=17&list=saved` 查找的是学期 17 我旁听过且我收藏了的教师。去掉顶层 `list` 可以看到这个学期所有旁听过的任课教师。移除班级来源条件就回到全部已收藏教师。

## 关系和入口

| 用户操作                   | 目录地址                                              | 结果                                                                         |
| -------------------------- | ----------------------------------------------------- | ---------------------------------------------------------------------------- |
| 收藏班级                   | `/catalog/sections?list=saved`                        | 默认按学期查看课表、考试和作业对应的班级，支持身份管理、批量收藏和日历订阅   |
| 收藏活动                   | `/catalog/young-events?list=saved`                    | 查看直接收藏的活动，管理报名开放、截止和开始提醒                             |
| 收藏主办方                 | `/catalog/young-organizers?list=saved`                | 接收新活动通知，仍可管理暂时没有活动的主办方                                 |
| 同时查看收藏主办方的活动   | `/catalog/young-events?list=saved&include=organizers` | 显示入选原因，每个活动只出现一次。只有直接收藏的活动亮星、进入日程和启用提醒 |
| 收藏课程、教师、新闻、教室 | 各目录的 `?list=saved`                                | 保存本条记录。课程和教师的星标不改变其下的班级                               |
| 搜索全部收藏               | `/search?list=saved`                                  | 跨七类对象查找自己的收藏，可按 `type` 和 `q` 筛选                            |
| 置顶网站                   | `/catalog/links?list=pinned`                          | 保留个人常用网站顺序                                                         |

同一对象只有一颗星。收藏班级或活动会启用对应的日程和提醒，取消收藏也会同步移除。班级取消前需确认。收藏不代办校方选课或报名。迁移时，以前只点过星标的班级和活动会补入日程并启用默认提醒。已有身份和手动关闭的活动提醒保持原样。

全局导航依次为首页、日程、查课、活动资讯、校园工具。桌面用静态分组和模块直达链接，手机底栏依次打开首页、日历、班级、活动和校车，抽屉提供完整模块入口。班级和教师属于查课，主办方与活动日历属于活动，新闻来源属于新闻。面包屑指向所属目录。详情页不另设「返回结果」一行。使用浏览器后退可恢复原有查询、分组和阅读位置。

首页的「我的班级」「我的活动」「全部收藏」直接打开上述范围。全局搜索与消息入口在顶栏。消息页可切换到周期提醒 `/workspace/reminders` 和关键词订阅 `/workspace/notice-keywords`。上传、设置和有权限的管理入口在账户菜单。分组调整不改变对象地址。

## 路由和兼容

- 范围、筛选和分组改变时从第一页开始。保留适用的条件，清除筛选保留范围与分组。班级身份只适用于 `list=saved` 或 `sections.list=saved`。公开新闻目录沿用 `query`，教室地图沿用 `room`，切换到已收藏时映射为 `search`。
- 旧班级链接 `list=joined`、`sections.list=joined` 和主办方链接 `list=following` 转到对应的 `saved` 范围。`list=tracked` 保留原来包含主办方活动的范围。`/workspace/subscriptions` 和其 `/sections` 入口转向收藏的班级。`/workspace/subscriptions/activities` 转向包含主办方活动的列表，`view=organizers` 或 `manage=organizers` 转向收藏的主办方，使用原主办方页码。旧公开 `/catalog/young-events/organizers` 路径和详情转向 `/catalog/young-organizers`。原来的 API 路径和关系继续有效。
- `list` 和 `sections.list` 在读取共享缓存前就标记为私人选择。拒绝重复和不适用的范围，未登录回到原地址。服务端按当前用户读取，同一浏览器换号后重新取状态。只有普通公开事实能进入共享缓存。用户在旧标签页发出的收藏请求必须匹配当前账户。
- 统一查询含义和目标标识。REST 以 `GET /api/workspace/saved-items` 分页检索，在 `/{type}/{id}` 读写单条关系。跨类型列出主办方时，发送 `Accept: application/vnd.life-ustc.favorites+json`。直接指定 `organizer` 也会启用新版响应。默认 JSON 保留原有六类。GraphQL、MCP 与 CLI 使用相同标识。用响应中的 `path` 打开详情。失去详情的主办方链接到自己的收藏记录。委托客户端访问班级或活动、主办方时，除收藏权限外还需对应的订阅权限。混合列表在统计和分页前按权限筛选。Bot 分享固定目录入口，原生客户端保留无法本地表达的查询和锚点，交给可信网页处理。参见[收藏契约](../features/saved-items.yaml)和[接口层级](../policies/interface-hierarchy.yaml)。

## 扩展目录时

在 [directory.ts](../../src/lib/navigation/directory.ts) 登记范围，在 [navigation.ts](../../src/lib/components/shell/navigation.ts) 登记模块与本地入口。新增收藏类型时同步登记[公开详情标识](../../src/features/saved-items/lib/saved-target.ts)与接口契约，并检查匿名访问、跨账户隔离、旧书签、空结果、移动端和刷新返回。示例见[接口用例](../../tests/workflows/directory-navigation.api.spec.ts)和[浏览器用例](../../tests/workflows/directory-navigation.browser.spec.ts)。

布局参考 [Apple 的侧栏与紧凑导航建议](https://developer.apple.com/design/human-interface-guidelines/sidebars)，把稳定模块放到全局导航。[GitHub Projects 的视图](https://docs.github.com/en/issues/planning-and-tracking-with-projects/customizing-views-in-your-project/managing-your-views)展示了同一集合如何切换筛选、排序和分组。集合地址与条件的分工参考 [AIP-132](https://google.aip.dev/132)，以公开标识读写个人关系参考 [GitHub 的星标接口](https://docs.github.com/en/rest/activity/starring)。
