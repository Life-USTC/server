# 文章分类与关键词

## 来源类型与主题

新闻和通知沿用采集端当前修订的类型。[主题提取](../../src/features/publications/server/publication-analysis.ts)只负责索引标题、摘要与正文开头。摘要和正文各取前 600 个 UTF-16 代码单元，去掉截断的代理项和已知站点简介。文本按 NFKC、大小写和空白归一化。

[主题及别名](../../src/features/publications/lib/notice-topics.ts)按字面匹配，允许一篇文章命中多个主题。提到某个词不一定表示文章以它为主题。订阅只匹配通知，已知主题查询带 GIN 索引的标签数组，其他词按完整短语查找，百分号和下划线无特殊含义。列表的 `keyword` 可与类型、来源、搜索词和转载折叠组合。

网页直接展示主题。REST 的 `GET /api/publications` 和 `GET /api/publications/{id}` 默认沿用原有的严格 JSON 格式。客户端发送 `Accept: application/vnd.life-ustc.publications+json` 后，每篇文章多一个 `topics` 字符串数组。尚未处理或未命中主题时返回空数组。两种格式都能用 `keyword` 筛选列表，实际分类均由 `publicationType` 表示。

## 混合搜索

新闻页和全站搜索共用[问题解析](../../src/features/publications/lib/publication-query.ts)和[排序](../../src/features/publications/server/publication-public-read-service.ts)。关键词检索保留日期、类型、校区等结构化条件。中文问句用 Intl.Segmenter 在词边界识别疑问词和连接词，保留连续的内容词。没有按具体事件改写问句的分支。

短中文查询在 PostgreSQL 检索的同时用[原始查询](../../src/features/publications/server/publication-embeddings.ts)查找相关修订。跳过仅指定类别、带关键词筛选、网址、数字、模式以及部分排除或未来时间表达。推理不附带用户信息或订阅。缺少绑定、服务失败或两步合计超过 4 秒时只用关键词结果。

数据库按当前修订、可见性、来源和用户筛选复核候选。词法候选超过 1,000 条时在最终 SQL 中重新检索全集，避免把大量编号传给 Worker。两路各自从第一名开始，向量候选经过筛选后保留原名次。每篇文章的基础分为各路 `1 / (60 + 名次)` 之和。仅命中向量的文章按相似度加权。系数在 0.55 到 0.65 之间从 0 线性升至 0.8，此后保持 0.8，避免刚过门槛的弱匹配仅凭发布日期排到前面。两路都命中的文章保留完整分数。按文章去重后再折叠转载、计数和分页。关键词和问句的向量可以不同，结果无需相同。

没有指定时间范围的纯中文检索按上海发布日期调整排序。混合检索将融合分乘以 `0.15 + 0.85 × 150 / (150 + 已发布天数)`。当天系数为 1，150 天后为 0.575。缺少发布日期或日期在未来时只取下限 0.15。单独使用关键词检索时，将最低一档移到零分后应用相同系数。这样旧资料仍可查到，重新抓取也不会把旧文章排到最前。时间权重只反映发布日期，不能判断岗位是否招满或申请是否截止。

「最近」「近7天」「去年」等已识别的时间范围直接限制两路候选，不再额外衰减。「最近实习」和「最近哪里可以找实习」都限定近 30 个上海自然日。对于问句或时间筛选中的单个双字中文主题，若没有对应的已知标签或活动，关键词检索要求标题命中，以减少摘要中横跨两个词的误匹配。限定时间时向量结果也需满足该条件。直接搜索「实习」仍可查摘要。仅按类别浏览和关键词订阅不受此排序调整影响。

每十分钟运行一次 `publication-embeddings`，优先处理编号较新的当前公开修订。每轮最多 64 批，每批最多 32 篇，90 秒后不再开始新批次。BGE-M3 读取标题前 160 字和正文前 320 字，缺少正文时使用摘要。Vectorize 索引 `life-ustc-publications-bge-m3-v1` 使用 1024 维余弦相似度，只保存修订编号和向量。收到写入回执后才设置 `PublicationAnalysis.embeddingVersion` 为 1。回执表示已排队，索引可见性会有延迟。写入失败时下一轮按相同编号重试。更换模型时要同步切换独立索引、进度条件和部分索引。

查询时设置 `returnValues: true` 启用 [Vectorize 高精度评分](https://developers.cloudflare.com/vectorize/best-practices/query-vectors/)，避免近似分数偏低导致漏查。只取前 50 个候选中相似度至少为 0.55 的修订编号，在数据库按当前修订、可见性和读者筛选条件复核，再折叠转载和分页。旧修订向量可能留在索引中，不能直接作为结果展示。检索不会触发订阅推送，也不会重新分类或生成摘要。

## 更新与恢复

1. 先部署[表和权限](../../prisma/migrations/20261220145000_publication_topics/migration.sql)，再部署 Worker。新修订在采集事务内分析。采集原始类型保留在 `PublicationRevision`，对外展示的类型位于 `Publication`。按修订存放的 `PublicationAnalysis` 保存版本、主题与匹配文本。匹配范围或主题规则变更时递增 `PUBLICATION_ANALYSIS_VERSION`。
2. [历史处理](../../src/features/publications/server/publication-backfill.ts)随每十分钟的定时任务运行。先找出至多 4,800 对文章和修订编号，按每页 400 条分批读取标题、摘要与正文开头。每次至多 12 页，超过 20 秒不再启动下一页。每页独立提交。读取时复查修订是否仍然公开、有效且需要分析，写入时再次检查当前修订和分析版本。两次查询之间撤下或更新的文章会从本页跳过，续查位置仍取本页最后一个候选的文章编号。失败后下次根据缺失或过期的分析继续，不改变采集时间、修订哈希或事件队列。
3. 在日志里查看 `publication-analysis` 的处理量和错误。任务按发布记录 ID 降序处理。满页结束时，在 `PUBLIC_CACHE` 的 `publication-analysis:complete:v<版本号>` 键中保存一小时的续查位置 `{"before":"…"}`。位置丢失或过期时，从头检查。续查区间为空时，在同一轮预算内从头复查。末页不足 400 条时清除旧位置，下一轮从头复查。只有全库检查没有待处理项时，才将这个键设为 `true`，一天后自动复查。修正规则时沿用相同流程，以更高的分析版本重新计算。
4. 在 `database_operation_v1` 中按 `publications.analysis_sweep`（筛选候选编号，含从续查位置开始的查询）、`publications.analysis_seek`（按修订编号读取一页内容）和 `publications.analysis_apply`（主题提取与批量写入）区分耗时与失败阶段。候选查询通常每轮一次，续查区间为空时可能再查一次。每页最多记录一次内容查询和一次写入。耗时由 Worker 观测，包含等待连接和锁的时间。

版本 6 按当前修订恢复原类型并更新主题，保留已有向量进度。以下查询统计待处理的当前修订。

```sql
SELECT count(*) FROM "Publication" p
JOIN "PublicationRevision" r ON r.id = p."currentRevisionId"
LEFT JOIN "PublicationAnalysis" a ON a."revisionId" = r.id
WHERE p."deletedAt" IS NULL AND NOT r."isTombstone"
  AND p."publicationType" IN ('news', 'notice')
  AND r."publicationType" IN ('news', 'notice')
  AND coalesce(a.version, 0) < 6;
```
