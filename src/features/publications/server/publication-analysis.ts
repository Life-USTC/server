import { parseDateInput } from "@/lib/time/parse-date-input";
import { formatShanghaiDate } from "@/lib/time/shanghai-format";
import {
  type NoticeTopic,
  normalizeNoticeText,
  noticeTopics,
} from "../lib/notice-topics";
import { parsePublicationDateInput } from "../lib/publication-date";
import {
  articleText,
  NEWS_THRESHOLD,
  NOTICE_THRESHOLD,
  noticeFeatures,
} from "./notice-features";
import weights from "./notice-weights.json";

// Increment for either a vocabulary or a model change.
export const PUBLICATION_ANALYSIS_VERSION = 5;

const signals: Record<NoticeTopic, RegExp> = {
  校车: /校车(?!辆|位|库|牌|道|队(?:院内|室外|办公|旧址))|(?<!末|客运)班车|通勤车|校园巴士(?!广场)|校区间巴士|摆渡车/u,
  东校区: /东校区|(?<!华|京|山|广|浦|江|海|皖|城|园)东区(?!域|分公司)/u,
  高新校区: /高新校区|高新园区|高新区(?:图书馆|班车|校车|校区)/u,
  // Require an address or the start of a heading for a cohort. In
  // 中科大一学生 the 大 belongs to the institution's name.
  本科生:
    /本科生(?!院)|本科(?:班|新生|老生|毕业生|在校生|学生)|本专科生|本研学生|(?:^|@|面向|针对|欢迎|各位|招收|全体|仅限|请|\d{2}级)(?:[在我本全]校)?大[一二三四](?:[、,和及]大[一二三四]){0,3}(?:同学|学生|新生|年级)/u,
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
  publishedAt?: Date | string | null;
  publicationType: "news" | "notice" | "other";
};

