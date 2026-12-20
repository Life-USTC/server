# 文章分类与关键词

读者可以在新闻列表按「通知」和「校车」筛出班车时刻表。一次奖学金评选和事后的颁奖报道都可以带有「奖学金」标签，只有前者进入[关键词订阅收件箱](user-notifications.md#通知关键词)。浏览历史无需登录，也不会建立订阅。

## 本地分类

[分类器](../../src/features/publications/server/publication-analysis.ts)使用标题、摘要开头和正文开头。摘要和正文各取前 600 个 UTF-16 代码单元，并去掉截断的代理项。先排除已知站点简介，再提取[语言特征](../../src/features/publications/server/notice-features.ts)。来源名称、栏目名称和用户订阅不参与模型打分。推理直接在 Worker 内执行，无需外部服务或凭据。

先识别一周要闻、明确的活动回顾及标题中的通知、公示、时刻表和报名入口。研考须知、新生报到指南、专项奖评选启动等标题即使没有正文也可归为通知。「注意事项」还需结合面试、选课等具体场景判断。考后报道即使提到增开校车，也不会因这个主题进入通知列表。

其余内容由逻辑回归模型估计通知概率。达到 0.85 时归为通知。模型分数不高于 0.05 时，仍需有事后报道依据才能将原通知改为新闻。最后检查少量明确的行动提示，例如班车停运和奖学金申报。没有充分依据时保留采集类型。

[主题词](../../src/features/publications/lib/notice-topics.ts)独立于分类，允许一篇文章命中多个主题。标题和开头均可提供主题，开头忽略联系地址，对奖学金要求有申请、评审或颁发等语境。按[别名](../../src/lib/api/schemas/notice-keywords.ts)归一后，已知主题查询带 GIN 索引的标签数组。其他词对同一篇文章的文本做 NFKC、大小写和空白归一化后按字面查找，百分号和下划线无特殊含义。列表的 `keyword` 可与 `type`、来源、搜索词和转载折叠组合。详情与列表都只展示当前公开版本。

「@大一、大二同学，欢迎报名」是面向本科生的通知。「中科大一学生」里的「大」属于校名，无法据此判断年级。

招聘通知要求填写「奖学金获奖情况」、评优条件提及「曾获得国家奖学金」，都不足以标记「奖学金」。同一篇文章另有奖学金申报说明，或标题中的「院长奖评选」对应正文里的「院长奖学金」时，保留主题。自定义短语仍可按字面匹配这些段落。

网页直接展示主题。REST 的 `GET /api/publications` 和 `GET /api/publications/{id}` 默认沿用原有的严格 JSON 格式。客户端发送 `Accept: application/vnd.life-ustc.publications+json` 后，每篇文章多一个 `topics` 字符串数组。尚未处理或未命中主题时返回空数组。两种格式都能用 `keyword` 筛选列表，实际分类均由 `publicationType` 表示。

## 从问题找到文章

新闻页和全站搜索共用[问题解析](../../src/features/publications/lib/publication-query.ts)与[查询和排序](../../src/features/publications/server/publication-search.ts)。解析在本地完成。搜索不读取个人订阅，也不把问题发给外部模型。常见问法的处理如下。

| 问法                       | 检索条件                                                   | 排序                           |
| -------------------------- | ---------------------------------------------------------- | ------------------------------ |
| 最近高新校区的班车怎么安排 | 近 30 个上海自然日内同时有「高新校区」和「校车」主题的通知 | 优先展示时刻表和运行调整       |
| 本科生有哪些奖学金可以申请 | 同时有「本科生」和「奖学金」主题的通知                     | 优先展示申请、申报和评选通知   |
| 上周本科生的考试通知       | 上一个周一到周日发布的本科生考试通知                       | 优先展示标题覆盖全部主题的文章 |
| 帮我找一下郭奖的公示       | 通知标题含「郭奖」或「郭沫若奖学金」，且有结果或名单的依据 | 优先展示标题明确的公示与名单   |
| 本科生选课时间是什么时候   | 同时有「本科生」和「选课」主题的通知                       | 优先展示标题提及选课的通知     |

时间条件针对发布日期，按上海时区取左闭右开区间，排除无日期记录。明确选择的文章类型优先。年份可能代表招生或评奖年度，按原词保留。未识别的名称仍需匹配。网址、带通配符的输入和超过六个不同词的短语沿用原来的整句搜索。普通主题词还会保留原文字段匹配。读者可以在新闻页核对识别条件并继续筛选。申请状态、资格、发车时间等细节以原文为准。

指定奖项查询申请或评选结果时，奖项名称必须出现在标题中。例如「有没有面向本科生的国家奖学金申请通知」要求有「本科生」主题，标题含「国家奖学金」，并排除标题已明确是获奖名单、公示或评选结果的文章。直接搜索「国家奖学金」仍能找到在摘要里提到「不得与国家奖学金同时申请」的其他奖项。订阅页预填识别出的奖项名称，由读者确认。

问「高新校区的校车时刻表在哪里看」时，可以从全站搜索直接打开时刻表。问明天的班车也会提供这个入口，文章检索会保留「明天」，避免把旧通知当作未来的班次。查图书馆开放时间时，开头还需有开放、开馆或闭馆等依据。只告知活动地点的通知不会因此排到前面。

全站搜索只读当前公开文章，使用与新闻页相同的转载代表和排序。每组按请求上限取结果，跳过总数、正文和附件加载，不进入课程目录缓存。文章链接保留带原问题的折叠列表作为返回目的地。即使没有文章命中，识别到的主题仍可进入新闻页继续筛选。

## 训练和检验

在有权读取的校园网站归档上运行[训练器](../../scripts/publications/train-notice-model.ts)。它用只读连接打开 SQLite，将训练和验证计数写入标准错误，将候选权重写入标准输出。

```sh
bun scripts/publications/train-notice-model.ts /path/to/crawler.sqlite > .agent-work/notice-weights.json
diff -u src/features/publications/server/notice-weights.json .agent-work/notice-weights.json
```

训练器根据明确的通知或新闻栏目生成弱标签，排除同时匹配或都不匹配的栏目。按发布日期排序并跨年份去重标题，2010 至 2025 年用于训练，2026 年留作验证。使用固定次数的全量梯度更新和 L2 正则化。评估使用实际发布精度的权重，`deferred` 表示模型分数居中。与栏目的一致程度不能代表全部来源的分类准确率。更新前还应抽查无正文的公众号标题、报名与回顾、转载、地址、个人简介和通知撤下等样本，并运行[接口](../../tests/workflows/notice-keywords.api.spec.ts)和[网页](../../tests/workflows/notice-keywords.browser.spec.ts)工作流。

## 更新与恢复

1. 先部署[表和权限](../../prisma/migrations/20261220145000_publication_topics/migration.sql)，再部署 Worker。新修订在采集事务内分析。采集原始类型保留在 `PublicationRevision`，对外展示的类型位于 `Publication`。按修订存放的 `PublicationAnalysis` 保存版本、主题与匹配文本。模型、特征、匹配范围或主题规则变更时递增 `PUBLICATION_ANALYSIS_VERSION`。
2. [历史处理](../../src/features/publications/server/publication-backfill.ts)随每十分钟的定时任务运行。每页最多 400 条，每次至多 12 页，超过 20 秒不再启动下一页。每页独立提交，只处理当前未撤下的新闻和通知。写入时重新检查当前版本，不覆盖较新的分析。失败后下次根据缺失或过期的分析继续，不改变采集时间、修订哈希或事件队列。
3. 在日志里查看 `publication-analysis` 的处理量和错误。任务按发布记录 ID 降序处理。满页结束时，在 `PUBLIC_CACHE` 的 `publication-analysis:complete:v<版本号>` 键中保存一小时的续查位置 `{"before":"…"}`。位置丢失或过期时，从头检查。续查区间为空时，在同一轮预算内从头复查。末页不足 400 条时清除旧位置，下一轮从头复查。只有全库检查没有待处理项时，才将这个键设为 `true`，一天后自动复查。修正规则时沿用相同流程，以更高的分析版本重新计算。
4. 在 `database_operation_v1` 中按 `publications.analysis_sweep`（从头查询）、`publications.analysis_seek`（按位置续查）和 `publications.analysis_apply`（分类与批量写入）区分耗时与失败阶段。每页最多记录一次查询和一次写入。耗时由 Worker 观测，包含等待连接和锁的时间。

需要核对进度时，可用具有相应读取权限的连接统计待处理的当前修订。下例针对版本 2。

```sql
SELECT count(*) AS pending
FROM "Publication" p
JOIN "PublicationRevision" r ON r.id = p."currentRevisionId"
LEFT JOIN "PublicationAnalysis" a ON a."revisionId" = r.id
WHERE p."deletedAt" IS NULL AND NOT r."isTombstone"
  AND p."publicationType" IN ('news', 'notice')
  AND r."publicationType" IN ('news', 'notice')
  AND coalesce(a.version, 0) < 2;
```
