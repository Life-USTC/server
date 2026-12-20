import { siteDescriptions } from "./publication-site-descriptions";

export const NOTICE_THRESHOLD = 0.85;
export const NEWS_THRESHOLD = 0.05;

// Binary language features shared by the offline trainer and the Worker.
// Neither source IDs nor section names are inputs to inference.
const headline = {
  about: /关于|有关事项/u,
  notice: /通知(?!书)|通告|公告|公示/u,
  registration: /报名|招募|招新|征集|征稿|招标|招聘|应聘|竞聘|竞选/u,
  apply: /申报|申请|遴选|选拔|评选|推荐人选|评审|初评/u,
  lists: /名单|拟录取|候选人|资格审查|审核结果|考核结果/u,
  deadline: /截止|延期|延长|倒计时|补报|补选|提醒/u,
  schedule: /安排|时刻表|时间表|日程表|开放时间|开放时段|值班表/u,
  changes:
    /调整|临时|暂停|停[水电课运]|恢复|取消|封闭|施工|停用|限行|更改|变更/u,
  instructions:
    /须知|指南|指引|流程|操作说明|实施细则|实施办法|工作方案|注意事项|办事规程/u,
  admission: /招生|简章|复试|入学考试|推免|拟接收/u,
  study: /选课|补考|注册|缴费|答辩|体检|报到|准考证|考场/u,
  launch: /即将|启用|上线|启动|开始|开通|预告|等你来|速来|速看/u,
  office: /办理|领取|提交|填报|下载|发放|核对|采购|询价|招租|比选/u,
  schoolYear: /学年|学期|年度|寒假|暑假/u,
  meeting: /召开|举行|举办|开展|承办|举行了/u,
  success: /成功举办|顺利|圆满|完美收官|落下帷幕|圆满落幕|结束|开幕|闭幕/u,
  award: /荣获|获[得评奖批选]|摘得|斩获|入选|获佳绩|喜报|颁奖|表彰|捐赠/u,
  research: /突破|进展|揭示|实现|发表|发现|首次|团队|研究成果/u,
  visit: /来访|赴|走访|访问|出席|调研|交流会|座谈|参观|签约|作客|风采/u,
  coverage: /新闻|报道|记者|专访|纪实|回顾|侧记|专栏|专辑/u,
  agenda: /报告人|讲座|论坛|学术报告|研讨会|宣讲会/u,
  future: /将于|定于|拟于|诚邀|欢迎参加|即日起/u,
};
const lead = {
  request:
    /请[^\n。！？]{0,32}(?:于|在|将|各|及时|登录|联系|注意|携带|报名|提交|查看|按|下载|填写|参加|前往)/u,
  addressee:
    /各[^\n。！？]{0,17}(?:单位|学院|师生|同学|老师|部门|院系|班级|考生)[,，:：、\s]/u,
  official: /现将|特此|公示期|如有异议|通知如下|有关事项|根据.{0,30}要求/u,
  applications:
    /申请条件|报名|申报|招募|征集|招聘|招标|在线申请|缴费|办理流程/u,
  deadlineText: /截止|截至.{0,12}前|之前提交|逾期|时间为|请于|受理时间/u,
  details: /(?:时间|地点|方式|联系人|电话|对象|要求|地址|邮箱)[:：]/u,
  planned:
    /将于|定于|拟于|即将|即日起|自.{0,20}起(?:[，,]|正式|开始|施行|执行|开放|开通|开设)/u,
  retrospective:
    /近日|日前|近期|圆满|顺利|出席|参加了|举行了|开展了|举办了|召开了|参加本次|主持了/u,
  reporting: /记者|通讯员|报道|指出|表示|强调|致辞|讲授|带领|致以|仪式上/u,
  result: /荣获|成功举办|取得.{0,12}进展|研究成果|发表在|颁奖典礼|捐赠仪式/u,
};

type Feature = "bias" | keyof typeof headline | keyof typeof lead;
const titleFeatures = Object.keys(headline) as (keyof typeof headline)[];
const leadFeatures = Object.keys(lead) as (keyof typeof lead)[];
export const featureNames: Feature[] = [
  "bias",
  ...titleFeatures,
  ...leadFeatures,
];

// Keep the cost bounded for large documents. Preserve valid Unicode at the
// slice boundary, including when the next character is a surrogate pair.
function excerpt(value?: string | null) {
  return value?.slice(0, 600).replace(/[\uD800-\uDBFF]$/u, "");
}

export function articleText(article: {
  sourceId: string;
  title: string;
  summary?: string | null;
  bodyText?: string | null;
}) {
  const title = article.title.normalize("NFKC").replace(/\s+/gu, "");
  const summary = excerpt(article.summary)?.trim().replace(/\s+/gu, " ");
  const boilerplate =
    summary && siteDescriptions.get(article.sourceId)?.includes(summary);
  const text = [
    ...new Set([boilerplate ? undefined : summary, excerpt(article.bodyText)]),
  ]
    .filter(Boolean)
    .join("\n")
    .normalize("NFKC");
  return { title, text };
}

export function noticeFeatures(title: string, text: string) {
  const features: Feature[] = ["bias"];
  for (const name of titleFeatures)
    if (headline[name].test(title)) features.push(name);
  for (const name of leadFeatures)
    if (lead[name].test(text)) features.push(name);
  return features;
}
