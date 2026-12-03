# Model UI reference

Open [the interactive reference](model-ui.html) directly in a browser. It uses
synthetic examples and makes no network requests or business writes. This is a
visual reference, not a new product screen or proof of production acceptance.
The [desktop comparison](model-ui-desktop.png) and [mobile homework form](model-ui-homework-mobile.png)
were rendered in Chromium with a local CJK font for review; the font is not a
repository dependency.

The existing [UI policy](../policies/ui.yaml), [permission policy](../policies/permission-ui.yaml)
and feature field declarations remain the requirement owners. This reference
makes their composition visible instead of introducing another field registry.

| Model    | Identity                                                                                     | Supporting context                                                        | Task state and action                                                                                               |
| -------- | -------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------- |
| Course   | Dominant localized name and subtitle, followed by the plain monospace course code            | Secondary localized name where applicable, education level and category   | Browse its offerings; a course is not itself a semester subscription                                                |
| Section  | Course name, then teachers; keep the same order in cards, subscription selection and details | Section code in plain monospace, semester, campus, credits when available | Subscription state is separate from identity; subscribe to this specific offering                                   |
| Homework | Homework title                                                                               | Linked section context, tags and other published facts                    | Absolute due date/time and own completion state remain visible across entry points; relative urgency is subordinate |

The compact rows and detail headers use the same identity fragment. The
reference's course detail offerings keep the section identity used in discovery
and subscription confirmation, including its course name. A section code never
replaces the title. Existing semester-grouped history behavior remains owned by
the feature policy rather than this illustrative offering card.

Academic detail pages follow the single-column composition in the [academic navigation PRD](academic-navigation.md). Long names
wrap in cards and headers. A table may truncate only with its existing complete
text interaction. Internal row IDs and JW retrieval IDs do not become UI labels.

Subscription confirmation keeps the selected section's name, teachers, code and
semester together above the disclaimer. Anonymous users can browse the same
public identity and sign in with a return destination. Signed-in users see their
own subscription state. Read-only users receive a visible reason beside the
disabled write action; no state-specific variant changes the identity order.

Homework creation uses one field composition in workspace and section entry:
section context → title → due date/time → description → major/team flags →
optional publication/submission-open times. A section entry fixes the context;
a workspace entry selects it. Both show the chosen section before editable
fields. Writing guidance stays collapsed, flags stay outside optional time
settings, and the same available shortcut carries the same meaning. Missing
schedule data must not be replaced with invented next-class shortcuts.

Homework details retain one scroll viewport, a visible title and reachable
completion/edit actions. The same authorized user must not lose completion,
editing or history access just by entering through workspace instead of a
section. Anonymous/read-only views must not label another user's completion as
their own. Actual permission checks remain server-owned.

For review, compare the same entity and viewer at 390, 768, 1024 and 1440 CSS
pixels, then inspect a long localized title, missing teacher, signed-out state
and read-only state. Open the subscription and homework flows from both entry
points. Check text boundaries, scrolling, keyboard focus and back navigation by
using them; screenshots support this review but do not establish persistence,
permissions, native behavior or a real production authorization flow.

## 服务端页面与左侧导航

全站使用同一套侧栏行。列表保留同级目的地，详情按路由目录展示当前对象和可访问的子页。页面存在可独立访问的子页时使用子页链接；正文中的短段落留在同一阅读页。公开页面的侧栏从当前页面已有的公开数据生成，个人操作放在正文或工作台。

| 页面                   | 侧栏服务的任务                                                     | 正文服务的任务                                     |
| ---------------------- | ------------------------------------------------------------------ | -------------------------------------------------- |
| 班级详情               | 当前班级简介、日程、作业                                           | 上课安排、考试、订阅、创建作业                     |
| 课程、教师详情         | 切换当前对象的介绍、开班历史和讨论等已有子页                       | 身份信息、开班记录和内容                           |
| 第二课堂活动详情       | 活动列表下显示当前活动，日历与主办方目录为同级入口                 | 确认时间地点、打开主办方、阅读活动说明、报名和订阅 |
| 第二课堂组织详情       | 主办方目录下显示当前主办方                                         | 阅读组织信息、浏览其活动、关注组织                 |
| 新闻详情               | 新闻列表下显示当前文章及来源目录                                   | 查看来源的其他文章、阅读正文，文末打开原文         |
| 校园工具、工作台及设置 | 多页工具显示同级任务；单页工具沿用上级目录；个人入口按当前身份呈现 | 查询、筛选、编辑和确认操作                         |

新闻来源链接使用收录来源 ID。标题过长时换行，班级摘要第二行可显示学期和教师。

界面西文与数字使用 IBM Plex Sans，中文回退到思源黑体，课程号与代码使用 IBM Plex Mono。开课详情的学期、教师和课程号按文字基线对齐，图标独立居中，窄屏允许整项换行。
