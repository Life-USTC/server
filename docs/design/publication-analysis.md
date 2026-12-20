# 文章分类与关键词

读者可以在新闻列表按「通知」和「校车」筛出班车时刻表。一次奖学金评选和事后的颁奖报道都可以带有「奖学金」标签，只有前者进入[关键词订阅收件箱](user-notifications.md#通知关键词)。浏览历史无需登录，也不会建立订阅。

## 本地分类

[分类器](../../src/features/publications/server/publication-analysis.ts)使用标题、摘要开头和正文开头。摘要和正文各取前 600 个 UTF-16 代码单元，并去掉截断的代理项。先排除已知站点简介，再提取[语言特征](../../src/features/publications/server/notice-features.ts)。来源名称、栏目名称和用户订阅不参与模型打分。推理直接在 Worker 内执行，无需外部服务或凭据。

先识别一周要闻、明确的活动回顾及标题中的通知、公示、时刻表和报名入口。其余内容由逻辑回归模型估计通知概率。达到 0.85 时归为通知。模型分数不高于 0.05 时，仍需有事后报道依据才能将原通知改为新闻。最后检查少量明确的行动提示，例如班车停运和奖学金申报。没有充分依据时保留采集类型。即使没有正文，标题仍可提供判断依据。

[主题词](../../src/features/publications/lib/notice-topics.ts)独立于分类，允许一篇文章命中多个主题。标题和开头均可提供主题，开头忽略联系地址，对奖学金要求有申请、评审或颁发等语境。按[别名](../../src/lib/api/schemas/notice-keywords.ts)归一后，已知主题查询带 GIN 索引的标签数组。其他词对同一篇文章的文本做 NFKC、大小写和空白归一化后按字面查找，百分号和下划线无特殊含义。列表的 `keyword` 可与 `type`、来源、搜索词和转载折叠组合。详情与列表都只展示当前公开版本。

网页直接展示主题。REST 的 `GET /api/publications` 和 `GET /api/publications/{id}` 默认沿用原有的严格 JSON 格式。客户端发送 `Accept: application/vnd.life-ustc.publications+json` 后，每篇文章多一个 `topics` 字符串数组。尚未处理或未命中主题时返回空数组。两种格式都能用 `keyword` 筛选列表，实际分类均由 `publicationType` 表示。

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
3. 在日志里查看 `publication-analysis` 的处理量和错误。完整扫描没有待处理项时，在 `PUBLIC_CACHE` 保存一天的完成标记，键为 `publication-analysis:complete:v<版本号>`。标记过期后自动复查。修正规则时沿用相同流程，以更高的分析版本重新计算。

需要核对进度时，可用具有相应读取权限的连接统计待处理的当前修订。下例针对版本 1。

```sql
SELECT count(*) AS pending
FROM "Publication" p
JOIN "PublicationRevision" r ON r.id = p."currentRevisionId"
LEFT JOIN "PublicationAnalysis" a ON a."revisionId" = r.id
WHERE p."deletedAt" IS NULL AND NOT r."isTombstone"
  AND p."publicationType" IN ('news', 'notice')
  AND r."publicationType" IN ('news', 'notice')
  AND coalesce(a.version, 0) < 1;
```
