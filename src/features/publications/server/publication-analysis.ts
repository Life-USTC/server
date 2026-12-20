import {
  type NoticeTopic,
  normalizeNoticeText,
  noticeTopics,
} from "../lib/notice-topics";
import {
  articleText,
  NEWS_THRESHOLD,
  NOTICE_THRESHOLD,
  noticeFeatures,
} from "./notice-features";
import weights from "./notice-weights.json";

// Increment for either a vocabulary or a model change.
export const PUBLICATION_ANALYSIS_VERSION = 1;

const signals: Record<NoticeTopic, RegExp> = {
  校车: /校车(?!辆|位|库|牌|道|队(?:院内|室外|办公|旧址))|(?<!末|客运)班车|通勤车|校园巴士(?!广场)|校区间巴士|摆渡车/u,
  东校区: /东校区|(?<!华|京|山|广|浦|江|海|皖|城|园)东区(?!域|分公司)/u,
  高新校区: /高新校区|高新园区|高新区(?:图书馆|班车|校车|校区)/u,
  本科生:
    /本科生(?!院)|本科(?:班|新生|老生|毕业生|在校生|学生)|本专科生|本研学生/u,
  奖学金: /奖助?学金|郭奖|国家励志奖|国奖评选/u,
  西校区: /西校区|(?<!山|陕|广|江|城|园)西区(?!域|分公司)/u,
  中校区: /中校区|科大中区|中区(?:教学楼|图书馆|食堂|宿舍|操场)/u,
  南校区: /南校区|科大南区|南区(?:教学楼|图书馆|食堂|宿舍|操场)/u,
  北校区: /北校区|科大北区|北区(?:教学楼|图书馆|食堂|宿舍|操场)/u,
  太湖路校区: /太湖路(?:校区|园区)/u,
  研究生: /研究生(?!学?院)|硕士生|博士生|硕博生|本研学生/u,
  助学金: /助学金|助学补助/u,
  选课: /选课|补选课程|退课/u,
  考试: /考试|考场|补考|准考证/u,
  推免: /推荐免试|推免|保研/u,
  图书馆: /图书馆|图书借阅|阅览室/u,
  住宿: /住宿|宿舍|学生公寓|调宿|退宿/u,
  校园网: /校园网(?!站)|校园无线网|校园宽带/u,
  医保: /医保|医疗保险/u,
  停水: /停水|暂停供水|供水中断/u,
  停电: /停电|暂停供电|供电中断/u,
};

export type Article = {
  sourceId: string;
  title: string;
  summary?: string | null;
  bodyText?: string | null;
  publicationType: "news" | "notice" | "other";
};