function isEventInvitation(title: string) {
  if (
    !title.includes("邀请函") ||
    /回顾|纪实|侧记|报道|如何|撰写|模板|范文/u.test(title)
  )
    return false;
  // A direct address can say “您收到一封邀请函，请查收”. A report
  // that someone received an invitation is not itself an invitation.
  if (
    /[你您]有一[份封].{0,40}邀请函|邀请函(?:已送达|(?:到了)?(?:,?请.{0,3}|亟?待)[查签]收)/u.test(
      title,
    )
  )
    return true;
  if (/收到|接到|获(?!奖)|(?<!向你|向您)发出/u.test(title)) return false;
  return (
    /^(?:邀请函[|:]|【邀请函】)/u.test(title) ||
    (/邀请函(?:$|[!(。】|]|来啦|吧$)/u.test(title) &&
      /会|活动|开放日|毕业|典礼|论坛|讲[座堂坛]|校庆|校友|双选|周邀请函|[比球竞大参]赛|[夏冬]令营|沙龙|展览|画展/u.test(
        title,
      ))
  );
}

function isInstructionTitle(title: string) {
  if (/发布会|回顾|纪实|举行|举办了|召开|落幕/u.test(title)) return false;
  // End of a heading or the start of a subtitle. General advice can also
  // end with 注意事项, so require a procedure or deadline for that phrase.
  const heading =
    /(?:须知|注意事项|报到指南|[寒暑]假生活指南|申请指南|申报指南|申请材料及说明)(?:$|[(!:,|。]|来啦)/u.exec(
      title,
    );
  if (heading)
    return (
      !heading[0].startsWith("注意事项") ||
      /近期|考试|报考|面试|笔试|报名|军训|报到|入学|选课|申请|申报|填报|邮寄|转接/u.test(
        title.slice(0, heading.index),
      )
    );
  return /奖评选启动(?:$|[-(])|欢迎.{0,12}申请.{0,12}奖助?学金$/u.test(title);
}

function isEventPreview(title: string) {
  if (
    !/预告|一周活动抢先知/u.test(title) ||
    /预告[片篇]|回放|回顾|纪实|侧记|报道|落幕|结束|闭幕|已截止|模板|范文|如何撰写|怎么写/u.test(
      title,
    )
  )
    return false;
  // “精彩预告” alone gives no event. 政策解读 can be the subject of a talk.
  return /活动|讲座|讲[堂坛]|论坛|会议|学术报告|直播|音乐会|演出|展览|分享会|见面会|宣讲会/u.test(
    title,
  );
}

function isOpenCall(title: string, text: string) {
  if (
    /回顾|模板|撰写|解读|纪实|侧记|报道|获奖|揭晓|圆满|落幕|结束|闭幕|已截止|公布招生办法/u.test(
      title,
    )
  )
    return false;
  return (
    (/(?:招聘启事|征集令)(?:$|[!:,|。()【】—-])/u.test(title) &&
      !/发布了|发布会|范文|写作|如何|怎么写|回放/u.test(title)) ||
    /(?:活动|讲座|讲堂|典礼|聚会|[午晚]餐会|论坛|开放日)[”」』】]?明日(?:开启|开幕|开始|举办|举行)/u.test(
      title,
    ) ||
    /征稿(?:启事|函|(?:正式|火热|即将)?(?:开启|开始|启动|截止|进行中))/u.test(
      title,
    ) ||
    (/(?:推免|推荐免试|招生).{0,20}办法$/u.test(title) &&
      /申请条件|申请材料|报名条件|申请程序|报名方式/u.test(text))
  );
}

function withoutAddresses(text: string) {
  return text.replace(
    /(?:联系地址|通讯地址|办公地点|办公地址|单位地址|来信地址|邮寄地址)\s*[:：][^\n。；;]*/gu,
    "",
  );
}

// Replay the decision as of publication, even years later.
function isOnOrAfterPublication(
  { publishedAt }: Article,
  year: string | undefined,
  month: string,
  day: string,
) {
  if (!publishedAt) return false;
  const stamp =
    publishedAt instanceof Date
      ? publishedAt
      : parsePublicationDateInput(publishedAt);
  if (!stamp) return false;
  const published = formatShanghaiDate(stamp);
  const event = [
    year || published.slice(0, 4),
    month.padStart(2, "0"),
    day.padStart(2, "0"),
  ].join("-");
  return event >= published && !!parseDateInput(event);
}

function isRecruitingSession(article: Article, title: string, text: string) {
  if (
    !/招聘会|双选会|宣讲会|实习岗位(?:供需)?对接会/u.test(title) ||
    /如何|攻略|经验分享|回顾|纪实|侧记|报道|总结|落幕|结束|举行|举办了|召开|收官/u.test(
      title,
    )
  )
    return false;
  if (/实习岗位(?:供需)?对接会/u.test(title)) {
    // A dated report can say “5月1日学院举办…”. Require an invitation.
    // A stale date takes precedence over a reused invitation in the summary.
    const date = /(?:(\d{4})年)?(\d{1,2})月(\d{1,2})日/u.exec(title);
    if (date && !isOnOrAfterPublication(article, date[1], date[2], date[3]))
      return false;
    return (
      (date !== null && title.startsWith("就在")) ||
      /对接会(?:来啦|即将开启)/u.test(`${title}\n${text}`)
    );
  }
  // Some job fairs only publish a headline, e.g. 【11月11日下午3点】.
  const schedule =
    /^(?:【|\[)?(?:(\d{4})年)?(\d{1,2})月(\d{1,2})日(?:上午|下午|中午|晚上|晚|早)?(?:[01]?\d|2[0-3])(?:点(?:半|[0-5]?\d分?)?|:[0-5]\d)(?=[】\],、|!])/u.exec(
      title,
    );
  if (!schedule) return false;
  const [, year, month, day] = schedule;
  return isOnOrAfterPublication(article, year, month, day);
}

function isScheduledEvent(article: Article, title: string, lead: string) {
  if (
    !article.publishedAt ||
    (!lead.includes("时间") && !/\btime:/iu.test(lead))
  )
    return false;
  // Some sources reuse a previous speaker's abstract. Pair both fields
  // within the body, falling back to the summary only for a missing body.
  const text = withoutAddresses(
    articleText({ ...article, summary: null }).text.trim() || lead,
  );
  const schedule =
    /(报告时间|讲座时间|活动时间|\btime:)[\s:】-]*(?:(\d{4})[年./-]\s*)?(\d{1,2})\s*([月./-])\s*(\d{1,2})(?!\d)/iu.exec(
      text,
    );
  if (!schedule) return false;
  const [, kind, year, month, separator, day] = schedule;
  if (!year && separator !== "月") return false;
  // Generic Time and Room fields need evidence of a talk.
  const english = kind.endsWith(":");
  if (
    english &&
    !/\bspeaker:\s*\S/iu.test(text) &&
    !(
      /\btitle:\s*\S/iu.test(text) &&
      (/报告|讲座|研讨班/u.test(title) || /\babstract:/iu.test(text))
    )
  )
    return false;
  const location = english ? /\broom:/iu : kind.replace("时间", "地点");
  const venue = text.split(location, 2)[1]?.replace(/^[\s:】-]+/u, "");
  if (
    !venue ||
    !/^[\p{L}\d]{2}/u.test(venue) ||
    /^(?:待定|另行|待通知|未定|TBD|报告人|报告时间|活动时间|讲座时间|主持人|主办)/iu.test(
      venue,
    )
  )
    return false;
  if (
    kind === "活动时间" &&
    !/拟举办|将举办|将于|定于|诚邀|欢迎|报名|邀请|预告|招募|等你|邀你|不见不散|参加方式|参与方式/u.test(
      `${title}\n${text}`,
    )
  )
    return false;
  if (
    /总结|回放|回顾|纪实|侧记|纪要|报道|举行|举办了|成功举办|圆满|落幕|召开|揭晓|获奖|收官|闭幕|模板|撰写/u.test(
      title,
    ) ||
    /举办了|举行了|召开了|圆满(?:落幕|结束)|成功举办/u.test(text)
  )
    return false;
  return isOnOrAfterPublication(article, year, month, day);
}

function classify(article: Article, title: string, text: string) {
  // A weekly round-up may itself quote several actionable headlines.
  if (/一周要闻|新闻集锦|一周新闻/u.test(title)) return "news";
  if (
    /圆满(?:结束|完成|落幕)|成功举办|顺利举行|活动回顾/u.test(title) &&
    !/通知|公示|公告|征集/u.test(title)
  )
    return "news";
  // Protect explicit calls to action, even in a WeChat post with no body.
  if (
    (isEventInvitation(title) ||
      isInstructionTitle(title) ||
      isEventPreview(title) ||
      isOpenCall(title, text) ||
      isRecruitingSession(article, title, text) ||
      isScheduledEvent(article, title, text) ||
      /通知(?!书|荣获)|通告|公示|公告|招生简章|时刻表|值班表|开放安排/u.test(
        title,
      ) ||
      /报名(?:即将|正式|火热)?(?:入口|通道|截止|开放|开始|开启|启动|进行中|[|:!])|(?:开始|开放|火热|欢迎|快来)报名/u.test(
        title,
      ) ||
      /(?:报名|招募|征集|申报)(?:进行时|倒计时)|成果申报(?:及|$)/u.test(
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
  return article.publicationType;
}

function mentionsCampusService(topic: "校车" | "住宿", lead: string) {
  // A benefits list and transport to the event can occur in the same post.
  // Keep the literal text intact for readers following a custom phrase.
  return lead.split(/[。;!?\n]/u).some((part) => {
    if (!signals[topic].test(part)) return false;
    if (topic === "校车") {
      if (
        /校车|校园班车|校园巴士|校区间巴士|(?:学校|校方|校区|参会学生)[^,、]{0,12}(?:班车|摆渡车|通勤车)/u.test(
          part,
        )
      )
        return true;
      if (
        /(?:上下班(?:均)?有|免费|员工|公司(?:提供)?|通勤|接送)(?:班车|通勤车)|班车接送/u.test(
          part,
        )
      )
        return false;
    } else {
      if (
        /学生宿舍|校内宿舍|(?:学校|校方|校内|参会学生)[^,、]{0,12}住宿/u.test(
          part,
        )
      )
        return true;
      if (
        /(?:员工|职工|单身|免费|低价|公寓式)宿舍|(?:免费|提供|包)住宿|住宿补/u.test(
          part,
        )
      )
        return false;
    }
    return !/福利|薪酬|薪资|[五六]险|员工[餐宿公]|餐补|带薪|年金/u.test(part);
  });
}

function relevantMention(topic: NoticeTopic, title: string, lead: string) {
  if (!signals[topic].test(lead)) return false;
  if (topic.endsWith("校区") && isEventPreview(title)) {
    // A preview may praise a previous session at another campus. Remove
    // just its venue, preserving a new appearance of the same campus.
    const current = lead.replace(
      /(?:在|于)[^。,;!?\n]{0,12}(?:校区|园区|东区|西区)(?:举办|举行|开展)的(?=[^。,;!?\n]{0,48}(?:受到|广受|引起|获得).{0,8}(?:关注|好评|欢迎|反响))/gu,
      "。",
    );
    return signals[topic].test(current);
  }
  if (
    (topic === "校车" || topic === "住宿") &&
    /招聘|宣讲会|就业宣讲|校招|春招|秋招|双选会/u.test(title)
  )
    return mentionsCampusService(topic, lead);
  if (topic === "奖学金") {
    // The title may use the short name (院长奖评选) and the eligibility
    // clause the full name (曾获院长奖学金). These describe the same award.
    const name = title.match(
      /(\p{Script=Han}{2}奖)(?:评选|初选|申报|申请|评审)/u,
    )?.[1];
    if (name && lead.includes(`${name}学金`)) return true;
    // Past awards can be credentials for an unrelated application. Remove
    // only that mention, keeping independent calls and literal keyword text.
    // Keep calls such as “曾获校级荣誉者可申请奖学金”.
    const omitCredential = (phrase: string) =>
      /申请|申报|评选/u.test(phrase) ? phrase : "。";
    const context = lead
      .replace(
        /(?:曾经?|以往|上次)(?:多次)?(?:荣获|获(?:得|评)?)[^。,;!?\n]{0,14}?(?:奖助?学金|郭奖)|奖助?学金(?:的)?获奖(?:情况|记录|经历)/gu,
        omitCredential,
      )
      .replace(
        /(?:荣获|获得|获评)[^。,;!?\n]{0,14}?(?:奖助?学金|郭奖)[^。,;!?\n]{0,40}?(?:者|同学|学生)优先/gu,
        omitCredential,
      );
    return /(?:申报|申请|评选|评审|遴选|初评|发放|推荐|获评|获得|荣获|公示|颁发|颁奖)[^。；;\n]{0,28}(?:奖助?学金|郭奖)|(?:奖助?学金|郭奖|国奖)[^。；;\n]{0,22}(?:申报|申请|评选|评审|遴选|初评|发放|推荐|公示|名单|名额|获奖者|颁奖|评定|候选人)/u.test(
      context,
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
  const lead = withoutAddresses(text);
  for (const topic of noticeTopics) {
    if (
      signals[topic].test(title) ||
      (topic === "高新校区" && title.includes("高新专场")) ||
      relevantMention(topic, title, lead)
    )
      topics.push(topic);
  }
  const effective = classify(article, title, text);
  const keywordText = [article.title, ...lead.split("\n")]
    .map(normalizeNoticeText)
    .join("\n");
  return { publicationType: effective, topics, keywordText };
}