function classify(title: string, text: string, original: "notice" | "news") {
  // A weekly round-up may itself quote several actionable headlines.
  if (/一周要闻|新闻集锦|一周新闻/u.test(title)) return "news";
  if (
    /圆满(?:结束|完成|落幕)|成功举办|顺利举行|活动回顾/u.test(title) &&
    !/通知|公示|公告|征集/u.test(title)
  )
    return "news";
  // Protect explicit calls to action, even in a WeChat post with no body.
  if (
    (/通知(?!书|荣获)|通告|公示|公告|招生简章|时刻表|值班表|开放安排/u.test(
      title,
    ) ||
      /报名(?:即将|正式)?(?:入口|通道|截止|开放|开始|开启|启动|[|:!])|(?:开始|开放|火热)报名/u.test(
        title,
      ) ||
      /开放申请|岗位申请|申请.{0,10}流程(?:说明|图)|招募令|等你来参加/u.test(
        title,
      )) &&
    !/新闻发布会|召开了|顺利举行|圆满|颁奖典礼举行/u.test(title)
  )
    return "notice";
  const features = noticeFeatures(title, text);
  const logOdds = features.reduce((sum, key) => sum + weights[key], 0);
  const probability = 1 / (1 + Math.exp(-logOdds));
  if (probability >= NOTICE_THRESHOLD) return "notice";
  // An existing notice needs evidence of reportage to move out of that feed.
  if (
    probability <= NEWS_THRESHOLD &&
    (features.includes("result") ||
      (features.includes("retrospective") && features.includes("reporting")) ||
      /召开|举行|举办了|来访|荣获|获佳绩|揭示|取得.{0,8}进展|回顾|专访/u.test(
        title,
      )) &&
    !/须知|提示|实施办法|申请|公示|报名|招募|招收|申报|安排|简章|将于|预告|征集|会议表|预警|谨防|讣告/u.test(
      title,
    )
  )
    return "news";
  if (
    !features.some((name) =>
      ["success", "award", "retrospective", "reporting", "meeting"].includes(
        name,
      ),
    ) &&
    (/(?:校车|班车).{0,15}(?:改道|调整|增开|试运行|停运|时间)|(?:增开|暂停|调整|加开|新增).{0,10}[班校]车/u.test(
      title,
    ) ||
      /(?:招募|征集|报名)(?:中(?!国)|启事|啦|!|(?:即将|正式)?(?:启动|开启|开始|截止)|$)|奖助?学金.{0,12}(?:评选|申请|申报|初评|名单)/u.test(
        title,
      ) ||
      /(?:临时|计划|明日|今晚).{0,6}(?:停水|停电|闭馆|封路)|(?:延长|调整).{0,12}开放时间|考试.{0,8}相关事宜|(?:本周|明日|今天).{0,16}停课/u.test(
        title,
      ))
  )
    return "notice";
  return original;
}

// A CV or funding acknowledgement can mention a scholarship in an unrelated
// notice. In the lead, look for an application, award or payment in context.
function relevantMention(topic: NoticeTopic, title: string, lead: string) {
  if (!signals[topic].test(lead)) return false;
  if (topic === "校车" && /招聘|宣讲会|校招|春招|秋招/u.test(title)) {
    // Employer benefits in job listings often include an employee shuttle.
    return signals[topic].test(
      lead.replace(/(?:上下班(?:均)?有|免费|员工|通勤|接送)班车/gu, ""),
    );
  }
  if (topic === "奖学金") {
    return /(?:申报|申请|评选|评审|遴选|初评|发放|推荐|获评|获得|荣获|公示|颁发|颁奖)[^。；;\n]{0,28}(?:奖助?学金|郭奖)|(?:奖助?学金|郭奖|国奖)[^。；;\n]{0,22}(?:申报|申请|评选|评审|遴选|初评|发放|推荐|公示|名单|名额|获奖者|颁奖|评定|候选人)/u.test(
      lead,
    );
  }
  if (topic === "本科生" || topic === "研究生") {
    // Avoid mistaking a host organization or a biographical detail for the audience.
    return signals[topic].test(
      lead.replace(
        /(?:本科生|研究生)(?:第[一二三四五六七八九十\d]+)?(?:党支部|团支部|学生会|会主办|会承办|培养|教育经历|算力平台)|本科生及研究生培养|(?:指导|培养)(?:本科生|研究生)/gu,
        "",
      ),
    );
  }
  return true;
}

export function analyzePublication(article: Article) {
  const topics: NoticeTopic[] = [];
  const { publicationType } = article;
  if (publicationType === "other")
    return { publicationType, topics, keywordText: "" };

  const { title, text } = articleText(article);
  // Ignore addresses in signature blocks. A venue in the instructions counts.
  const lead = text.replace(
    /(?:联系地址|通讯地址|办公地点|办公地址|单位地址|来信地址|邮寄地址)\s*[:：][^\n。；;]*/gu,
    "",
  );
  for (const topic of noticeTopics) {
    if (signals[topic].test(title) || relevantMention(topic, title, lead))
      topics.push(topic);
  }
  const effective = classify(title, text, publicationType);
  const keywordText = [article.title, ...lead.split("\n")]
    .map(normalizeNoticeText)
    .join("\n");
  return { publicationType: effective, topics, keywordText };
}
