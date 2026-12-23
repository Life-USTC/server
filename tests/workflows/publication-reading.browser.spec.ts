import { createHash, randomUUID } from "node:crypto";
import { expect, test } from "@playwright/test";

const digest = (data: Buffer | string) =>
  createHash("sha256").update(data).digest("hex");

test("read merged article tables and download named files from the body or attachment list", async ({
  page,
  request,
}) => {
  const run = randomUUID();
  const host = "article-reading.example";
  const origin = `https://${host}/${run}/`;
  const file = `${origin}资料.pdf?v=2&file=1`;
  const other = `${origin}资料.pdf?v=3&file=1`;
  const name = "哲学硕士研究生培养方案.pdf";
  const campus = `reading.ustc.edu.cn/${run}/plan.pdf`;
  const archive = `${origin}${digest(run)}.rar`;
  const archiveName = "案例参考.rar";
  const archiveAlias = `${origin}archive-mirror.rar`;
  const genericRar = `[Attachment.rar](${archive} "Attachment.rar")`;
  const zipUrl = `${origin}archive.zip`;
  const zipName = "毕业论文答辩材料.zip";
  const legacyFormLabel = "/userfiles/files/报名表.doc";
  const notes = `${origin}week_03.pdf`;
  const signup = `${origin}open_day?term=fall_26`;
  const rar = Buffer.from(`Rar!\x1a\x07\x00${run}`);
  const icon = `https://${host}/_ueditor/themes/default/images/icon_pdf.gif`;
  const zipIcon = `https://${host}/_ueditor/themes/default/images/icon_zip.gif`;
  const photo = `${origin}icon_pdf.gif`;
  const image = (url: string) => `![](/api/publications/images/${digest(url)})`;
  const unregisteredIcon = image(
    `https://${host}/editor/dialogs/attachment/fileTypeImages/icon_pdf.gif`,
  );
  const tuitionGuide = `${origin}guide/`;
  const applicationForm = `（${tuitionGuide}），提交《学费缓缴申请表》`;
  const applicationUrl = `${origin}apply/${digest(run)}`;
  const registration = [
    "| | | |",
    "|---|---|---|",
    "| 报名顺序 | 提交材料 | 地点 |",
    "| 等待确认 | |",
  ];
  const admissionsMail = "admissions@tuition.example";
  const mailLinks = [
    ["联系财务。", "mailto:billing@tuition.example", "%e3%80%82"],
    ["助学咨询", "mailto:help@tuition.example"],
    ["预填邮件", "mailto:help@tuition.example%E3%80%82?subject=tuition"],
    [
      "多收件人",
      "mailto:help@tuition.example,billing@tuition.example%E3%80%82",
    ],
    ["other@tuition.example", "mailto:help@tuition.example%E3%80%82"],
  ];
  const prices = [
    "报名费为US$2800（含住宿费），入台办理费为US$20。",
    "住宿费约$3400/学期, 保险费$941, 书本费约$60，食堂餐费$50/周。",
    "项目费用：申请费$45，学费$100/课程。",
    "资助额度：每人每年：$1000（以日元支付），总资助：$50/每人。",
    "申请费: $25（不可退）、住宿申请费: $1,200.50。",
    "应缴纳费用为$ 1,280,\u00a0其中包含项目培训/科研费$180。",
    "项目费用为$\u00a01,380，实验材料费$\u00a0180。",
    "$ 4500 (约为¥29，446)，包含项目费和住宿费，或$6000（约为¥39,261）。",
    "项目费用为$ 4650 美元，(约为¥31,806，以实时汇率为准), 其中包含项目注册费$2093。",
    "优惠学费本科生$7,213/人；研究生 $8,792/人。",
    "学费$7900 (含不可退还押金$3000)、实习费$2900（可选）。",
    "课程费用：$2350（120学时）、$1175（60学时）。",
    "晚餐费用：大人$10，老人(65岁以上)及小孩(10岁以下)$5．",
    "捐款方案为每人承诺捐款$100，实际捐款额承诺不会高于$100。",
    "国际长途电话费从1993年的$2.20/min到2004年的$0.05/min。",
  ];
  const termPrices = "学费：$8200/学期、$16,200/两学期、$24,000/三学期";
  const groupPrices = "学员 $20，非学员 $25，含材料费。";
  const donationPrices = [
    "学生: $5, $10, $15",
    "工程/学术: $50, $100, $150",
    "金融/法律: $200-$500",
  ];
  const feesWithMath = "另有申请费$15，学费$90";
  const escapedPrices = "申请费$120，学费$20";
  const priceLink = `${origin}costs?q=$20#details`;
  const wwwHost = "www.recruitment.example";
  const wwwNotice = `考试网（${wwwHost}）进行网上报名，按提示提交材料。`;
  const uppercaseWww = "WWW.REGISTRATION.EXAMPLE";
  const authoredWwwLabel = "www.editor.example）原始标题";
  const wwwPath = "www.files.example/通知（上）附件";
  const wwwQuery = "www.forms.example/?name=报名）继续";
  const markdown = [
    "| | |",
    "|---|---|",
    "| | |",
    "| | |",
    "",
    "| |",
    "|---|",
    `| 报考指南  　　问：如何申请？  　　答：阅读 [报名须知](${file})，再填写 **材料**。    注意：\`A    B\` |`,
    "",
    "| | |",
    "|---|---|",
    "| **学科** | **培养方案** |",
    `| 哲学 | [${name}](${file}) |`,
    "| 科技哲学 |",
    "| 下载说明 | |",
    "",
    "| 旧版 | 新版 |",
    "|---|---|",
    "| 费用 | |",
    "",
    "| 简历 | 照片 | 备注 |",
    "|---|---|---|",
    "| 1989.09~1993.07 甲  1993.09~1996.07 乙 | | |",
    `| **论文**  作者 A\\*，\\*期刊\\* [引用](${origin}entry) | | |`,
    "| 材料 [ZnSe](DETA)0.5，参见 [目录](INDEX) 和 `A*B` | | |",
    "| ~~旧地址~~ | 办公室 | |",
    "",
    "| | | |",
    "|---|---|---|",
    `| ${image(photo)} | ${image(photo)} | |`,
    "| 组织单位 | 主办单位 | |",
    "",
    "| | | |",
    "|---|---|---|",
    `| ${image(photo)} | ${image(photo)} | |`,
    "| 学院 | 学校 | 联办 |",
    "",
    "| 甲组 | 乙组 | 丙组 |",
    "|---|---|---|",
    "| 2015~2017 甲 2018~2020 乙 | | |",
    "| 改动后的数据 | | |",
    "",
    "| | | |",
    "|---|---|---|",
    "| **报名答疑** | **问** | **如何报名？** |",
    `| 答 | 填写申请表 [${applicationUrl}](${applicationUrl}) |`,
    "| 其他事项 | 咨询 | 开放日 |",
    "",
    "归档中的版面文字",
    "",
    ...registration,
    "",
    "| 记录 | 进度 |",
    "|---|---|",
    "| 已提交 | |",
    "",
    ...registration,
    "",
    "| 咨询方式 | 时间段 |",
    "|---|---|",
    "| 无需预约 | |",
    "",
    "| 办理流程 | 办公室 |",
    "|---|---|",
    "| 等待受理 | |",
    "",
    "| | |",
    "|---|---|",
    `| ${image(photo)} | |`,
    "| | |",
    "",
    "| | |",
    "|---|---|",
    `| |  | | --- | | 各单位请注意：  　　第一项 [预算目录](${file})    第二项 \\| 截止日期 [不安全](javascript:alert%281%29) | |`,
    "",
    "| | |",
    "|---|---|",
    "| 统计 |  |  | | --- | --- | | **地区** | **人数** | | 东区 | 15 | | 西区 | 7 | |",
    "",
    "| 周一 | 周二 |",
    "|---|---|",
    "| |  | | --- | | 早会 | | 研讨 | |  | | --- | | 读书会 | |",
    "",
    "| 类型 | 参数 |",
    "|---|---|",
    "| 选项 | A\\|B | 还可选 `C    D` |",
    "",
    "| |",
    "|---|",
    "| 单个标签 |",
    "",
    "| | |",
    "|---|---|",
    "| 第一项  　　第二项  　　第三项 | 备注 |",
    "",
    "| | |",
    "|---|---|",
    "| | [仅链接](https://campus.example/info) |",
    "",
    "| 文档 | 照片 |",
    "|---|---|",
    `| ${image(icon)}[查看原件](${file}) | ${image(photo)}[查看照片说明](${file}) |`,
    "",
    "| | |",
    "|---|---|",
    "| **姓名****学位** | **部门：****职称** |",
    "| **王志刚****理学博士** | **高分子科学与工程系****教授** |",
    "| **导师****（博士生导师）** | **实验室****Materials Lab** |",
    "| **届次：**2020年 | **（已结束）**情况 |",
    "",
    "| 语言实现 | 工具链 |",
    "|---|---|",
    "| C/C++ 与 C++ | VC++.net 与 SDK++ |",
    "",
    "| 日期 | 时间 | 地点 | 院系 | 校区 | 主题 |",
    "|---|---|---|---|---|---|",
    "| 12月15日 | 09:00–10:30 | 教学楼 | 信息学院 | 东区 | 研究生新生培训 |",
    "",
    `[再次下载](${file}#page=2) · [镜像下载](${origin}mirror.pdf) · [新版](${other}) · [普通链接](${origin}admissions)`,
    "",
    `${notes.replace("_", "\\_")}。请先阅读讲义。`,
    "",
    `（${signup.replaceAll("_", "\\_")}），报名后请保存回执。`,
    "",
    wwwNotice,
    "",
    `报名网址（${uppercaseWww}）登记。`,
    "",
    `显式地址（[${authoredWwwLabel}](http://${authoredWwwLabel})）`,
    "",
    `文件地址（${wwwPath}`,
    "",
    `查询地址（${wwwQuery}`,
    "",
    `网址代码：\`（${wwwHost}）输入\``,
    "",
    `[指定地址](${origin}a%5C_b，说明) · \`${origin}x\\_y。\``,
    "",
    `${origin}课程（上）.pdf`,
    "",
    `申请入口（${origin}apply/）—帮助（${origin}help\\_desk）。`,
    "",
    `查看指南（**${origin}user\\_guide**），提交材料。`,
    "",
    `办理流程${applicationForm}${image(icon)}[下载申请表](${file})`,
    "",
    `未存档的下载${applicationForm}${image(icon)}[下载旧表](${origin}missing.pdf)`,
    "",
    `未注册的图标${applicationForm}${unregisteredIcon}[下载附件](${file})`,
    "",
    `登记照片说明${applicationForm}${image(photo)}[下载登记表](${file})`,
    "",
    `转义示例${applicationForm}\\${image(icon)}[申请表](${file})`,
    "",
    `代码示例：\`${image(icon)}\` 和 $x![](/api/publications/images/a)$`,
    "",
    `${origin}form，补充.pdf · ${origin}find?q=book，期刊`,
    "",
    `<${origin}literal\\_path> · ${origin}keep%5C_both%5C_values`,
    "",
    `[报名表](${origin}form "报名表.docx")`,
    "",
    `[**_/userfiles/files/报名表 .doc_**](${origin}form)`,
    "",
    `[/userfiles/files/旧表.doc](${origin}form) · [详见 ${legacyFormLabel}](${origin}form) · [报名表.doc](${origin}form)`,
    "",
    `保留原图 [${image(photo)}**${legacyFormLabel}**](${origin}form)`,
    "",
    `尚未归档 [**${legacyFormLabel}**](${origin}missing-form.doc)`,
    "",
    `[af34c581f79b80dd42a48989.pdf](${file})`,
    "",
    `[第二份](https://${campus} "${name}") · [其他端口](http://${campus.replace(".cn/", ".cn:8080/")})`,
    "",
    `[${image(icon)}](${file})[${name}](https://${campus})`,
    "",
    `[${image(icon)}](${origin}admissions)`,
    "",
    `[/userfiles/files/${archiveName}](${archive}) · [阅读案例说明](${archive})`,
    "",
    `[附录.rar](${origin}appendix.rar)`,
    "",
    `附件：${genericRar}`,
    "",
    `附件下载：**${image(zipIcon)}**[**附件.zip**](${zipUrl})`,
    "",
    `附件下载：**${image(zipIcon)}**[**申请材料.zip**](${zipUrl})`,
    "",
    `附件1：${genericRar}`,
    "",
    `请阅读${genericRar}中的说明。`,
    "",
    `附件：[Attachment 2.rar](${archive} "Attachment 2.rar")`,
    "",
    `附件：[Attachment.rar](${archiveAlias} "Attachment.rar")`,
    "",
    `附件：[Attachment.rar](${origin}appendix.rar "Attachment.rar")`,
    "",
    `附件：[Attachment.rar](${origin}unarchived.rar "Attachment.rar")`,
    "",
    "| 项目 | 原始文件 |",
    "| --- | --- |",
    `| 归档说明 | 附件：${genericRar} |`,
    "",
    "**研究项目：高分子****物理****材料。**",
    "",
    "详见 **报告已发布。****报名说明** 和 **Office****办公室**。",
    "",
    "**论文评审显示****“****通过****”****的同学打印****4****份《材料清单》，再交****1****页目录。**",
    "",
    "**二****、****提交材料****（****请装订****,****保留回执****）**",
    "",
    "**1****、提交****2****份申请表。**",
    "",
    "1. **领取****（****纸质回执****）**",
    "",
    "**保留编号138****5678。**",
    "",
    "**保留编号甲****1****号****ABCDE。**",
    "",
    "**日期：****2026年发布。**",
    "",
    `**查看****“****[答辩通知](${origin}defense)****”****的要求。**`,
    "",
    `**研究方向****高分子物理 [查看介绍](${origin}profile****author)**`,
    "",
    "**编号AB123****456CD**，另存为 **校内 **** 校外**。",
    "",
    "**校内\\*\\*\\*\\*校外**",
    "",
    "**会议&#42;&#42;&#42;&#42;记录**",
    "",
    "校内 **** 校外",
    "",
    "****",
    "",
    "`甲****乙` 和 $x****y$",
    "",
    "编程示例：C++ 和 C++，VC++.net 与 SDK++。",
    "",
    "C++ 教程++更新说明++，另见 ++release notes++。",
    "",
    "加号示例：1++2++3 与 X+++Y+++Z。",
    "",
    `[**C++ 与 VC++.net**](${origin}C++/guide)`,
    "",
    "`C++ 与 C++` 和 $x++y$",
    "",
    "**[1]** **FS-****无卤阻燃剂**",
    "",
    "**[2]** **项目主持人：****MBA****学员**    **1.**报告",
    "",
    "**●\u00a0申请方式：**校内报名",
    "",
    "**经费（50%）：**研究生资助",
    "",
    "研究方向**、**联系方式",
    "",
    `登录报考系统**（**${origin}portal**）**，进行确认。`,
    "",
    "**分论坛一：**西区力一楼",
    "",
    "2. **项目时间及时长：**2020年",
    "",
    "主论坛**：**东区",
    "",
    "**1.**主办单位领导致辞",
    "",
    "详见**（办公室）**通知。**书面说明：**　附表。",
    "",
    `[查看场地](${origin}venue)及**提示：**请查收`,
    "",
    `[**指定：**2020](${origin}selected)`,
    "",
    "编号**（123）**456",
    "",
    "\\*\\*例外：\\*\\*甲",
    "",
    "**集合：**地点**（室内）**按时",
    "",
    "`**标签：**等` 和 $m^{**1.**}n$",
    "",
    `咨询 [${admissionsMail}](mailto:${admissionsMail}。)[。](mailto:${admissionsMail}。)`,
    "",
    ...mailLinks.map(
      ([label, href, suffix = ""]) => `[${label}](${href}${suffix})`,
    ),
    "",
    "独立句号 [。](mailto:help@tuition.example%E3%80%82)",
    "",
    "`[邮件示例](mailto:help@tuition.example。)`",
    "",
    ...prices.flatMap((price) => [price, ""]),
    `**${termPrices}**（秋季报价）。`,
    "",
    `费用与公式：${feesWithMath} $2x+1$。`,
    "",
    `费用与链接：${feesWithMath}。[缴费说明](${priceLink})`,
    "",
    `转义金额：${escapedPrices.replaceAll("$", "\\$")}。`,
    "",
    `行内代码金额：\`${escapedPrices}\``,
    "",
    "```text",
    escapedPrices,
    "```",
    "",
    `[链接正文：${escapedPrices}](${priceLink})`,
    "",
    "双美元示例：申请费$$120，学费$$20。",
    "",
    "含括号的公式：申请费$ 120，学费$ 2(3)$。",
    "",
    "保留有空格的公式：申请费$ 2+3 $。",
    "",
    "保留计价公式：$12/min到下一项$3/min+x$。",
    "",
    `[**带粗体的链接：$20/人，报价$30/人**](${priceLink})`,
    "",
    "六、费用和报名",
    "",
    groupPrices,
    "",
    "学员 $20，非学员 $25。无费用题注。",
    "",
    "收费",
    "",
    "以下为计算方法。",
    "",
    "学员 $20，非学员 $25。跨段示例。",
    "",
    "费用",
    "",
    "学员 $20，非学员 $25+2$。含运算符。",
    "",
    "建议以一小时薪资为捐款额度：",
    "",
    ...donationPrices.flatMap((row) => [row, ""]),
    "下面演示如何输入公式。",
    "",
    "纯数字: $5, $10, $15",
    "",
    "费用标准如下：",
    "",
    "仅范围: $200-$500",
    "",
    "收费标准：",
    "",
    "负号: $-5, $10",
    "",
    "真实公式: $x+1$",
  ].join("\n");
  const html = `<table><tr><td></td><td></td></tr><tr><td></td><td></td></tr></table>
    <table><tr><td>报考指南</td></tr></table>
    <table style="width:1600px"><tr><td>学科</td><td>培养方案</td></tr>
    <tr><td rowspan="2" onclick="alert(1)">哲学</td><td><a href="https://wrong.example">${name}</a></td></tr>
    <tr><td>科技哲学</td></tr>
    <tr><td colspan="2">下载说明</td></tr></table>
    <table><tr><td>旧版</td><td>新版</td></tr>
    <tr><td colspan="2">不匹配的存档</td></tr></table>
    <table><tr><td>简历</td><td>照片</td><td>备注</td></tr>
    <tr><td colspan="3">1989.09~1993.07 甲<br>1993.09~1996.07 乙</td></tr>
    <tr><td colspan="3"><p><b>论文</b></p><p>作者 A*，<i>期刊</i> 引用</p></td></tr>
    <tr><td colspan="3">材料 [ZnSe](DETA)0.5，参见 <a href="https://wrong.example">目录</a> 和 <code>A*B</code></td></tr>
    <tr><td><del>旧地址</del></td><td>办公室</td><td></td></tr></table>
    <table><tr><td>图一</td><td>图二</td></tr></table>
    <table><tr><td>图一</td><td>图二</td></tr></table>
    <table><tr><td>甲组</td><td>乙组</td><td>丙组</td></tr>
    <tr><td colspan="3">2015~2017 甲 2018~2020 乙</td></tr>
    <tr><td colspan="3">改动前的数据</td></tr></table>
    <table><tr><td rowspan="2"><strong>报名答疑</strong></td><td><strong>问</strong></td><td><strong>如何报名？</strong></td></tr>
    <tr><td>答</td><td>填写申请表 <a href="${applicationUrl}">${applicationUrl}</a></td></tr><tr><td>其他事项</td><td>咨询</td><td>开放日</td></tr></table>
    <strong><table><tr><td>归档中的版面文字</td></tr></table></strong>
    <table><tr><td rowspan="2">报名顺序</td><td>提交材料</td><td>地点</td></tr><tr><td>等待确认</td><td><font><span>&nbsp;</span></font></td></tr></table>
    <table><thead><tr><th>记录</th><th>进度</th></tr></thead><tbody><tr><td colspan="2">已提交</td></tr></tbody></table>
    <table><tr><td>其余版面文字</td></tr></table>
    <table><tr><td>旧版咨询方式</td></tr></table>
    <table><tr><th>咨询方式</th><th>时间段</th></tr><tr><td colspan="2">无需预约</td></tr></table>
    <table><tr><th>咨询方式</th><th>时间段</th></tr><tr><td>无需预约</td><td></td></tr></table>
    <table><tr><th>办理流程</th><th>办公室</th></tr><tr><td rowspan="3">等待受理</td><td></td></tr></table>
    <table><tr><td rowspan="2"><img src="${photo}"></td><td></td></tr><tr><td></td></tr></table>
    <script>alert(1)</script>`;
  const pdf = Buffer.from(`%PDF-1.7\n${run}`);
  const otherPdf = Buffer.from(`%PDF-1.7\nother-${run}`);
  const zip = Buffer.concat([
    Buffer.from("PK\x05\x06"),
    Buffer.alloc(16),
    Buffer.from([run.length, 0]),
    Buffer.from(run),
  ]);
  // Some archived DOCX packages have both a .doc filename and a Word 97 MIME label.
  const header = Buffer.alloc(30);
  const entry = "word/document.xml";
  header.write("PK\x03\x04");
  header.writeUInt16LE(entry.length, 26);
  const form = Buffer.concat([
    header,
    Buffer.from(entry + run),
    Buffer.alloc(8192),
  ]);
  const files = [
    {
      kind: "body_markdown",
      contentType: "text/markdown",
      bytes: Buffer.from(markdown),
    },
    { kind: "body_html", contentType: "text/html", bytes: Buffer.from(html) },
    {
      kind: "asset",
      contentType: "application/pdf",
      filename: "20260730_ABCD1234ABCD1234ABCD1234.pdf",
      sourceUrl: `http://${campus}`,
      bytes: otherPdf,
    },
    {
      kind: "asset",
      contentType: "application/msword",
      filename: `${digest(form)}.doc`,
      sourceUrl: `${origin}form`,
      bytes: form,
    },
    {
      kind: "asset",
      contentType: "application/pdf",
      filename: `${digest(pdf)}.pdf`,
      sourceUrl: file,
      bytes: pdf,
    },
    {
      kind: "asset",
      contentType: "application/vnd.rar",
      filename: `${digest(rar)}.rar`,
      sourceUrl: archive,
      bytes: rar,
    },
    {
      kind: "asset",
      contentType: "application/pdf",
      sourceUrl: `${origin}appendix.rar`,
      bytes: Buffer.from(`%PDF-1.7\nappendix-${run}`),
    },
    {
      kind: "asset",
      contentType: "application/zip",
      filename: zipName,
      sourceUrl: zipUrl,
      bytes: zip,
    },
  ];
  const headers = {
    "X-Publication-Ingestion-Secret": "local-publication-workflow",
  };
  const observedAt = "2026-12-20T10:00:00Z";
  const objects = files.map(({ bytes, ...file }) => ({
    ...file,
    sha256: digest(bytes),
    size: bytes.length,
  }));
  const batch = await request.post("/api/ingestion/publications/batches", {
    headers,
    data: {
      protocolVersion: "1",
      producerVersion: "playwright",
      clientRunId: run,
      batchId: run,
      observedAt,
      sources: [{ id: run, name: "研究生院", allowedHosts: [host] }],
      items: [
        {
          sourceId: run,
          canonicalUrl: origin,
          sourcePageUrl: origin,
          publicationType: "notice",
          title: "研究生培养方案",
          summary: `附件：${name}报名...`,
          imageSources: {
            [digest(icon)]: icon,
            [digest(photo)]: photo,
            [digest(zipIcon)]: zipIcon,
          },
          rawMetadata: {
            attachmentAliases: {
              [`${origin}mirror.pdf`]: digest(pdf),
              [notes]: digest(pdf),
              [`${origin}admissions`]: digest("not in this revision"),
              [archiveAlias]: digest(rar),
            },
          },
          revisionHash: digest(run),
          observedAt,
          objects,
        },
      ],
    },
  });
  await expect(batch).toBeOK();
  const [{ publicationId }] = (await batch.json()).results;
  const plan = await request.post("/api/ingestion/publications/objects/plan", {
    headers,
    data: {
      batchId: run,
      objects: objects.map(({ kind, sha256 }) => ({ kind, sha256 })),
    },
  });
  await expect(plan).toBeOK();
  const uploads = (await plan.json()).objects;
  const mainPdf = uploads.find(
    ({ sha256 }: { sha256: string }) => sha256 === digest(pdf),
  );
  for (const upload of uploads) {
    if (upload === mainPdf || upload.status === "already_present") continue;
    const bytes = files.find(
      ({ bytes }) => digest(bytes) === upload.sha256,
    )?.bytes;
    await expect(
      await request.put(upload.uploadUrl, {
        headers: { ...headers, ...upload.requiredHeaders },
        data: bytes,
      }),
    ).toBeOK();
  }
  const detailPath = `/api/publications/${publicationId}`;
  const beforePdfUpload = await request.get(detailPath);
  await expect(beforePdfUpload).toBeOK();
  expect(await beforePdfUpload.json()).toMatchObject({
    revision: { bodyMarkdown: markdown },
    renderedBodyHtml: expect.stringContaining(
      `办理流程（<a href="${tuitionGuide}" rel="noreferrer" target="_blank">${tuitionGuide}</a>），提交《学费缓缴申请表》${image(icon)}`,
    ),
  });
  await expect(
    await request.put(mainPdf.uploadUrl, {
      headers: { ...headers, ...mainPdf.requiredHeaders },
      data: pdf,
    }),
  ).toBeOK();
  const rarPath = `/api/publications/objects/asset/${digest(rar)}?publication=${publicationId}`;
  const direct = await request.get(rarPath);
  await expect(direct).toBeOK();
  expect(
    decodeURIComponent(
      direct.headers()["content-disposition"].split("filename*=UTF-8''")[1],
    ),
  ).toBe(archiveName);
  expect(await direct.body()).toEqual(rar);
  const detailResponse = await request.get(detailPath);
  await expect(detailResponse).toBeOK();
  const detail = await detailResponse.json();
  expect(detail.revision.bodyMarkdown).toBe(markdown);
  const zipPath = `/api/publications/objects/asset/${digest(zip)}?publication=${publicationId}`;
  expect(detail.renderedBodyHtml).toContain(
    `<p>附件：<a href="${rarPath}" title="Attachment.rar" download="${archiveName}">${archiveName}</a></p>`,
  );
  expect(detail.renderedBodyHtml).toContain(
    `<a href="${zipPath}" download="${zipName}"><strong>${zipName}</strong></a>`,
  );
  for (const price of prices) {
    expect(detail.renderedBodyHtml).toContain(`<p>${price}</p>`);
  }
  expect(detail.renderedBodyHtml).toContain(`<strong>${termPrices}</strong>`);
  expect(detail.renderedBodyHtml).toContain(`<p>${groupPrices}</p>`);
  for (const row of donationPrices) {
    expect(detail.renderedBodyHtml).toContain(`<p>${row}</p>`);
  }
  expect(detail.renderedBodyHtml).toContain(
    "<td><strong>王志刚 理学博士</strong></td>",
  );
  expect(detail.revision.summary).toBe(`附件：${name}报名...`);
  expect(detail.renderedBodyHtml).not.toContain("af34c581f79b80dd42a48989");
  expect(detail.revision).not.toHaveProperty("rawMetadata");
  expect(detail.revision).not.toHaveProperty("attachmentAliases");
  expect(detail.renderedBodyHtml).not.toMatch(
    /onclick|wrong\.example|<script|1600px|不匹配的存档/,
  );
  const path = `/api/publications/objects/asset/${digest(pdf)}?publication=${publicationId}`;
  expect(detail.renderedBodyHtml).toContain(`href="${path}"`);
  expect(detail.renderedBodyHtml).toContain(`href="${signup}"`);
  expect(detail.renderedBodyHtml).toContain(
    `考试网（<a href="http://${wwwHost}" rel="noreferrer" target="_blank">${wwwHost}</a>）进行网上报名`,
  );
  expect(detail.renderedBodyHtml).toContain(
    `），提交《学费缓缴申请表》<img src="/api/publications/images/${digest(icon)}"`,
  );
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  for (const url of [icon, photo]) {
    await page.route(`**/api/publications/images/${digest(url)}`, (route) =>
      route.fulfill({
        contentType: "image/gif",
        body: Buffer.from(
          "R0lGODlhAQABAIAAAAAAAP///ywAAAAAAQABAAACAUwAOw==",
          "base64",
        ),
      }),
    );
  }
  await page.goto(`/news/${publicationId}`);
  await expect(
    page.getByText(`附件：${name}报名...`, { exact: false }),
  ).toHaveCount(0);
  const table = page.getByRole("table").first();
  const article = page.locator(".publication-body");
  for (const price of prices) {
    const paragraph = article.locator("p").filter({ hasText: price });
    await expect(paragraph).toHaveText(price);
    await expect(paragraph.locator(".katex")).toHaveCount(0);
  }
  const termPriceList = article
    .locator("strong")
    .filter({ hasText: termPrices });
  await expect(termPriceList).toHaveText(termPrices);
  await expect(termPriceList.locator(".katex")).toHaveCount(0);
  const adjacentMath = article.locator("p").filter({ hasText: "费用与公式：" });
  await expect(adjacentMath).toContainText(feesWithMath);
  await expect(adjacentMath.locator(".katex annotation")).toHaveText("2x+1");
  const feeLink = article.getByRole("link", { name: "缴费说明" });
  await expect(feeLink).toHaveAttribute("href", priceLink);
  await expect(feeLink.locator("..")).toContainText(feesWithMath);
  await expect(
    article.locator("p").filter({ hasText: "转义金额：" }),
  ).toHaveText(`转义金额：${escapedPrices}。`);
  await expect(
    article.locator("p").filter({ hasText: "行内代码金额：" }).locator("code"),
  ).toHaveText(escapedPrices);
  await expect(
    article.locator("pre code").filter({ hasText: escapedPrices }),
  ).toContainText(escapedPrices);
  const mathLink = article.locator("a").filter({ hasText: "链接正文：" });
  await expect(mathLink).toHaveAttribute("href", priceLink);
  await expect(mathLink.locator(".katex annotation")).toHaveText("120，学费");
  for (const label of ["双美元示例：", "含括号的公式："]) {
    await expect(
      article
        .locator("p")
        .filter({ hasText: label })
        .locator(".katex annotation"),
    ).toHaveText("120，学费");
  }
  await expect(
    article
      .locator("p")
      .filter({ hasText: "保留有空格的公式：" })
      .locator(".katex annotation"),
  ).toHaveText("2+3");
  await expect(
    article
      .locator("p")
      .filter({ hasText: "保留计价公式：" })
      .locator(".katex annotation"),
  ).toHaveText("12/min到下一项");
  const boldPriceLink = article
    .locator("a")
    .filter({ hasText: "带粗体的链接：" });
  await expect(boldPriceLink).toHaveAttribute("href", priceLink);
  await expect(boldPriceLink.locator("strong .katex annotation")).toHaveText(
    "20/人，报价",
  );
  const groupPriceList = article.locator("p").filter({ hasText: groupPrices });
  await expect(groupPriceList).toHaveText(groupPrices);
  await expect(groupPriceList.locator(".katex")).toHaveCount(0);
  for (const suffix of ["无费用题注。", "跨段示例。", "含运算符。"]) {
    await expect(
      article
        .locator("p")
        .filter({ hasText: suffix })
        .locator(".katex annotation"),
    ).toHaveText("20，非学员");
  }
  for (const row of donationPrices) {
    const item = article.locator("p").filter({ hasText: row });
    await expect(item).toHaveText(row);
    await expect(item.locator(".katex")).toHaveCount(0);
  }
  for (const [label, expression] of [
    ["纯数字:", "5,"],
    ["仅范围:", "200-"],
    ["负号:", "-5,"],
    ["真实公式:", "x+1"],
  ]) {
    const item = article.locator("p").filter({ hasText: label });
    await expect(item.locator(".katex annotation")).toHaveText(expression);
  }
  const formLine = article.locator("p").filter({ hasText: "办理流程（" });
  await expect(formLine).toHaveText(`办理流程${applicationForm}下载申请表`);
  await expect(
    formLine.getByRole("link", { name: tuitionGuide }),
  ).toHaveAttribute("href", tuitionGuide);
  const formDownload = formLine.getByRole("link", { name: "下载申请表" });
  await expect(formDownload).toHaveAttribute("href", path);
  await expect(formDownload).toHaveAttribute("download", name);
  await expect(formDownload.locator("img")).toHaveAttribute(
    "src",
    `/api/publications/images/${digest(icon)}`,
  );
  for (const [label, markup] of [
    ["未存档的下载", image(icon)],
    ["未注册的图标", unregisteredIcon],
    ["登记照片说明", image(photo)],
    ["转义示例", image(icon)],
  ]) {
    const line = article.locator("p").filter({ hasText: label });
    await expect(line).toContainText(markup);
    await expect(line.locator("img")).toHaveCount(0);
  }
  await expect(article.getByRole("link", { name: "下载旧表" })).toHaveAttribute(
    "href",
    `${origin}missing.pdf`,
  );
  const code = article.locator("p").filter({ hasText: "代码示例：" });
  await expect(code.locator("code")).toHaveText(image(icon));
  await expect(code.locator(".katex")).toHaveCount(1);
  const notesLine = article.locator("p").filter({ hasText: "请先阅读讲义" });
  const notesLink = notesLine.getByRole("link");
  await expect(notesLine).toHaveText(`${name}。请先阅读讲义。`);
  await expect(notesLink).toHaveAttribute("download", name);
  const signupLine = article.locator("p").filter({ hasText: "请保存回执" });
  await expect(signupLine).toHaveText(`（${signup}），报名后请保存回执。`);
  await expect(signupLine.getByRole("link")).toHaveText(signup);
  const wwwLine = article.locator("p").filter({ hasText: wwwNotice });
  await expect(wwwLine).toHaveText(wwwNotice);
  await expect(
    wwwLine.getByRole("link", { name: wwwHost, exact: true }),
  ).toHaveAttribute("href", `http://${wwwHost}`);
  await expect(
    article.getByRole("link", { name: uppercaseWww, exact: true }),
  ).toHaveAttribute("href", `http://${uppercaseWww}`);
  for (const url of [authoredWwwLabel, wwwPath, wwwQuery]) {
    await expect(
      article.getByRole("link", { name: url, exact: true }),
    ).toHaveAttribute("href", encodeURI(`http://${url}`));
  }
  await expect(
    article.locator("p").filter({ hasText: "网址代码：" }).locator("code"),
  ).toHaveText(`（${wwwHost}）输入`);
  await expect(article.getByRole("link", { name: "指定地址" })).toHaveAttribute(
    "href",
    `${origin}a%5C_b${encodeURIComponent("，说明")}`,
  );
  await expect(article.locator("code")).toContainText([`${origin}x\\_y。`]);
  await expect(
    article.getByRole("link", { name: `${origin}课程（上）.pdf` }),
  ).toHaveAttribute("href", origin + encodeURIComponent("课程（上）.pdf"));
  const pairLine = article.locator("p").filter({ hasText: "申请入口" });
  await expect(pairLine).toHaveText(
    `申请入口（${origin}apply/）—帮助（${origin}help_desk）。`,
  );
  await expect(pairLine.getByRole("link")).toHaveText([
    `${origin}apply/`,
    `${origin}help_desk`,
  ]);
  const guide = article.locator("p").filter({ hasText: "查看指南" });
  await expect(guide).toHaveText(`查看指南（${origin}user_guide），提交材料。`);
  await expect(guide.locator("strong a")).toHaveAttribute(
    "href",
    `${origin}user_guide`,
  );
  for (const [label, path] of [
    ["form，补充.pdf", encodeURI("form，补充.pdf")],
    ["find?q=book，期刊", encodeURI("find?q=book，期刊")],
    ["literal\\_path", "literal%5C_path"],
    ["keep%5C_both%5C_values", "keep%5C_both%5C_values"],
  ]) {
    await expect(
      article.getByRole("link", { name: origin + label, exact: true }),
    ).toHaveAttribute("href", origin + path);
  }
  await expect(article.locator("p").first()).toHaveText("报考指南");
  await expect(article.locator("p").nth(1)).toHaveText("问：如何申请？");
  await expect(article.locator("p").nth(2)).toHaveText(
    "答：阅读 报名须知，再填写 材料。",
  );
  await expect(article.getByRole("link", { name: "报名须知" })).toHaveAttribute(
    "download",
    name,
  );
  await expect(article.locator("p").nth(3).locator("code")).toHaveText(
    "A    B",
  );
  await expect(article.getByRole("cell", { name: "单个标签" })).toHaveCount(1);
  await expect(
    article.getByRole("row", { name: /第一项.*第三项.*备注/ }),
  ).toHaveCount(1);
  await expect(
    article.getByRole("cell").getByRole("link", { name: "仅链接" }),
  ).toHaveCount(1);
  await expect(table.getByRole("columnheader")).toHaveText([
    "学科",
    "培养方案",
  ]);
  await expect(
    table.getByRole("cell", { name: "哲学", exact: true }),
  ).toHaveAttribute("rowspan", "2");
  await expect(table.getByRole("row").nth(2).getByRole("cell")).toHaveCount(1);
  await expect(table.getByText("下载说明")).toHaveAttribute("colspan", "2");
  await expect(page.getByRole("cell", { name: "费用" })).not.toHaveAttribute(
    "colspan",
  );
  const profile = article.getByRole("table").filter({ hasText: "简历" });
  const dates = profile.getByRole("cell").filter({ hasText: "1989.09" });
  await expect(dates).toHaveAttribute("colspan", "3");
  await expect(dates).toHaveText("1989.09~1993.07 甲 1993.09~1996.07 乙", {
    useInnerText: true,
  });
  await expect(dates.locator("br")).toHaveCount(1);
  await expect(profile.locator("del")).toHaveText("旧地址");
  await expect(profile.getByRole("row").last().getByRole("cell")).toHaveCount(
    3,
  );
  const paper = profile.getByRole("cell").filter({ hasText: "论文" });
  await expect(paper).toHaveAttribute("colspan", "3");
  await expect(paper.locator("br")).toHaveCount(1);
  await expect(paper).toContainText("作者 A*，期刊");
  await expect(paper.getByRole("link")).toHaveAttribute(
    "href",
    `${origin}entry`,
  );
  await expect(profile.getByText("材料 [ZnSe](DETA)0.5")).toHaveAttribute(
    "colspan",
    "3",
  );
  await expect(profile.getByRole("link", { name: "目录" })).toHaveAttribute(
    "href",
    "INDEX",
  );
  await expect(profile.locator("code")).toHaveText("A*B");
  const adjacent = article.getByRole("table").filter({ hasText: "王志刚" });
  await expect(adjacent.getByRole("columnheader")).toHaveText([
    "姓名 学位",
    "部门：职称",
  ]);
  await expect(adjacent.getByRole("cell").locator("strong")).toHaveText([
    "王志刚 理学博士",
    "高分子科学与工程系 教授",
    "导师（博士生导师）",
    "实验室 Materials Lab",
    "届次：",
    "（已结束）",
  ]);
  await expect(adjacent.getByRole("row").last().getByRole("cell")).toHaveText([
    "届次：2020年",
    "（已结束）情况",
  ]);
  expect(detail.renderedBodyHtml).toContain(
    "<strong>[1]</strong> <strong>FS-无卤阻燃剂</strong>",
  );
  expect(detail.renderedBodyHtml).toContain(
    "<strong>[2]</strong> <strong>项目主持人：MBA 学员</strong>    <strong>1.</strong>报告",
  );
  expect(detail.renderedBodyHtml).toContain(
    "<strong>●\u00a0申请方式：</strong>校内报名",
  );
  for (const text of [
    "论文评审显示“通过”的同学打印4份《材料清单》，再交1页目录。",
    "二、提交材料（请装订,保留回执）",
    "1、提交2份申请表。",
  ]) {
    const block = article.locator("p").filter({ hasText: text });
    await expect(block).toHaveText(text);
    await expect(block.locator("strong")).toHaveText(text);
  }
  const receipt = article
    .getByRole("listitem")
    .filter({ hasText: "领取（纸质回执）" });
  await expect(receipt.locator("strong")).toHaveText("领取（纸质回执）");
  for (const [start, end] of [
    ["保留编号138", "5678"],
    ["保留编号甲1号", "ABCDE"],
    ["日期：", "2026"],
  ]) {
    await expect(article.locator("p").filter({ hasText: start })).toContainText(
      new RegExp(`${start}\\*{2,}${end}`),
    );
  }
  await expect(
    article.getByRole("link", { name: "答辩通知", exact: true }),
  ).toHaveAttribute("href", `${origin}defense`);
  await expect(
    article.getByRole("link", { name: `${origin}portal`, exact: true }),
  ).toHaveAttribute("href", `${origin}portal`);
  for (const [label, text] of [
    ["经费（50%）：", "经费（50%）：研究生资助"],
    ["、", "研究方向、联系方式"],
    ["分论坛一：", "分论坛一：西区力一楼"],
    ["项目时间及时长：", "项目时间及时长：2020年"],
    ["：", "主论坛：东区"],
    ["1.", "1.主办单位领导致辞"],
  ]) {
    const block = article.locator("p, li").filter({ hasText: text });
    await expect(block).toHaveText(text);
    await expect(block.locator("strong")).toHaveText(label);
  }
  expect(detail.renderedBodyHtml).toContain(
    "详见<strong>（办公室）</strong>通知。<strong>书面说明：</strong>　附表。",
  );
  await expect(
    article.getByRole("link", { name: "查看场地", exact: true }),
  ).toHaveAttribute("href", `${origin}venue`);
  await expect(
    article.getByRole("link", { name: "**指定：**2020", exact: true }),
  ).toHaveAttribute("href", `${origin}selected`);
  await expect(
    article.locator("strong").filter({ hasText: "提示：" }),
  ).toHaveText("提示：");
  await expect(
    article.getByText("编号**（123）**456", { exact: true }),
  ).toBeVisible();
  await expect(
    article.getByText("**例外：**甲", { exact: true }),
  ).toBeVisible();
  expect(detail.renderedBodyHtml).toContain(
    "**集合：<strong>地点</strong>（室内）**按时",
  );
  await expect(
    article.locator("code").filter({ hasText: "**标签：**等" }),
  ).toHaveText("**标签：**等");
  await expect(
    article.locator("strong").filter({ hasText: "研究项目：" }),
  ).toHaveText("研究项目：高分子 物理 材料。");
  await expect(
    article.locator("strong").filter({ hasText: "报告已发布" }),
  ).toHaveText("报告已发布。报名说明");
  await expect(
    article.locator("strong").filter({ hasText: "Office" }),
  ).toHaveText("Office 办公室");
  await expect(
    article.locator("strong").filter({ hasText: "编号AB123****456CD" }),
  ).toHaveText("编号AB123****456CD");
  const introduction = article.getByRole("link", { name: "查看介绍" });
  await expect(introduction).toHaveAttribute(
    "href",
    `${origin}profile****author`,
  );
  await expect(
    article
      .locator("strong")
      .filter({ has: page.getByRole("link", { name: "查看介绍" }) }),
  ).toHaveText("研究方向 高分子物理 查看介绍");
  await expect(
    article.locator("strong").filter({ hasText: "校内****校外" }),
  ).toBeVisible();
  await expect(
    article.locator("strong").filter({ hasText: "会议****记录" }),
  ).toBeVisible();
  await expect(
    article.locator("p").filter({ hasText: /^校内 \*\*\*\* 校外$/ }),
  ).toBeVisible();
  await expect(article.locator("hr")).toBeVisible();
  await expect(
    article.locator("code").filter({ hasText: "甲****乙" }),
  ).toBeVisible();
  await expect(
    article.locator('annotation[encoding="application/x-tex"]'),
  ).toHaveText([
    "x![](/api/publications/images/a)",
    "x****y",
    "x++y",
    "m^{**1.**}n",
    "2x+1",
    "120，学费",
    "120，学费",
    "120，学费",
    "2+3",
    "12/min到下一项",
    "20/人，报价",
    "20，非学员",
    "20，非学员",
    "20，非学员",
    "5,",
    "200-",
    "-5,",
    "x+1",
  ]);
  await expect(
    article.getByText("编程示例：C++ 和 C++，VC++.net 与 SDK++。", {
      exact: true,
    }),
  ).toBeVisible();
  const plusParagraph = article.locator("p").filter({ hasText: "更新说明" });
  await expect(plusParagraph).toHaveText(
    "C++ 教程更新说明，另见 release notes。",
  );
  await expect(article.locator("ins")).toHaveText([
    "更新说明",
    "release notes",
  ]);
  await expect(
    article.getByText("加号示例：1++2++3 与 X+++Y+++Z。", { exact: true }),
  ).toBeVisible();
  const plusTable = article.getByRole("table").filter({ hasText: "语言实现" });
  await expect(plusTable.getByRole("cell")).toHaveText([
    "C/C++ 与 C++",
    "VC++.net 与 SDK++",
  ]);
  const plusLink = article.getByRole("link", {
    name: "C++ 与 VC++.net",
    exact: true,
  });
  await expect(plusLink).toHaveAttribute("href", `${origin}C++/guide`);
  await expect(plusLink.locator("strong")).toHaveText("C++ 与 VC++.net");
  await expect(
    article.locator("code").filter({ hasText: "C++ 与 C++" }),
  ).toBeVisible();
  const logos = article.getByRole("table").filter({ hasText: "组织单位" });
  await expect(logos.getByRole("cell")).toHaveCount(4);
  await expect(logos.locator("img")).toHaveCount(2);
  const partial = article.getByRole("table").filter({ hasText: "联办" });
  await expect(partial.getByRole("cell")).toHaveCount(6);
  const inconsistent = article.getByRole("table").filter({ hasText: "甲组" });
  await expect(inconsistent.locator("[colspan]")).toHaveCount(0);
  await expect(inconsistent.locator("del")).toHaveCount(1);
  await expect(inconsistent.getByText("改动后的数据")).toBeVisible();
  const questions = article.getByRole("table").filter({ hasText: "报名答疑" });
  await expect(questions.getByRole("columnheader")).toHaveCount(0);
  await expect(
    questions.getByRole("cell", { name: "报名答疑" }),
  ).toHaveAttribute("rowspan", "2");
  const answers = questions.locator("tbody > tr");
  await expect(answers).toHaveCount(3);
  await expect(answers.nth(1).getByRole("cell")).toHaveText([
    "答",
    `填写申请表 ${applicationUrl}`,
  ]);
  const [questionColumns, answerColumns] = await answers.evaluateAll((rows) =>
    rows
      .slice(0, 2)
      .map((row) =>
        Array.from(
          row.querySelectorAll("td"),
          (cell) => cell.getBoundingClientRect().left,
        ),
      ),
  );
  expect(answerColumns).toEqual(questionColumns.slice(1));
  await expect(
    questions.getByRole("link", { name: applicationUrl }),
  ).toHaveAttribute("href", applicationUrl);
  expect(
    await questions.evaluate((table) => {
      const panel = table.closest(".publication-table");
      return panel && panel.scrollWidth <= panel.clientWidth + 1;
    }),
  ).toBe(true);
  const registrations = article
    .getByRole("table")
    .filter({ hasText: "报名顺序" });
  await expect(registrations).toHaveCount(2);
  await expect(
    registrations.first().getByRole("cell", { name: "报名顺序" }),
  ).toHaveAttribute("rowspan", "2");
  await expect(
    registrations.first().getByRole("row").last().getByRole("cell"),
  ).toHaveText(["等待确认", ""]);
  await expect(registrations.last().locator("[rowspan]")).toHaveCount(0);
  await expect(
    article.getByText("归档中的版面文字", { exact: true }),
  ).toBeVisible();
  const progress = article.getByRole("table").filter({ hasText: "已提交" });
  await expect(progress.getByRole("columnheader")).toHaveText(["记录", "进度"]);
  await expect(progress.getByRole("cell", { name: "已提交" })).toHaveAttribute(
    "colspan",
    "2",
  );
  const ambiguous = article.getByRole("table").filter({ hasText: "无需预约" });
  await expect(ambiguous.getByRole("row").last().getByRole("cell")).toHaveText([
    "无需预约",
    "",
  ]);
  await expect(ambiguous.locator("[colspan]")).toHaveCount(0);
  const overflow = article.getByRole("table").filter({ hasText: "等待受理" });
  await expect(overflow.locator("[rowspan]")).toHaveCount(0);
  const imageOnly = article
    .getByRole("table")
    .filter({ hasNotText: /\S/, has: page.locator("img") });
  await expect(
    imageOnly.getByRole("row").first().getByRole("cell"),
  ).toHaveCount(2);
  await expect(imageOnly.locator("[rowspan]")).toHaveCount(0);
  const clock = page.getByRole("cell", { name: "09:00–10:30" });
  await expect(clock).toBeVisible();
  expect(
    await clock.evaluate((cell) => {
      const range = document.createRange();
      range.selectNodeContents(cell);
      return range.getClientRects().length;
    }),
  ).toBe(1);
  await expect(
    article.getByText("各单位请注意：", { exact: true }),
  ).toBeVisible();
  await expect(
    article.getByText("第二项 | 截止日期", { exact: false }),
  ).toBeVisible();
  const budget = article.getByRole("link", { name: "预算目录" });
  await expect(budget).toHaveAttribute("href", path);
  await expect(budget).toHaveAttribute("download", name);
  await expect(article.locator('a[href^="javascript:"]')).toHaveCount(0);
  await expect(article.getByRole("row", { name: "东区 15" })).toHaveCount(1);
  await expect(article.getByRole("columnheader", { name: "人数" })).toHaveCount(
    1,
  );
  const agenda = article.getByRole("table").filter({ hasText: "周一" });
  await expect(agenda.getByRole("cell")).toHaveText(["早会 研讨", "读书会"]);
  await expect(agenda.getByRole("cell").first().locator("br")).toHaveCount(1);
  await expect(
    article.getByRole("cell", { name: "A|B | 还可选 C D" }),
  ).toHaveCount(1);
  await expect(article).not.toContainText("---");
  const wide = article.locator(".publication-table").last();
  if (await wide.evaluate((node) => node.scrollWidth > node.clientWidth)) {
    await expect(wide).toHaveAttribute("tabindex", "0");
    await wide.press("ArrowRight");
    await expect
      .poll(() => wide.evaluate((node) => node.scrollLeft))
      .toBeGreaterThan(0);
  }
  expect(
    await article.evaluate((body) => body.scrollWidth <= body.clientWidth),
  ).toBe(true);
  await expect(article.getByRole("link", { name: "普通链接" })).toHaveAttribute(
    "href",
    `${origin}admissions`,
  );
  await expect(article.getByRole("link", { name: "新版" })).toHaveAttribute(
    "target",
    "_blank",
  );
  await expect(article.getByRole("link", { name: "再次下载" })).toHaveAttribute(
    "href",
    path,
  );
  await expect(article.getByRole("link", { name: "镜像下载" })).toHaveAttribute(
    "href",
    path,
  );
  const list = page.getByRole("region", { name: /附件|Attachments/i });
  await expect(list.getByRole("link")).toHaveCount(6);
  await expect(list).not.toContainText(digest(form));
  await expect(list).not.toContainText("application/");
  await expect(list.getByRole("link").first()).toContainText(name);
  await expect(list.getByRole("link").nth(1)).toContainText("报名表.docx");
  const savedForm = article.getByRole("link", {
    name: "报名表.docx",
    exact: true,
  });
  const savedFormPath = `/api/publications/objects/asset/${digest(form)}?publication=${publicationId}`;
  await expect(savedForm).toHaveAttribute("href", savedFormPath);
  await expect(savedForm).toHaveAttribute("download", "报名表.docx");
  await expect(savedForm.locator("strong em")).toHaveText("报名表.docx");
  expect(detail.renderedBodyHtml).toContain(
    "<strong><em>报名表.docx</em></strong>",
  );
  for (const label of [
    "/userfiles/files/旧表.doc",
    `详见 ${legacyFormLabel}`,
    "报名表.doc",
  ])
    await expect(
      article.getByRole("link", { name: label, exact: true }),
    ).toHaveAttribute("href", savedFormPath);
  const illustratedForm = article
    .locator("p")
    .filter({ hasText: "保留原图" })
    .getByRole("link");
  await expect(illustratedForm.locator("img")).toHaveCount(1);
  await expect(illustratedForm.locator("strong")).toHaveText(legacyFormLabel);
  const unarchivedForm = article
    .locator("p")
    .filter({ hasText: "尚未归档" })
    .getByRole("link");
  await expect(unarchivedForm).toHaveText(legacyFormLabel);
  await expect(unarchivedForm).toHaveAttribute(
    "href",
    `${origin}missing-form.doc`,
  );
  await expect(unarchivedForm).not.toHaveAttribute("download");
  const second = "哲学硕士研究生培养方案 (2).pdf";
  await expect(list.getByRole("link").nth(2)).toContainText(second);
  await expect(article.getByRole("link", { name: "附录.rar" })).toHaveAttribute(
    "download",
    "附录.pdf",
  );
  const originalRarLinks = article.locator(`a[href="${rarPath}"]`);
  await expect(originalRarLinks.nth(0)).toHaveText(archiveName);
  await expect(originalRarLinks.nth(1)).toHaveText("阅读案例说明");
  const genericArchiveLink = article
    .locator(`a[title="Attachment.rar"]`)
    .filter({ hasText: archiveName });
  await expect(genericArchiveLink).toHaveAttribute("href", rarPath);
  await expect(genericArchiveLink).toHaveAttribute("download", archiveName);
  await expect(
    article.getByRole("link", { name: "Attachment.rar", exact: true }),
  ).toHaveCount(6);
  await expect(
    article.getByRole("link", { name: "Attachment 2.rar", exact: true }),
  ).toHaveCount(1);
  const zipLink = article.getByRole("link", { name: zipName, exact: true });
  await expect(zipLink.locator("strong")).toHaveText(zipName);
  await expect(
    article.locator(`p:has(a[href="${zipPath}"]) > strong > img`),
  ).toHaveCount(2);
  await expect(
    article.getByRole("link", { name: "申请材料.zip", exact: true }),
  ).toHaveAttribute("href", zipPath);
  for (const link of [zipLink, list.getByRole("link", { name: zipName })]) {
    await expect(link).toHaveAttribute("href", zipPath);
    await expect(link).toHaveAttribute("download", zipName);
  }
  const zipResponse = await request.get(zipPath);
  await expect(zipResponse).toBeOK();
  expect(
    decodeURIComponent(
      zipResponse
        .headers()
        ["content-disposition"].split("filename*=UTF-8''")[1],
    ),
  ).toBe(zipName);
  expect(await zipResponse.body()).toEqual(zip);
  const zipPending = page.waitForEvent("download");
  await zipLink.click();
  expect((await zipPending).suggestedFilename()).toBe(zipName);
  for (const section of [article, list]) {
    const link = section.getByRole("link", { name: archiveName }).first();
    await expect(link).toHaveAttribute("href", rarPath);
    await expect(link).toHaveAttribute("download", archiveName);
    const pending = page.waitForEvent("download");
    await link.click();
    expect((await pending).suggestedFilename()).toBe(archiveName);
  }
  await expect(article.getByRole("link", { name: "第二份" })).toHaveAttribute(
    "download",
    second,
  );
  await expect(article.getByRole("link", { name: "其他端口" })).toHaveAttribute(
    "target",
    "_blank",
  );
  const fileCell = article.getByRole("cell").filter({ hasText: "查看原件" });
  await expect(fileCell.getByRole("link")).toHaveCount(1);
  await expect(fileCell.locator("a[download] > img")).toHaveAttribute(
    "src",
    `/api/publications/images/${digest(icon)}`,
  );
  await expect(fileCell.getByRole("link")).toHaveText("查看原件");
  const photoCell = article
    .getByRole("cell")
    .filter({ hasText: "查看照片说明" });
  await expect(photoCell.locator(".publication-zoom > img")).toHaveAttribute(
    "src",
    `/api/publications/images/${digest(photo)}`,
  );
  await expect(
    article.locator(`a[href="${origin}admissions"]:has(img)`),
  ).toHaveText("");
  const pair = article
    .locator("p")
    .filter({ has: page.locator("a.publication-file-pair") });
  await expect(pair.getByRole("link")).toHaveText([name, second]);
  const firstFile = pair.getByRole("link", { name, exact: true });
  await firstFile.focus();
  await page.keyboard.press("Tab");
  const nextFile = pair.getByRole("link", { name: second, exact: true });
  await expect(nextFile).toBeFocused();
  await expect(nextFile).toHaveAttribute(
    "href",
    `/api/publications/objects/asset/${digest(otherPdf)}?publication=${publicationId}`,
  );
  for (const link of [
    firstFile,
    notesLink,
    fileCell.getByRole("link"),
    table.getByRole("link", { name }),
    budget,
    list.getByRole("link").first(),
  ]) {
    await expect(link).toHaveAttribute("href", path);
    await expect(link).not.toHaveAttribute("target", "_blank");
    const pending = page.waitForEvent("download");
    await link.click();
    const download = await pending;
    expect(download.suggestedFilename()).toBe(name);
    expect(await download.failure()).toBeNull();
  }
  for (const [label, href] of mailLinks) {
    expect(detail.renderedBodyHtml).toContain(`<a href="${href}">${label}</a>`);
    await expect(
      article.getByRole("link", { name: label, exact: true }),
    ).toHaveAttribute("href", href);
  }
  const admissions = article
    .locator("p")
    .filter({ hasText: `咨询 ${admissionsMail}` });
  await expect(admissions).toHaveText(`咨询 ${admissionsMail}。`);
  for (const label of [admissionsMail, "。"]) {
    expect(detail.renderedBodyHtml).toContain(
      `<a href="mailto:${admissionsMail}">${label}</a>`,
    );
    await expect(
      admissions.getByRole("link", { name: label, exact: true }),
    ).toHaveAttribute("href", `mailto:${admissionsMail}`);
  }
  await expect(
    article.locator("p").filter({ hasText: "独立句号" }).getByRole("link"),
  ).toHaveAttribute("href", "mailto:help@tuition.example%E3%80%82");
  await expect(
    article.locator("code").filter({ hasText: "[邮件示例]" }),
  ).toHaveText("[邮件示例](mailto:help@tuition.example。)");
  expect(errors).toEqual([]);
});

test("restore merged table cells beside a bare URL with Markdown escapes", async ({
  page,
  request,
}) => {
  const run = randomUUID();
  const host = "escaped-table-link.example";
  const origin = `https://${host}/${run}`;
  const path = `details-${digest(run).repeat(2)}`;
  const escaped = `${origin}/week\\_one\\!-${path}`;
  const target = `${origin}/week_one!-${path}`;
  const encoded = `${origin}/week%5C_one%5C!-${path}`;
  const date = "2021年2月16日";
  const markdown = [
    "| 时段 | 事项 | 开始日期 | 地点 | 资料 | 费用 |",
    "|---|---|---|---|---|---|",
    `| 第一周 | 课程安排 | ${date} | 线上 | 地址：${escaped} | 2000元 |`,
    "| 分组说明 | 同日 | 线上 | 2000元 | | |",
    "",
    "| 目录 | 事项 | 日期 | 地点 | 资料 | 费用 |",
    "|---|---|---|---|---|---|",
    `| 目录分组 | 说明 | 同日 | 线上 | ${target} | 免费 |`,
    "| 详情 | 同日 | 线上 | 站内 | 免费 | |",
    "",
    `${escaped}?view=web`,
    "",
    `${escaped}#reference`,
    "",
    `[明确指定的链接](${encoded})`,
    "",
    `\`${escaped}\``,
  ].join("\n");
  const archive = `<table><thead><tr><th>时段</th><th>事项</th><th>开始日期</th><th>地点</th><th>资料</th><th>费用</th></tr></thead><tbody>
    <tr><td rowspan="2">第一周</td><td>课程安排</td><td>${date}</td><td>线上</td><td rowspan="2">地址：${target}</td><td>2000元</td></tr>
    <tr><td>分组说明</td><td>同日</td><td>线上</td><td>2000元</td></tr></tbody></table>
    <table><thead><tr><th>目录</th><th>事项</th><th>日期</th><th>地点</th><th>资料</th><th>费用</th></tr></thead><tbody>
    <tr><td rowspan="2">目录分组</td><td>说明</td><td>同日</td><td>线上</td><td>${target}</td><td>免费</td></tr>
    <tr><td>详情</td><td>同日</td><td>线上</td><td>站内</td><td>免费</td></tr></tbody></table>`;
  const files = [
    {
      kind: "body_markdown",
      contentType: "text/markdown",
      bytes: Buffer.from(markdown),
    },
    {
      kind: "body_html",
      contentType: "text/html",
      bytes: Buffer.from(archive),
    },
  ];
  const objects = files.map(({ bytes, ...file }) => ({
    ...file,
    size: bytes.length,
    sha256: digest(bytes),
  }));
  const headers = {
    "X-Publication-Ingestion-Secret": "local-publication-workflow",
  };
  const observedAt = "2026-12-01";
  const batch = await request.post("/api/ingestion/publications/batches", {
    headers,
    data: {
      protocolVersion: "1",
      producerVersion: "playwright",
      clientRunId: run,
      batchId: run,
      observedAt,
      sources: [{ id: run, name: "课程项目", allowedHosts: [host] }],
      items: [
        {
          sourceId: run,
          canonicalUrl: origin,
          title: "课程安排示例",
          publicationType: "notice",
          observedAt,
          revisionHash: digest(run),
          imageSources: {},
          objects,
        },
      ],
    },
  });
  await expect(batch).toBeOK();
  const [{ publicationId }] = (await batch.json()).results;
  const plan = await request.post("/api/ingestion/publications/objects/plan", {
    headers,
    data: {
      batchId: run,
      objects: objects.map(({ kind, sha256 }) => ({ kind, sha256 })),
    },
  });
  await expect(plan).toBeOK();
  for (const upload of (await plan.json()).objects) {
    if (upload.status === "already_present") continue;
    await expect(
      await request.put(upload.uploadUrl, {
        headers: { ...headers, ...upload.requiredHeaders },
        data: files.find(({ bytes }) => digest(bytes) === upload.sha256)?.bytes,
      }),
    ).toBeOK();
  }

  const response = await request.get(`/api/publications/${publicationId}`);
  await expect(response).toBeOK();
  const detail = await response.json();
  expect(detail.revision.bodyMarkdown).toBe(markdown);
  expect(detail.renderedBodyHtml).toContain('<td rowspan="2">第一周</td>');
  expect(detail.renderedBodyHtml).toContain(`href="${target}"`);
  expect(detail.renderedBodyHtml).toContain(
    'class="publication-table-url-cell"',
  );

  await page.goto(`/news/${publicationId}`);
  const article = page.locator(".publication-body");
  const table = article.getByRole("table").filter({ hasText: "第一周" });
  await expect(table.getByRole("cell", { name: "第一周" })).toHaveAttribute(
    "rowspan",
    "2",
  );
  await expect(table.getByRole("row").last().getByRole("cell")).toHaveText([
    "分组说明",
    "同日",
    "线上",
    "2000元",
  ]);
  const longLink = table.getByRole("link", { name: target, exact: true });
  await expect(longLink).toHaveAttribute("href", target);
  await expect(longLink).toHaveCSS("overflow-wrap", "anywhere");
  const directory = article.getByRole("table").filter({ hasText: "目录分组" });
  await expect(directory.getByRole("link")).toHaveCSS(
    "overflow-wrap",
    "break-word",
  );

  const frame = table.locator("..");
  const dateCell = table.getByRole("cell", { name: date, exact: true });
  const dateFits = () =>
    dateCell.evaluate((cell) => {
      const frame = cell.closest(".publication-table");
      if (!frame) return false;
      const frameRight = frame.getBoundingClientRect().left + frame.clientWidth;
      const range = document.createRange();
      range.selectNodeContents(cell);
      return Array.from(range.getClientRects()).every(
        ({ right }) => right <= frameRight,
      );
    });
  await expect.poll(dateFits).toBe(true);
  const viewport = page.viewportSize();
  const overflows = () =>
    frame.evaluate((node) => node.scrollWidth > node.clientWidth);
  if (viewport && viewport.width < 500) {
    await page.setViewportSize({ width: 320, height: viewport.height });
    await expect.poll(dateFits).toBe(true);
    await expect.poll(overflows).toBe(true);
    await expect(frame).toHaveAttribute("tabindex", "0");
  } else {
    await expect.poll(overflows).toBe(false);
  }
  expect(
    await article.evaluate((node) => node.scrollWidth <= node.clientWidth),
  ).toBe(true);
  for (const suffix of ["?view=web", "#reference"])
    await expect(
      article.getByRole("link", { name: escaped + suffix, exact: true }),
    ).toHaveAttribute("href", encoded + suffix);
  await expect(
    article.getByRole("link", { name: "明确指定的链接" }),
  ).toHaveAttribute("href", encoded);
  await expect(article.locator("code")).toHaveText(escaped);
});

test("compact verified merged forms and blank outline columns", async ({
  page,
  request,
}) => {
  const run = randomUUID();
  const host = "merged-columns.example";
  const observedAt = "2026-12-01";
  const href = `https://${host}/${run}/instructions`;
  const imageId = digest(`https://${host}/${run}/material.png`);
  type Field = [text: string, span: number];
  const wideForm = (
    heading: string,
    content?: "link" | "image",
    matches = true,
  ) => {
    const first: Field[] = [
      [heading, 1],
      ["", 1],
      ["所在院系", 1],
      ["", 1],
      ["修读年级", 1],
      ["", 1],
      ["申请方向", 1],
      ["", 1],
      ["报名校区", 1],
      ["", 1],
      ["联系地址", 1],
      ["", 1],
    ];
    const group: Field[] = [
      ["课程选择", 2],
      ["", 2],
      ["上传材料", 2],
      ["", 2],
      ["请核对报名材料与审核状态", 2],
      ["", 2],
    ];
    const fields: Field[][] = [first, group, group, group];
    const md = fields.map((row, index) => {
      const padded = row.flatMap(([value, span]) => [
        value,
        ...Array(span - 1).fill(""),
      ]);
      if (index === 0 && content === "link")
        padded[0] = `[${heading}](${href})`;
      if (index === 0 && content === "image")
        padded[1] = `![](/api/publications/images/${imageId})`;
      return `| ${padded.join(" | ")} |`;
    });
    const html = fields
      .map(
        (row, index) =>
          `<tr>${row
            .map(([value, span], column) => {
              if (index === 0 && column === 0 && !matches)
                value = "归档标题已经改变";
              return `<td${span > 1 ? ` colspan="${span}"` : ""}>${value}</td>`;
            })
            .join("")}</tr>`,
      )
      .join("");
    return {
      markdown: [`|${" |".repeat(12)}`, `|${"---|".repeat(12)}`, ...md].join(
        "\n",
      ),
      html: `<table>${html}</table>`,
    };
  };
  const outline = (title: string, group = "") => ({
    markdown: [
      "| | | | |",
      "|---|---|---|---|",
      `| A | ${title} | | |`,
      "| | 分类标题 | | |",
      `| ${group} | STD-01 | 申请资格和办理时限 | |`,
      "| STD-02 | 线上报名材料及注意事项 | | |",
    ].join("\n"),
    html: `<table><tr><td>A</td><td colspan="3">${title}</td></tr>
      <tr><td rowspan="3"></td><td colspan="3">分类标题</td></tr>
      <tr><td rowspan="2">${group}</td><td>STD-01</td><td>申请资格和办理时限</td></tr>
      <tr><td>STD-02</td><td>线上报名材料及注意事项</td></tr></table>`,
  });
  const fixtures = [
    wideForm("学籍姓名"),
    wideForm("带链接的申请表", "link"),
    wideForm("带图像的申请表", "image"),
    wideForm("未核实的申请表", undefined, false),
    outline("课程目录"),
    outline("带组名的目录", "有效组名"),
  ];
  const files = [
    {
      kind: "body_markdown",
      contentType: "text/markdown",
      bytes: Buffer.from(fixtures.map(({ markdown }) => markdown).join("\n\n")),
    },
    {
      kind: "body_html",
      contentType: "text/html",
      bytes: Buffer.from(fixtures.map(({ html }) => html).join("\n")),
    },
  ];
  const objects = files.map(({ bytes, ...file }) => ({
    ...file,
    size: bytes.length,
    sha256: digest(bytes),
  }));
  const headers = {
    "X-Publication-Ingestion-Secret": "local-publication-workflow",
  };
  const batch = await request.post("/api/ingestion/publications/batches", {
    headers,
    data: {
      protocolVersion: "1",
      producerVersion: "playwright",
      clientRunId: run,
      batchId: run,
      observedAt,
      sources: [{ id: run, name: "课程资料", allowedHosts: [host] }],
      items: [
        {
          sourceId: run,
          canonicalUrl: `https://${host}/${run}`,
          title: "课程资料表格",
          publicationType: "notice",
          observedAt,
          revisionHash: digest(run),
          objects,
        },
      ],
    },
  });
  await expect(batch).toBeOK();
  const [{ publicationId }] = (await batch.json()).results;
  const plan = await request.post("/api/ingestion/publications/objects/plan", {
    headers,
    data: {
      batchId: run,
      objects: objects.map(({ kind, sha256 }) => ({ kind, sha256 })),
    },
  });
  await expect(plan).toBeOK();
  for (const entry of (await plan.json()).objects) {
    if (entry.status === "already_present") continue;
    const file = files.find(({ bytes }) => digest(bytes) === entry.sha256);
    await expect(
      await request.put(entry.uploadUrl, {
        headers: { ...headers, ...entry.requiredHeaders },
        data: file?.bytes,
      }),
    ).toBeOK();
  }

  await page.goto(`/news/${publicationId}`);
  const article = page.locator(".publication-body");
  const tables = article.getByRole("table");
  await expect(tables).toHaveCount(6);
  const compactForm = article.locator(".publication-table-merged-form");
  await expect(compactForm).toHaveCount(1);
  await expect(
    compactForm.getByRole("cell", { name: "学籍姓名" }),
  ).toBeVisible();
  await expect(
    compactForm.getByRole("cell", { name: "课程选择" }).first(),
  ).toHaveAttribute("colspan", "2");
  const localScroll = () =>
    compactForm.evaluate((frame) => frame.scrollWidth > frame.clientWidth);
  if ((page.viewportSize()?.width ?? 1280) < 500) {
    await expect.poll(localScroll).toBe(true);
    await expect(compactForm).toHaveAttribute("tabindex", "0");
  } else {
    await expect.poll(localScroll).toBe(false);
  }

  const compactOutline = article.locator(".publication-table-outline");
  await expect(compactOutline).toHaveCount(1);
  await expect(
    compactOutline.getByRole("cell", { name: "课程目录" }),
  ).toHaveAttribute("colspan", "3");
  const gutter = compactOutline.locator(
    '[data-publication-table-indent="inner"]',
  );
  await expect(gutter).toHaveAttribute("rowspan", "2");
  await expect
    .poll(() => gutter.evaluate((cell) => cell.getBoundingClientRect().width))
    .toBeLessThanOrEqual(20);
  await expect
    .poll(() =>
      compactOutline.evaluate(
        (frame) => frame.scrollWidth <= frame.clientWidth,
      ),
    )
    .toBe(true);
  await expect(
    tables.filter({ hasText: "带链接的申请表" }).getByRole("link"),
  ).toHaveAttribute("href", href);
  await expect(
    tables.filter({ hasText: "带图像的申请表" }).locator("img"),
  ).toHaveCount(1);
  await expect(
    tables.filter({ hasText: "未核实的申请表" }).locator("[colspan]"),
  ).toHaveCount(0);
  await expect(
    tables
      .filter({ hasText: "有效组名" })
      .getByRole("cell", { name: "有效组名" }),
  ).toHaveAttribute("rowspan", "2");
  expect(
    await article.evaluate((body) => body.scrollWidth <= body.clientWidth),
  ).toBe(true);
});

test("rejoin a verified detached table header and keep all five short columns visible", async ({
  page,
  request,
}) => {
  const run = randomUUID();
  const host = "detached-table.example";
  const variants = [
    { label: "体检时间", group: "图书馆" },
    { label: "预约日期", group: "行政楼", lastWidth: 49 },
    { label: "统计日期", group: "教学楼", separator: "<p>原稿分隔文字</p>" },
    { label: "登记日期", group: "办公楼", unmarked: true },
    { label: "留档日期", group: "服务台", archivedCount: 42 },
  ];
  const widths = (last = 48) =>
    `<colgroup><col width="52"><col width="170"><col width="62"><col width="34"><col width="${last}"></colgroup>`;
  const description =
    "请提前完成线上登记，并在现场签到后出示报名确认页。无法到场的同学可在预约平台选择下一场活动，也可以联系工作人员办理变更。";
  const scheduleMarkdown = (
    heading: string,
    place: string,
    format: string,
    details = description,
  ) => [
    `| ${heading} | 活动日期 | 工作地点 | 形式 | 现场安排 |`,
    "|---|---|---|---|---|",
    `| 签到 | 2026年6月29日 | ${place} | ${format} | ${details} |`,
    `| 研讨 | 2026年7月2日 | ${place} | ${format} | ${details} |`,
  ];
  const linkedFormat = "https://detached-table.example/schedule";
  const longDescription = description.repeat(5);
  const smallValues = Array.from({ length: 10 }, (_, index) =>
    String(index + 1),
  );
  const matrixMarkdown = (heading: string, lastValue: string) => [
    `| ${heading} | ${smallValues
      .slice(1)
      .map((value) => `第${value}组`)
      .join(" | ")} |`,
    `| ${smallValues.map(() => "---").join(" | ")} |`,
    `| ${smallValues.slice(0, -1).join(" | ")} | ${lastValue} |`,
  ];
  const markdown = [
    ...variants.flatMap(({ label, group }) => [
      `| ${label} | **单位** | 总人数 | 男 | 女 |`,
      "|---|---|---|---|---|",
      "",
      "| | | | | |",
      "|---|---|---|---|---|",
      `| 6月29日 | ${group} 1 | 41 | 16 | 24 |`,
      "| | | | |",
      `| 7月2日 | ${group} 2 | 40 | 16 | 25 |`,
      "| | | | |",
      "",
    ]),
    "| 体检步骤 | 登记时段 | 备注 | 工作地点 | 参检对象 | 附件说明 |",
    "|---|---|---|---|---|---|",
    "| 签到 | 08:00–10:00 | 携带证件 | 东区大厅 | 全体人员 | 自备文具 |",
    "",
    ...scheduleMarkdown("实践环节", "校区教学大楼&#10;第一会议室", "线下"),
    "",
    ...scheduleMarkdown("并列说明", description, "线下"),
    "",
    ...scheduleMarkdown("前置说明", description, "线下", "已安排"),
    "",
    ...scheduleMarkdown(
      "报名方式",
      "校区教学大楼&#10;第一会议室",
      `[预约](${linkedFormat})`,
    ),
    "",
    "| 负责单位 | 国际交流办公室 |",
    "|---|---|",
    `| 活动说明 | ${longDescription} [阅读原文](${linkedFormat}) |`,
    "",
    "| 完整团队介绍及人员分工 | 国际交流办公室 |",
    "|---|---|",
    `| 活动说明 | ${longDescription} |`,
    "",
    ...matrixMarkdown("组别", "**5&#10;6**"),
    "",
    ...matrixMarkdown("识别号", "12345&#10;67"),
    "",
    ...matrixMarkdown("推荐链接", `[参考资料](${linkedFormat})`),
  ].join("\n");
  const archive = variants
    .map(({ label, group, lastWidth, separator, unmarked, archivedCount }) => {
      const heading = `<table>${widths()}<tr><td>${label}</td><td>单位</td><td>总人数</td><td>男</td><td>女</td></tr></table>`;
      return `<div>${unmarked ? heading : `<span><strong>${heading}<p></p></strong></span>`}</div>
      ${separator ?? "<div><span>&nbsp;</span></div>"}
      <div><table><colgroup></colgroup>${widths(lastWidth)}
      <tr><td rowspan="2">6月29日</td><td>${group} 1</td><td>${archivedCount ?? 41}</td><td>16</td><td>24</td></tr>
      <tr><td><font>&nbsp;</font></td><td></td><td></td><td></td></tr>
      <tr><td rowspan="2">7月2日</td><td>${group} 2</td><td>40</td><td>16</td><td>25</td></tr>
      <tr><td></td><td></td><td></td><td></td></tr></table></div>`;
    })
    .join("\n");
  const files = [
    {
      kind: "body_markdown",
      contentType: "text/markdown",
      bytes: Buffer.from(markdown),
    },
    {
      kind: "body_html",
      contentType: "text/html",
      bytes: Buffer.from(archive),
    },
  ];
  const objects = files.map(({ bytes, ...file }) => ({
    ...file,
    size: bytes.length,
    sha256: digest(bytes),
  }));
  const headers = {
    "X-Publication-Ingestion-Secret": "local-publication-workflow",
  };
  const observedAt = "2026-12-01";
  const batch = await request.post("/api/ingestion/publications/batches", {
    headers,
    data: {
      protocolVersion: "1",
      producerVersion: "playwright",
      clientRunId: run,
      batchId: run,
      observedAt,
      sources: [{ id: run, name: "资料室", allowedHosts: [host] }],
      items: [
        {
          sourceId: run,
          canonicalUrl: `https://${host}/${run}`,
          title: "到校体检统计",
          publicationType: "notice",
          observedAt,
          revisionHash: digest(run),
          imageSources: {},
          objects,
        },
      ],
    },
  });
  await expect(batch).toBeOK();
  const [{ publicationId }] = (await batch.json()).results;
  const plan = await request.post("/api/ingestion/publications/objects/plan", {
    headers,
    data: {
      batchId: run,
      objects: objects.map(({ kind, sha256 }) => ({ kind, sha256 })),
    },
  });
  await expect(plan).toBeOK();
  for (const entry of (await plan.json()).objects) {
    if (entry.status === "already_present") continue;
    const file = files.find(({ bytes }) => digest(bytes) === entry.sha256);
    await expect(
      await request.put(entry.uploadUrl, {
        headers: { ...headers, ...entry.requiredHeaders },
        data: file?.bytes,
      }),
    ).toBeOK();
  }

  await page.goto(`/news/${publicationId}`);
  const article = page.locator(".publication-body");
  const tables = article.getByRole("table");
  const joined = tables.filter({ hasText: "体检时间" });
  const columnHeaders = joined.getByRole("columnheader");
  await expect(columnHeaders).toHaveText([
    "体检时间",
    "单位",
    "总人数",
    "男",
    "女",
  ]);
  await expect(joined.locator('th[scope="col"]')).toHaveCount(5);
  await expect(
    joined.getByRole("columnheader", { name: "单位" }).locator("strong"),
  ).toHaveText("单位");
  const rows = joined.locator("tbody tr");
  await expect(rows).toHaveCount(4);
  await expect(rows.nth(0).getByRole("cell")).toHaveText([
    "6月29日",
    "图书馆 1",
    "41",
    "16",
    "24",
  ]);
  await expect(rows.nth(1).getByRole("cell")).toHaveCount(4);
  await expect(rows.nth(2).getByRole("cell")).toHaveText([
    "7月2日",
    "图书馆 2",
    "40",
    "16",
    "25",
  ]);
  await expect(rows.nth(3).getByRole("cell")).toHaveCount(4);
  await expect(joined.locator('td[rowspan="2"]')).toHaveText([
    "6月29日",
    "7月2日",
  ]);

  for (const { label, group } of variants.slice(1)) {
    const heading = tables.filter({
      has: page.getByRole("columnheader", { name: label }),
    });
    await expect(heading.getByRole("row")).toHaveCount(1);
    await expect(
      tables.filter({ hasText: group }).getByRole("columnheader"),
    ).toHaveCount(0);
  }
  await expect(tables).toHaveCount(19);
  const process = tables.filter({ hasText: "体检步骤" });
  await expect(process.getByRole("columnheader")).toHaveCount(6);
  await expect(process.getByRole("cell", { name: "签到" })).toBeVisible();
  const schedule = tables.filter({ hasText: "实践环节" });
  const schedulePanel = schedule.locator("..");
  await expect(schedulePanel).toHaveClass(/\bpublication-table-text-columns\b/);
  await expect(article.locator(".publication-table-text-columns")).toHaveCount(
    1,
  );
  await expect(schedule.getByRole("columnheader")).toHaveText([
    "实践环节",
    "活动日期",
    "工作地点",
    "形式",
    "现场安排",
  ]);
  await expect(
    schedule.locator("tbody tr").first().getByRole("cell"),
  ).toHaveText([
    "签到",
    "2026年6月29日",
    /^校区教学大楼\s*第一会议室$/,
    "线下",
    description,
  ]);
  await expect(schedule.locator("td > br")).toHaveCount(2);
  const booking = tables.filter({ hasText: "报名方式" });
  await expect(booking.getByRole("link").first()).toHaveAttribute(
    "href",
    linkedFormat,
  );
  await expect(booking.locator("td > br")).toHaveCount(2);
  const information = tables.filter({
    has: page.getByRole("columnheader", { name: "负责单位", exact: true }),
  });
  const matrix = tables.filter({
    has: page.getByRole("columnheader", { name: "组别", exact: true }),
  });
  const matrixPanel = matrix.locator("..");
  await expect(information.locator("..")).toHaveClass(
    /\bpublication-table-short-labels\b/,
  );
  await expect(article.locator(".publication-table-short-labels")).toHaveCount(
    1,
  );
  await expect(matrixPanel).toHaveClass(/\bpublication-table-short-matrix\b/);
  await expect(article.locator(".publication-table-short-matrix")).toHaveCount(
    1,
  );
  await expect(
    information.getByRole("link", { name: "阅读原文" }),
  ).toHaveAttribute("href", linkedFormat);
  await expect(matrix.locator("td strong br")).toHaveCount(1);
  const identifiers = tables.filter({ hasText: "识别号" });
  await expect(
    identifiers.getByRole("cell", { name: /^12345\s*67$/ }),
  ).toHaveCount(1);
  await expect(identifiers.locator("td > br")).toHaveCount(1);
  await expect(
    tables
      .filter({ hasText: "推荐链接" })
      .getByRole("link", { name: "参考资料" }),
  ).toHaveAttribute("href", linkedFormat);

  for (const width of [1280, 390, 320]) {
    await page.setViewportSize({ width, height: 844 });
    await expect
      .poll(() =>
        joined.evaluate((table) => {
          const panel = table.closest(".publication-table");
          const headers = Array.from(table.querySelectorAll("thead th"));
          const cells = Array.from(
            table.querySelectorAll("tbody tr:first-child td"),
          );
          if (!panel || headers.length !== 5 || cells.length !== 5)
            return false;
          const edge = panel.getBoundingClientRect();
          return (
            panel.scrollWidth <= panel.clientWidth + 1 &&
            document.documentElement.scrollWidth <= window.innerWidth &&
            headers.every((head, i) => {
              const h = head.getBoundingClientRect();
              const c = cells[i].getBoundingClientRect();
              return (
                h.left >= edge.left &&
                h.right <= edge.right + 1 &&
                Math.abs(h.left - c.left) < 1 &&
                Math.abs(h.right - c.right) < 1
              );
            })
          );
        }),
      )
      .toBe(true);
    await expect
      .poll(() =>
        schedule.evaluate((table) => {
          const panel = table.closest(".publication-table");
          const cells = Array.from(table.querySelectorAll("thead th"));
          if (!panel || cells.length !== 5) return false;
          const isNarrow = window.innerWidth < 768;
          const edge = panel.getBoundingClientRect();
          return (
            getComputedStyle(table).tableLayout ===
              (isNarrow ? "fixed" : "auto") &&
            panel.scrollWidth > panel.clientWidth + 1 === isNarrow &&
            document.documentElement.scrollWidth <= window.innerWidth &&
            cells
              .slice(0, 4)
              .every(
                (cell) => cell.getBoundingClientRect().right <= edge.right + 1,
              ) &&
            (!isNarrow || cells[4].getBoundingClientRect().width > 200)
          );
        }),
      )
      .toBe(true);
    await expect(
      information.getByRole("cell", { name: "活动说明", exact: true }),
    ).toHaveCSS("vertical-align", width < 768 ? "top" : "middle");
    await expect
      .poll(() =>
        matrixPanel.evaluate((panel) => ({
          scrolls: panel.scrollWidth > panel.clientWidth + 1,
          overflow: getComputedStyle(panel).overflowX,
        })),
      )
      .toEqual({ scrolls: width < 768, overflow: "auto" });
  }
  await expect(schedulePanel).toHaveAttribute("tabindex", "0");
  await schedulePanel.press("ArrowRight");
  await expect
    .poll(() => schedulePanel.evaluate((node) => node.scrollLeft))
    .toBeGreaterThan(0);
  await expect(matrixPanel).toHaveAttribute("tabindex", "0");
  await matrixPanel.press("ArrowRight");
  await expect
    .poll(() => matrixPanel.evaluate((node) => node.scrollLeft))
    .toBeGreaterThan(0);
  const wide = process.locator("..");
  await expect(wide).toHaveAttribute("tabindex", "0");
  await wide.press("ArrowRight");
  await expect
    .poll(() => wide.evaluate((node) => node.scrollLeft))
    .toBeGreaterThan(0);
});

test("name legacy downloads from file metadata and article labels even with remote editor icons", async ({
  page,
  request,
}) => {
  const id = randomUUID();
  const host = "legacy-notice.example";
  const origin = `https://${host}/${id}`;
  const icon = `https://${host}/_ueditor/themes/default/images/icon_pdf.gif`;
  const photo = `${origin}/icon_pdf.gif`;
  const title = "报名表.pdf";
  const files = ["a", "b"].map((key) => ({
    bytes: Buffer.from(`%PDF-1.7\n${id}-${key}`),
    kind: "asset",
    sourceUrl: `${origin}/${key}.pdf`,
    filename: title,
    contentType: "application/pdf",
  }));
  const [first, second] = files.map((f) => f.sourceUrl);
  const codedTitle = "青年教师教学基本功竞赛报名表";
  const captionWithBrackets = "境内大学本科生交流项目申请表";
  const repeatedCaption = "本科生海外研修项目报名表";
  const legacyCases: [
    stem: string,
    label: string,
    expected: string,
    sourceSuffix?: string,
    authoredName?: string,
    storedName?: string,
  ][] = [
    ["fujian2", "附件2 班集体联络人信息表", "附件2 班集体联络人信息表"],
    ["WechatIMG106", "项目海报", "项目海报"],
    ["gz", "《考场规则》", "考场规则"],
    ["2014bstjx", "教授推荐书原件", "教授推荐书原件"],
    ["LAMSOT", "巡天观测系统", "LAMSOT"],
    ["fujian3", "点击下载", "fujian3"],
    ["fujian4", "申请信息表.exe", "fujian4"],
    ["fujian5", "招生简章", "fujian5"],
    ["abcdef123456", "音频", "音频"],
    ["20130322f5", codedTitle, codedTitle, ".doc"],
    ["20130322f12", "青年教师教学竞赛教案模板", "青年教师教学竞赛教案模板"],
    ["20131009f4", "4.竞赛流程和评分方法", "竞赛流程和评分方法"],
    ["20131009f6", "竞赛报名名额分配表", "竞赛报名名额分配表"],
    ["20120911f2", "英语四、六级考试诚信承诺书", "英语四、六级考试诚信承诺书"],
    ["20121219f2dx", "本科英语期末考试安排表", "本科英语期末考试安排表"],
    [
      "20130225f1",
      "《视频公开课建设规范》（2013年版）",
      "视频公开课建设规范（2013年版）",
    ],
    ["20130522f2", "附件2：暑期学校报名情况汇总表", "暑期学校报名情况汇总表"],
    ["cxcy2012hz", "创新训练项目汇总表", "创新训练项目汇总表"],
    ["20130412f1", "提交竞赛评分表", "20130412f1"],
    ["20130412f2", "请看本科生学习计划表", "20130412f2"],
    ["20130412f3", "1.附件：项目相关名单", "20130412f3"],
    ["2012c9sq", `《${captionWithBrackets}》`, captionWithBrackets],
    [
      "sqjlsq2014",
      "本科生参加暑期交流项目申请表",
      "本科生参加暑期交流项目申请表",
    ],
    ["20131009f5", "项目申请表", "20131009f5"],
    ["20140322f5", "填写附后的境外研修项目报名表", "20140322f5"],
    ["20140831f1", repeatedCaption, "20140831f1"],
    ["20140831f2", `《${repeatedCaption}》`, "20140831f2"],
    ["20140725f1", "本科生境内学期交流项目申请表", "20140725f1"],
    ["20140206f1", "本科生/海外交流项目申请表", "20140206f1"],
    [
      "20150321f1",
      "海外交换学生报名申请表",
      "原存项目资料",
      ".pdf",
      "原存项目资料.pdf",
    ],
    [
      "20130906cet4bm",
      "全国大学英语四、六级考试报名信息卡",
      "全国大学英语四、六级考试报名信息卡",
      ".docx",
      undefined,
      "20130906cet4bm.docx",
    ],
    [
      "20130906cet4cl",
      "参加大学英语四、六级考试诚信承诺书",
      "参加大学英语四、六级考试诚信承诺书",
      ".docx",
      undefined,
      "20130906cet4cl.docx",
    ],
    [
      "tp32sq",
      "中国科学技术大学-美国天普大学“3+2”模式学士-硕士双学位联合培养项目申请表",
      "中国科学技术大学-美国天普大学“3+2”模式学士-硕士双学位联合培养项目申请表",
      ".doc",
      undefined,
      "tp32sq.doc",
    ],
    [
      "2014USTC-UCLAf1",
      "2014年UCLA CSST暑期项目介绍",
      "2014年UCLA CSST暑期项目介绍",
      ".pdf",
      undefined,
      "2014USTC-UCLAf1.pdf",
    ],
    [
      "2014USTC-UCLAf2",
      "USTC-UCLA暑期研究项目申请表",
      "USTC-UCLA暑期研究项目申请表",
      ".doc",
      undefined,
      "2014USTC-UCLAf2.doc",
    ],
    [
      "20150331utwente-sq",
      "《中国科学技术大学-荷兰特文特大学“3+2”模式学士-硕士双学位联合培养项目申请表》",
      "中国科学技术大学-荷兰特文特大学“3+2”模式学士-硕士双学位联合培养项目申请表",
      ".doc",
      undefined,
      "20150331utwente-sq.doc",
    ],
    [
      "20121113f3",
      "“学籍清理简况”及《学籍管理规定》告知书",
      "“学籍清理简况”及《学籍管理规定》告知书",
      ".doc",
      undefined,
      "20121113f3.doc",
    ],
    [
      "20130527f2",
      "第四届C9暑期学校报名汇总表-院系",
      "第四届C9暑期学校报名汇总表-院系",
      ".doc",
      undefined,
      "20130527f2.doc",
    ],
    [
      "hwjicl",
      "中国科学技术大学本科生赴海外参加交流项目承诺书",
      "中国科学技术大学本科生赴海外参加交流项目承诺书",
      ".doc",
      undefined,
      "hwjicl.doc",
    ],
    [
      "abc123cn",
      "中国科学技术大学暑期项目申请表",
      "abc123cn",
      ".pdf",
      undefined,
      "abc123cn.pdf",
    ],
    [
      "CET4EN",
      "大学英语四级考试报名信息卡",
      "CET4EN",
      ".pdf",
      undefined,
      "CET4EN.pdf",
    ],
    ["H5-PC", "校园活动报名表", "H5-PC", ".pdf", undefined, "H5-PC.pdf"],
    [
      "Office2016",
      "Office 2016软件使用指南",
      "Office2016",
      ".pdf",
      undefined,
      "Office2016.pdf",
    ],
    ["tp43jl", "课程简述-英文", "tp43jl", ".pdf", undefined, "tp43jl.pdf"],
    [
      "tp36sq",
      "交流项目-学生申请表",
      "交流项目-学生申请表",
      ".pdf",
      undefined,
      "tp36sq.pdf",
    ],
    ["tp37sq", "《交流项目报名表", "tp37sq", ".pdf", undefined, "tp37sq.pdf"],
    [
      "20140412f9",
      "本科生交流项目申请表",
      "20140412f9",
      ".pdf",
      undefined,
      "20140412f9.pdf",
    ],
    [
      "2010_DBMD_ApplicationForm",
      "国际双学位联合培养项目申请表",
      "2010_DBMD_ApplicationForm",
    ],
  ];
  const legacy = legacyCases.map(
    ([
      stem,
      label,
      expected,
      sourceSuffix = ".pdf",
      authoredName,
      storedName,
    ]) => ({
      sourceUrl: `${origin}/${stem}${sourceSuffix}`,
      bytes: Buffer.from(`%PDF-1.7\n${id}-${stem}`),
      label,
      authoredName,
      storedName,
      expected: `${expected}.pdf`,
    }),
  );
  const reportTitle = "示例校友会2019年校友工作年报（分享版）";
  const annualReports = [
    {
      source: "xiaoyoulianhehui2019nianxiaoyougongzuonianbao",
      label: reportTitle,
      expected: reportTitle,
    },
    {
      source: "jiaoyuxuehui2018nianhuodonggongzuonianbao",
      label: "教育学会2019年活动工作年报（公开版）",
    },
    {
      source: "zixunzhongxin2019nianfuwugongzuonianbao",
      label: "咨询中心2019年服务工作年报（公开版）",
      title: "咨询中心2019年服务工作年报（修订版）",
    },
    {
      source: "jiaoyujijinhui2019nianjianzenggongzuonianbao",
      label: "教育基金会2019年捐赠工作年报（分享版）",
      alternateLabel: "教育基金会2019年捐赠工作年报（完整版）",
    },
    {
      source: "AlumniAnnualReport2019",
      label: "校友联谊会2019年公共活动年报",
    },
    {
      source: "fuwujijin2019nianzhiyuangongzuonianbao",
      label: "服务基金2019年志愿工作年报（分享版）",
      authoredName: "Reviewed Volunteer Report",
    },
  ].map(
    ({
      source,
      label,
      title = label,
      alternateLabel,
      authoredName,
      expected = authoredName ?? source,
    }) => {
      const bytes = Buffer.from(`%PDF-1.7\n${id}-annual-${source}`);
      return {
        label,
        title,
        alternateLabel,
        expected: `${expected}.pdf`,
        sourceUrl: `${origin}/${source}.pdf`,
        filename: `${authoredName ?? digest(bytes)}.pdf`,
        bytes,
      };
    },
  );
  const mp4Header = "\x00\x00\x00\x20ftypisom\x00\x00\x02\x00isomiso2avc1mp41";
  const recordings = [
    ["视频", "", "mp4"],
    ["视频", "", "mp4"],
    ["校友访谈", "校友访谈", "mp4"],
    ["音频", "", "mp3"],
    ["音频", "校园广播", "mp3", "校园广播.mp3"],
    ["音频（讲座回放）", "音频（讲座回放）", "mp3"],
    ["音频", "节目单", "mp3", "", "节目单.mp3"],
  ].map(([label, name, extension, filename, linkTitle], index) => {
    const audio = extension === "mp3";
    const header = audio
      ? "ID3\x03\x00\x00\x00\x00\x00\x00\xff\xfb\x90\x64"
      : mp4Header;
    const bytes = Buffer.from(`${header}${id}-${index}`, "latin1");
    const position = files.length + legacy.length + index + 1;
    return {
      label,
      linkTitle,
      bytes,
      contentType: audio ? "audio/mpeg" : "video/mp4",
      filename: filename || `${digest(bytes)}.${extension}`,
      sourceUrl: `${origin}/${digest(bytes)}.${extension}?e=.${extension}`,
      expected: `${name || `报名通知 - ${position}`}.${extension}`,
    };
  });
  const timestamp = "视频: 微信视频2025-07-15_175141_443.mp4";
  const datedDescription = "视频: 微信视频2025-07-15_175141_443 课程回顾.mp4";
  const verifiedVideoLabels = [
    {
      path: "timestamp.mp4",
      caption: timestamp,
      expected: "报名通知.mp4",
      label: "报名通知.mp4",
    },
    {
      path: "described.mp4",
      caption: datedDescription,
      expected: "视频 微信视频2025-07-15_175141_443 课程回顾.mp4",
    },
    {
      path: "authored.mp4",
      caption: timestamp,
      filename: "课程录影原件.mp4",
      expected: "课程录影原件.mp4",
    },
    {
      path: "instructions.pdf",
      caption: "考生双机位复试操作说明（2021年硕士招生）.pdf",
      expected: "考生双机位复试操作说明（2021年硕士招生）.mp4",
      label: "考生双机位复试操作说明（2021年硕士招生）.mp4",
    },
    {
      path: "other.pdf",
      caption: "其他材料.pdf",
      title: "实际示范录像.mp4",
      expected: "实际示范录像.mp4",
    },
  ].map(({ path, caption, filename, title, expected, label = caption }) => {
    const bytes = Buffer.from(`${mp4Header}${id}-${path}`, "latin1");
    return {
      caption: caption.replaceAll("_", "\\_"),
      label,
      title,
      sourceUrl: `${origin}/${path}`,
      contentType: path.endsWith(".pdf") ? "application/pdf" : "video/mp4",
      filename: filename ?? `${digest(bytes)}.mp4`,
      expected,
      bytes,
    };
  });
  const wrappedFiles = ["named", "unnamed"].map((key) => {
    const bytes = Buffer.from(`%PDF-1.7\n${id}-wrapper-${key}`);
    const filename = `${digest(bytes)}.pdf`;
    return {
      bytes,
      kind: "asset",
      sourceUrl: `${origin}/${filename}`,
      filename,
      contentType: "application/pdf",
    };
  });
  const [wrappedNamed, wrappedUnnamed] = wrappedFiles;
  const unknownBytes = Buffer.from(`\x00\xff\x00\xff${id}`, "latin1");
  const unknownFilename = `${digest(unknownBytes)}.bin`;
  const unknownUrl = `${origin}/${unknownFilename}`;
  const wrappedTitle = "申请流程.pdf";
  const wrappersMarkdown = [
    `《[文件](${first})》`,
    `（另附[文件](${second})）`,
    `（另附[文件](${wrappedNamed.sourceUrl} "${wrappedTitle}")）`,
    `（另附[文件](${wrappedUnnamed.sourceUrl})）`,
    `和《[文件](${origin}/fujian3.pdf)》，`,
    `还有《[文件](${wrappedUnnamed.sourceUrl})》和《[文件](${unknownUrl})》，`,
    `请阅读[文件](${first})和《[文件](${origin}/unarchived.pdf)》。`,
  ].join("");
  const markdown = [
    `[![](${icon})](${first})[${title}](${second})`,
    `![](${icon})[查看表格](${first})`,
    `[![](${photo})](${first} "点击封面")`,
    `[![招生简章封面](${origin}/cover.jpg)](${second})`,
    `[![](${icon}?preview=1)](${origin}/more)`,
    ...legacy.map(({ label, sourceUrl }) => `[${label}](${sourceUrl})`),
    `[交流项目材料清单](${origin}/20140412f9.pdf)`,
    `[复试通知](${origin}/fujian5.pdf)`,
    `[${captionWithBrackets}](${origin}/2012c9sq.pdf)`,
    `[本科生境内校外毕业设计申请表](${origin}/20140725f1.pdf)`,
    ...recordings.map(
      ({ label, sourceUrl, linkTitle }) =>
        `[${label}](${sourceUrl}${linkTitle ? ` "${linkTitle}"` : ""})`,
    ),
    ...verifiedVideoLabels.map(
      ({ caption, sourceUrl, title }) =>
        `[${caption}](${sourceUrl}${title ? ` "${title}"` : ""})`,
    ),
    `[视频](${verifiedVideoLabels[0].sourceUrl})`,
    `[未归档视频.pdf](${origin}/unarchived-recording.pdf)`,
    ...annualReports.flatMap(({ label, title, sourceUrl, alternateLabel }) => [
      `[${label}](${sourceUrl} "${title}")`,
      ...(alternateLabel
        ? [`[${alternateLabel}](${sourceUrl} "${alternateLabel}")`]
        : []),
    ]),
    wrappersMarkdown,
  ].join("\n\n");
  const data = [
    {
      kind: "body_markdown",
      contentType: "text/markdown",
      bytes: Buffer.from(markdown),
    },
    ...files,
    ...legacy.map(({ sourceUrl, bytes, authoredName, storedName }) => ({
      kind: "asset",
      contentType: "application/pdf",
      filename: authoredName ?? storedName ?? `${digest(bytes)}.pdf`,
      sourceUrl,
      bytes,
    })),
    ...[...recordings, ...verifiedVideoLabels].map(
      ({ contentType, filename, sourceUrl, bytes }) => ({
        kind: "asset",
        contentType,
        filename,
        sourceUrl,
        bytes,
      }),
    ),
    ...annualReports.map(({ filename, sourceUrl, bytes }) => ({
      kind: "asset",
      contentType: "application/pdf",
      filename,
      sourceUrl,
      bytes,
    })),
    ...wrappedFiles,
    {
      bytes: unknownBytes,
      kind: "asset",
      sourceUrl: unknownUrl,
      filename: unknownFilename,
      contentType: "application/octet-stream",
    },
  ];
  const objects = data.map(({ bytes, ...object }) => ({
    ...object,
    size: bytes.length,
    sha256: digest(bytes),
  }));
  const headers = {
    "X-Publication-Ingestion-Secret": "local-publication-workflow",
  };
  const observedAt = "2026-12-01";
  const batch = await request.post("/api/ingestion/publications/batches", {
    headers,
    data: {
      protocolVersion: "1",
      producerVersion: "playwright",
      clientRunId: id,
      batchId: id,
      observedAt,
      sources: [{ id, name: "教务处", allowedHosts: [host] }],
      items: [
        {
          sourceId: id,
          canonicalUrl: origin,
          title: "报名通知",
          publicationType: "notice",
          observedAt,
          revisionHash: digest(id),
          imageSources: {},
          objects,
        },
      ],
    },
  });
  await expect(batch).toBeOK();
  const [{ publicationId }] = (await batch.json()).results;
  const plan = await request.post("/api/ingestion/publications/objects/plan", {
    headers,
    data: {
      batchId: id,
      objects: objects.map(({ kind, sha256 }) => ({ kind, sha256 })),
    },
  });
  await expect(plan).toBeOK();
  for (const entry of (await plan.json()).objects) {
    const file = data.find((f) => digest(f.bytes) === entry.sha256);
    await expect(
      await request.put(entry.uploadUrl, {
        headers: { ...headers, ...entry.requiredHeaders },
        data: file?.bytes,
      }),
    ).toBeOK();
  }

  const coded = legacy.find(({ label }) => label === codedTitle);
  if (!coded) throw new Error("Missing coded download fixture");
  const direct = await request.get(
    `/api/publications/objects/asset/${digest(coded.bytes)}?publication=${publicationId}`,
  );
  await expect(direct).toBeOK();
  expect(
    decodeURIComponent(
      direct.headers()["content-disposition"].split("filename*=UTF-8''")[1],
    ),
  ).toBe(`${codedTitle}.pdf`);
  const annualUrl = `/api/publications/objects/asset/${digest(annualReports[0].bytes)}?publication=${publicationId}`;
  const directAnnual = await request.get(annualUrl);
  await expect(directAnnual).toBeOK();
  expect(
    decodeURIComponent(
      directAnnual
        .headers()
        ["content-disposition"].split("filename*=UTF-8''")[1],
    ),
  ).toBe(`${reportTitle}.pdf`);

  const requests: string[] = [];
  await page.route(`https://${host}/**`, (route) => {
    requests.push(route.request().url());
    return route.abort();
  });
  await page.goto(`/news/${publicationId}`);
  const article = page.locator(".publication-body");
  const links = article.locator("p").first().getByRole("link");
  await expect(links).toHaveText([title, "报名表 (2).pdf"]);
  for (const [i, file] of files.entries()) {
    await expect(links.nth(i)).toHaveAttribute(
      "href",
      `/api/publications/objects/asset/${digest(file.bytes)}?publication=${publicationId}`,
    );
    await expect(links.nth(i)).toHaveAttribute(
      "download",
      i === 0 ? title : "报名表 (2).pdf",
    );
  }
  const conflictingCode = legacy.find(({ sourceUrl }) =>
    sourceUrl.endsWith("/20140412f9.pdf"),
  );
  if (!conflictingCode) throw new Error("Missing conflicting code fixture");
  const conflictingLink = article.getByRole("link", {
    name: "交流项目材料清单",
  });
  await expect(conflictingLink).toHaveAttribute(
    "download",
    conflictingCode.expected,
  );
  await expect(article.getByRole("link", { name: "查看表格" })).toHaveAttribute(
    "download",
    title,
  );
  await expect(article.locator(`img[src="${icon}"]`)).toHaveCount(0);
  const cover = article.locator(`a[download]:has(> img[src="${photo}"])`);
  await expect(cover).toHaveText(title);
  await expect(cover).toHaveAccessibleName(title);
  await expect(cover).toHaveAttribute(
    "href",
    `/api/publications/objects/asset/${digest(files[0].bytes)}?publication=${publicationId}`,
  );
  await expect(cover).toHaveAttribute("download", title);
  const described = article.getByRole("link", { name: "招生简章封面" });
  await expect(described).toHaveText("");
  await expect(described.locator("img")).toHaveAttribute("alt", "招生简章封面");
  await expect(article.locator(`a[href="${origin}/more"] img`)).toHaveAttribute(
    "src",
    `${icon}?preview=1`,
  );
  expect(requests).not.toContain(icon);
  const wrappers = article.locator("p").last();
  await expect(wrappers).toHaveText(
    `《${title}》（另附报名表 (2).pdf）（另附${wrappedTitle}）（另附PDF 文件（1））和《PDF 文件（2）》，还有《PDF 文件（1）》和《文件》，请阅读文件和《文件》。`,
  );
  const wrapperLinks = wrappers.getByRole("link");
  await expect(wrapperLinks).toHaveText([
    title,
    "报名表 (2).pdf",
    wrappedTitle,
    "PDF 文件（1）",
    "PDF 文件（2）",
    "PDF 文件（1）",
    "文件",
    "文件",
    "文件",
  ]);
  await expect(wrapperLinks.nth(1)).toHaveAttribute(
    "download",
    "报名表 (2).pdf",
  );
  await expect(wrapperLinks.nth(2)).toHaveAttribute("download", wrappedTitle);
  await expect(wrapperLinks.nth(3)).toHaveAttribute(
    "href",
    `/api/publications/objects/asset/${digest(wrappedUnnamed.bytes)}?publication=${publicationId}`,
  );
  await expect(wrapperLinks.nth(5)).toHaveAttribute(
    "href",
    `/api/publications/objects/asset/${digest(wrappedUnnamed.bytes)}?publication=${publicationId}`,
  );
  await expect(wrapperLinks.nth(6)).toHaveAttribute(
    "href",
    `/api/publications/objects/asset/${digest(unknownBytes)}?publication=${publicationId}`,
  );
  await expect(wrapperLinks.nth(7)).toHaveAttribute("download", title);
  await expect(wrapperLinks.nth(8)).toHaveAttribute(
    "href",
    `${origin}/unarchived.pdf`,
  );
  await expect(wrapperLinks.nth(8)).not.toHaveAttribute("download");
  const detail = await request.get(`/api/publications/${publicationId}`);
  await expect(detail).toBeOK();
  const { revision } = await detail.json();
  expect(revision.bodyMarkdown).toBe(markdown);
  const attachments = revision.objects;
  for (const { label, expected, bytes } of [
    ...legacy,
    ...recordings,
    ...verifiedVideoLabels,
    ...annualReports,
  ]) {
    const url = `/api/publications/objects/asset/${digest(bytes)}?publication=${publicationId}`;
    const link = article.locator(`a[href="${url}"]`).first();
    await expect(link).toHaveText(label);
    await expect(link).toHaveAttribute("download", expected);
    expect(attachments).toContainEqual(
      expect.objectContaining({ url, filename: expected }),
    );
    const listed = page.locator(`section li a[href="${url}"][download]`);
    await expect(listed).toHaveAttribute("download", expected);
    await expect(listed).toContainText(expected);
    const download = await request.get(url);
    await expect(download).toBeOK();
    expect(
      decodeURIComponent(
        download.headers()["content-disposition"].split("filename*=UTF-8''")[1],
      ),
    ).toBe(expected);
    expect(await download.body()).toEqual(bytes);
  }
  const timestampPath = `/api/publications/objects/asset/${digest(verifiedVideoLabels[0].bytes)}?publication=${publicationId}`;
  await expect(article.locator(`a[href="${timestampPath}"]`)).toHaveText([
    "报名通知.mp4",
    "视频",
  ]);
  const missingRecording = article.getByRole("link", {
    name: "未归档视频.pdf",
    exact: true,
  });
  await expect(missingRecording).toHaveAttribute(
    "href",
    `${origin}/unarchived-recording.pdf`,
  );
  await expect(missingRecording).not.toHaveAttribute("download");
  for (const { bytes, expected } of [
    verifiedVideoLabels[0],
    verifiedVideoLabels[3],
  ]) {
    const path = `/api/publications/objects/asset/${digest(bytes)}?publication=${publicationId}`;
    const link = article
      .locator(`a[href="${path}"][download="${expected}"]`)
      .first();
    const pending = page.waitForEvent("download");
    await link.click();
    const saved = await pending;
    expect(saved.suggestedFilename()).toBe(expected);
    expect(await saved.failure()).toBeNull();
  }
  const report = article.locator(`a[href="${annualUrl}"]`);
  await expect(report).toHaveAttribute("title", reportTitle);
  const pending = page.waitForEvent("download");
  await report.click();
  const saved = await pending;
  expect(saved.suggestedFilename()).toBe(`${reportTitle}.pdf`);
  expect(await saved.failure()).toBeNull();
});

test("keep whole article titles for unnamed downloads across the reader and saved file", async ({
  page,
  request,
}) => {
  const run = randomUUID();
  const host = "recording-names.example";
  const origin = `https://${host}/${run}`;
  const englishTitle =
    "USTC Scientists Constructs a Multiplexed Quantum Repeater Based on Absorptive Quantum Memories";
  const chinesePrefix = "量子通信领域近期研究进展".repeat(5);
  const opening =
    "Multiplexed quantum repeater research with absorptive memories ";
  const wholeWords = `${opening.repeat(2)}Quantum repeaters preserve transmitted signals over`;
  const cases = [
    { title: englishTitle, expected: [englishTitle] },
    {
      title: `${chinesePrefix}𠮷續篇`,
      expected: [`${chinesePrefix} - 1`, `${chinesePrefix} - 2`],
    },
    { title: `${wholeWords} extended distances`, expected: [wholeWords] },
    { title: `research.exe ${"z".repeat(180)}`, expected: ["Attachment"] },
    { title: `CON ${"z".repeat(180)}`, expected: ["Attachment"] },
  ];
  const clips = [1, 2].map((index) => {
    const bytes = Buffer.from(
      `\x00\x00\x00\x20ftypisom\x00\x00\x02\x00isomiso2avc1mp41${run}-${index}`,
    );
    const sha256 = digest(bytes);
    return {
      bytes,
      kind: "asset",
      filename: `${sha256}.mp4`,
      sourceUrl: `${origin}/${sha256}.mp4?e=.mp4`,
      contentType: "video/mp4",
      size: bytes.length,
      sha256,
    };
  });
  const documents = [1, 2].map((count) => {
    const markdown = clips
      .slice(0, count)
      .map(({ sourceUrl }) => `[视频](${sourceUrl})`)
      .join("\n\n");
    const bytes = Buffer.from(markdown);
    return {
      kind: "body_markdown",
      contentType: "text/markdown",
      size: bytes.length,
      sha256: digest(bytes),
      bytes,
    };
  });
  const headers = {
    "X-Publication-Ingestion-Secret": "local-publication-workflow",
  };
  const observedAt = "2026-12-01";
  const batch = await request.post("/api/ingestion/publications/batches", {
    headers,
    data: {
      protocolVersion: "1",
      producerVersion: "playwright",
      clientRunId: run,
      batchId: run,
      observedAt,
      sources: [{ id: run, name: "物理学院", allowedHosts: [host] }],
      items: cases.map(({ title, expected }, index) => ({
        sourceId: run,
        canonicalUrl: `${origin}/article/${index}`,
        title,
        publicationType: "news",
        observedAt,
        revisionHash: digest(`${run}/${index}`),
        imageSources: {},
        objects: [
          documents[expected.length - 1],
          ...clips.slice(0, expected.length),
        ].map(({ bytes, ...object }) => object),
      })),
    },
  });
  await expect(batch).toBeOK();
  const { results } = await batch.json();
  const files = [...documents, ...clips];
  const plan = await request.post("/api/ingestion/publications/objects/plan", {
    headers,
    data: {
      batchId: run,
      objects: files.map(({ kind, sha256 }) => ({ kind, sha256 })),
    },
  });
  await expect(plan).toBeOK();
  for (const entry of (await plan.json()).objects) {
    await expect(
      await request.put(entry.uploadUrl, {
        headers: { ...headers, ...entry.requiredHeaders },
        data: files.find(({ sha256 }) => sha256 === entry.sha256)?.bytes,
      }),
    ).toBeOK();
  }

  for (const [index, { title, expected }] of cases.entries()) {
    const { publicationId } = results[index];
    const downloads = expected.map((stem, position) => ({
      filename: `${stem}.mp4`,
      href: `/api/publications/objects/asset/${clips[position].sha256}?publication=${publicationId}`,
      bytes: clips[position].bytes,
    }));
    for (const { filename, href, bytes } of downloads) {
      const response = await request.get(href);
      await expect(response).toBeOK();
      expect(
        decodeURIComponent(
          response
            .headers()
            ["content-disposition"].split("filename*=UTF-8''")[1],
        ),
      ).toBe(filename);
      expect(await response.body()).toEqual(bytes);
    }
    const detail = await request.get(`/api/publications/${publicationId}`);
    await expect(detail).toBeOK();
    expect((await detail.json()).revision).toMatchObject({
      title,
      bodyMarkdown: documents[expected.length - 1].bytes.toString(),
      objects: expect.arrayContaining(
        downloads.map(({ href, filename }) =>
          expect.objectContaining({ url: href, filename }),
        ),
      ),
    });

    await page.goto(`/news/${publicationId}`);
    for (const { filename, href } of downloads) {
      const link = page.locator(`.publication-body a[href="${href}"]`);
      await expect(link).toHaveText("视频");
      await expect(link).toHaveAttribute("download", filename);
      const listed = page.locator(`section li a[href="${href}"][download]`);
      await expect(listed).toContainText(filename);
      await expect(listed).toHaveAttribute("download", filename);
      const pending = page.waitForEvent("download");
      await link.click();
      const download = await pending;
      expect(download.suggestedFilename()).toBe(filename);
      expect(await download.failure()).toBeNull();
    }
  }
});

test("show a cover-only publication without an empty-body message", async ({
  page,
  request,
}) => {
  const run = randomUUID();
  const host = "article-photos.example";
  const origin = `https://${host}/${run}`;
  const photographs = ["statue", "plaque"].map((name) => {
    const url = `${origin}/${name}.png`;
    const hash = digest(url);
    return { url, hash, path: `/api/publications/images/${hash}` };
  });
  const titles = ["校园塑像", "校园图集", "无正文记录"];
  const documents = [1, 2].map((count) => {
    const markdown = photographs
      .slice(0, count)
      .map(({ path }) => `![](${path})`)
      .join("\n\n");
    return { markdown, sha256: digest(markdown) };
  });
  const png = Buffer.from(
    "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAIAAACQd1PeAAAADElEQVR4nGNY5KIAAAKSAQdM4segAAAAAElFTkSuQmCC",
    "base64",
  );
  const headers = {
    "X-Publication-Ingestion-Secret": "local-publication-workflow",
  };
  const observedAt = "2026-12-01";
  const batch = await request.post("/api/ingestion/publications/batches", {
    headers,
    data: {
      protocolVersion: "1",
      producerVersion: "playwright",
      clientRunId: run,
      batchId: run,
      observedAt,
      sources: [{ id: run, name: "校园图片", allowedHosts: [host] }],
      items: titles.map((title, index) => {
        const document = documents[index];
        return {
          sourceId: run,
          canonicalUrl: `${origin}/${index}`,
          sourcePageUrl: `${origin}/${index}`,
          title,
          publicationType: "news",
          observedAt,
          revisionHash: digest(`${run}/${index}`),
          imageSources: Object.fromEntries(
            photographs
              .slice(0, index === 1 ? 2 : 1)
              .map(({ hash, url }) => [hash, url]),
          ),
          objects: document
            ? [
                {
                  kind: "body_markdown",
                  contentType: "text/markdown",
                  sha256: document.sha256,
                  size: Buffer.byteLength(document.markdown),
                },
              ]
            : [],
        };
      }),
    },
  });
  await expect(batch).toBeOK();
  const { results } = await batch.json();
  const plan = await request.post("/api/ingestion/publications/objects/plan", {
    headers,
    data: {
      batchId: run,
      objects: documents.map(({ sha256 }) => ({
        kind: "body_markdown",
        sha256,
      })),
    },
  });
  await expect(plan).toBeOK();
  for (const entry of (await plan.json()).objects) {
    await expect(
      await request.put(entry.uploadUrl, {
        headers: { ...headers, ...entry.requiredHeaders },
        data: documents.find(({ sha256 }) => sha256 === entry.sha256)?.markdown,
      }),
    ).toBeOK();
  }
  for (const { hash } of photographs) {
    await expect(
      await request.put(`/api/ingestion/publications/images/${hash}`, {
        headers: {
          ...headers,
          "Content-Type": "image/png",
          "Content-Length": String(png.length),
          "X-Content-SHA256": digest(png),
        },
        data: png,
      }),
    ).toBeOK();
  }

  const emptyBody = page.getByText(
    /^(暂无正文。|No body text is available\.)$/,
  );
  const images = page.locator('img[src^="/api/publications/images/"]');
  for (const [index, title] of titles.entries()) {
    const { publicationId } = results[index];
    const detail = await request.get(`/api/publications/${publicationId}`);
    await expect(detail).toBeOK();
    const document = documents[index];
    const { renderedBodyHtml, revision } = await detail.json();
    expect(revision.bodyMarkdown).toBe(document?.markdown ?? null);
    expect((renderedBodyHtml.match(/<img\b/g) ?? []).length).toBe(
      document ? index + 1 : 0,
    );

    await page.goto(`/news/${publicationId}`);
    await expect(page.getByRole("heading", { name: title })).toBeVisible();
    if (document) {
      await expect(emptyBody).toBeHidden();
      await expect(images).toHaveCount(index + 1);
      const cover = page.locator(`a[href="${photographs[0].path}"]`);
      await expect(cover.getByRole("img", { name: title })).toHaveJSProperty(
        "naturalWidth",
        1,
      );
      await expect(page.locator(".publication-body img")).toHaveCount(index);
      if (index === 1) {
        await expect(page.locator(".publication-body img")).toHaveAttribute(
          "src",
          photographs[1].path,
        );
      }
    } else {
      await expect(emptyBody).toBeVisible();
      await expect(images).toHaveCount(0);
    }
  }
});

test("keep the group label visible and fit short columns in archived six-column rosters", async ({
  page,
  request,
}) => {
  const run = randomUUID();
  const host = "alumni-roster.example";
  const origin = `https://${host}/${run}`;
  const link = `${origin}/profile`;
  const headings = [
    "分会",
    "姓名",
    "类别",
    "培养项目及班级",
    "校友会职责",
    "工作单位及职务",
  ];
  const articleTables = ["甲组", "乙组", "丙组", "丁组", "戊组"].map(
    (name, variant) => {
      const values = Array.from({ length: 8 }, (_, index) => [
        "测试甲",
        variant === 3 ? `10000${index}` : "甲",
        "研究生校友发展培训项目",
        "区域活动协调与服务",
        "校友交流与项目发展服务工作小组",
      ]);
      const groupLabels = values.map((_, index) => {
        if (index === 0) return name;
        if (variant === 4 && index === 7) return "另一组";
        return null;
      });
      const archiveRows = values.map((row, index) => {
        const label = groupLabels[index];
        const span = index === 0 ? ` rowspan="${variant === 4 ? 7 : 8}"` : "";
        const group = label ? `<td${span}>${label}</td>` : "";
        return `<tr>${group}${row
          .map((value, col) => {
            if (variant === 1 && index === 0 && col === 4)
              return `<td><a href="${link}">${value}</a></td>`;
            if (variant === 2 && index === 0 && col === 4)
              return "<td>归档中的不同说明</td>";
            return `<td>${value}</td>`;
          })
          .join("")}</tr>`;
      });
      const markdownRows = values.map((row, index) => {
        const label = groupLabels[index];
        const cells = label ? [label, ...row] : [...row];
        if (variant === 1 && index === 0) cells[5] = `[${cells[5]}](${link})`;
        return `| ${cells.join(" | ")} |`;
      });
      return {
        html: `<table><thead><tr>${headings.map((label) => `<th>${label}</th>`).join("")}</tr></thead><tbody>${archiveRows.join("")}</tbody></table>`,
        markdown: [
          `| ${headings.join(" | ")} |`,
          `| ${headings.map(() => "---").join(" | ")} |`,
          ...markdownRows,
        ].join("\n"),
      };
    },
  );
  const files = [
    {
      kind: "body_markdown",
      contentType: "text/markdown",
      bytes: Buffer.from(
        articleTables.map(({ markdown }) => markdown).join("\n\n"),
      ),
    },
    {
      kind: "body_html",
      contentType: "text/html",
      bytes: Buffer.from(articleTables.map(({ html }) => html).join("\n")),
    },
  ].map((file) => ({
    ...file,
    size: file.bytes.length,
    sha256: digest(file.bytes),
  }));
  const headers = {
    "X-Publication-Ingestion-Secret": "local-publication-workflow",
  };
  const observedAt = "2026-12-01";
  const batch = await request.post("/api/ingestion/publications/batches", {
    headers,
    data: {
      protocolVersion: "1",
      producerVersion: "playwright",
      clientRunId: run,
      batchId: run,
      observedAt,
      sources: [{ id: run, name: "校友活动", allowedHosts: [host] }],
      items: [
        {
          sourceId: run,
          canonicalUrl: origin,
          title: "校友分会理事工作记录",
          publicationType: "news",
          observedAt,
          revisionHash: digest(run),
          objects: files.map(({ bytes: _, ...object }) => object),
        },
      ],
    },
  });
  await expect(batch).toBeOK();
  const [{ publicationId }] = (await batch.json()).results;
  const plan = await request.post("/api/ingestion/publications/objects/plan", {
    headers,
    data: {
      batchId: run,
      objects: files.map(({ kind, sha256 }) => ({ kind, sha256 })),
    },
  });
  await expect(plan).toBeOK();
  for (const entry of (await plan.json()).objects) {
    await expect(
      await request.put(entry.uploadUrl, {
        headers: { ...headers, ...entry.requiredHeaders },
        data: files.find(({ sha256 }) => sha256 === entry.sha256)?.bytes,
      }),
    ).toBeOK();
  }

  await page.goto(`/news/${publicationId}`);
  const tables = page.locator(".publication-body .publication-table");
  await expect(tables).toHaveCount(5);
  const roster = tables.first();
  await expect(roster).toHaveClass(/publication-table-grouped-roster/);
  await expect(roster.getByRole("columnheader")).toHaveText(headings);
  await expect(roster.getByRole("row")).toHaveCount(9);
  const group = roster.getByRole("cell", { name: "甲组", exact: true });
  await expect(group).toHaveAttribute("rowspan", "8");
  await expect(group).toHaveCSS("vertical-align", "top");
  await expect(roster.locator("[data-publication-short-column]")).toHaveCount(
    18,
  );
  await expect(
    roster.locator("thead th[data-publication-short-column]"),
  ).toHaveText(["姓名", "类别"]);
  for (const [index, name] of ["乙组", "丙组", "丁组", "戊组"].entries()) {
    const control = tables.nth(index + 1);
    await expect(
      control.getByRole("cell", { name, exact: true }),
    ).toBeVisible();
    await expect(control).not.toHaveClass(/publication-table-grouped-roster/);
  }
  await expect(
    tables.nth(1).getByRole("cell", { name: "乙组", exact: true }),
  ).toHaveAttribute("rowspan", "8");
  await expect(tables.nth(1).getByRole("link")).toHaveAttribute("href", link);
  await expect(
    tables.nth(3).getByText("100000", { exact: true }),
  ).toBeVisible();
  await expect(
    tables.nth(4).getByRole("cell", { name: "戊组", exact: true }),
  ).toHaveAttribute("rowspan", "7");

  const measure = () =>
    roster.evaluate((container) => {
      const cells = Array.from(container.querySelectorAll("thead th"));
      return {
        narrow: cells[1].getBoundingClientRect().width,
        wide: cells[5].getBoundingClientRect().width,
        width: container.clientWidth,
        scroll: container.scrollWidth,
      };
    });
  const layout = await measure();
  if ((page.viewportSize()?.width ?? 1280) < 768) {
    expect(layout.narrow).toBeLessThan(0.6 * layout.wide);
    expect(layout.scroll).toBeGreaterThan(layout.width);
    await expect(roster).toHaveAttribute("tabindex", "0");
    await roster.focus();
    await expect(roster).toBeFocused();
    await page.keyboard.press("ArrowRight");
    await expect
      .poll(() => roster.evaluate((element) => element.scrollLeft))
      .toBeGreaterThan(0);
  } else {
    expect(layout.scroll).toBe(layout.width);
    expect(layout.narrow).toBeGreaterThan(120);
  }
});

test("keep useful image links and suspend only failed self-links until retry succeeds", async ({
  page,
  request,
}) => {
  const run = randomUUID();
  const host = "library-map.example";
  const origin = `https://${host}/${run}`;
  const mapIcon = `${origin}/map.gif`;
  const photo = `${origin}/photo.gif`;
  const missing = `${origin}/missing.gif`;
  const target = `${origin}/rooms.aspx?id=west`;
  const rendition = `${origin}/other-size.jpg`;
  const remoteDownload = `${origin}/download/`;
  const proxy = (url: string) => `/api/publications/images/${digest(url)}`;
  const image = (url: string, alt = "") => `![${alt}](${proxy(url)})`;
  const markdown = [
    "| | | |",
    "|---|---|---|",
    "| 索书号 | 馆藏地 | 状态 |",
    `| A1 | 西区阅览室 [${image(mapIcon)}](${target}) | 在馆 |`,
    `| A2 | 东区阅览室 [${image(photo, "原有馆舍图")}](${origin}/east) | 在馆 |`,
    `| A3 | 中区阅览室 [${image(missing)}](${origin}/central) | 在馆 |`,
    `| A4 | 南区阅览室 [${image(photo)}](${rendition}) | 在馆 |`,
    `| A5 | 北区阅览室 [${image(photo)}](${origin}/north "原有链接标题") | 在馆 |`,
    `| A6 | 新区阅览室 [${image(photo)}](${remoteDownload}) | 在馆 |`,
    "",
    `[${image(photo)}](${origin}/outside)`,
    "",
    `[${image(mapIcon)}](${mapIcon})`,
    "",
    `[${image(mapIcon, "阅览室照片")} 查看原图](${mapIcon})`,
    "",
    `[${image(photo, "完整馆舍照片")}](${photo})`,
  ].join("\n");
  const bytes = Buffer.from(markdown);
  const object = {
    kind: "body_markdown",
    contentType: "text/markdown",
    size: bytes.length,
    sha256: digest(bytes),
  };
  const headers = {
    "X-Publication-Ingestion-Secret": "local-publication-workflow",
  };
  const observedAt = "2026-12-01";
  const batch = await request.post("/api/ingestion/publications/batches", {
    headers,
    data: {
      protocolVersion: "1",
      producerVersion: "playwright",
      clientRunId: run,
      batchId: run,
      observedAt,
      sources: [{ id: run, name: "图书馆", allowedHosts: [host] }],
      items: [
        {
          sourceId: run,
          canonicalUrl: origin,
          title: "期刊馆藏",
          publicationType: "notice",
          observedAt,
          revisionHash: digest(run),
          imageSources: { [digest(mapIcon)]: mapIcon, [digest(photo)]: photo },
          objects: [object],
        },
      ],
    },
  });
  await expect(batch).toBeOK();
  const [{ publicationId }] = (await batch.json()).results;
  const plan = await request.post("/api/ingestion/publications/objects/plan", {
    headers,
    data: {
      batchId: run,
      objects: [{ kind: object.kind, sha256: object.sha256 }],
    },
  });
  await expect(plan).toBeOK();
  const [upload] = (await plan.json()).objects;
  await expect(
    await request.put(upload.uploadUrl, {
      headers: { ...headers, ...upload.requiredHeaders },
      data: bytes,
    }),
  ).toBeOK();

  const detail = await request.get(`/api/publications/${publicationId}`);
  await expect(detail).toBeOK();
  const { renderedBodyHtml, revision } = await detail.json();
  expect(revision.bodyMarkdown).toBe(markdown);
  expect(renderedBodyHtml).not.toContain('alt="馆藏地"');
  const gif = Buffer.from(
    "R0lGODlhAQABAIAAAAAAAP///ywAAAAAAQABAAACAUwAOw==",
    "base64",
  );
  await page.route(`**${proxy(mapIcon)}*`, (route) => {
    const retry = new URL(route.request().url()).searchParams.has("retry");
    return retry
      ? route.fulfill({ contentType: "image/gif", body: gif })
      : route.fulfill({ status: 404 });
  });
  await page.route(`**${proxy(photo)}`, (route) =>
    route.fulfill({ contentType: "image/gif", body: gif }),
  );
  await page.route(`**${proxy(missing)}`, (route) =>
    route.fulfill({ status: 404 }),
  );
  await page.goto(`/news/${publicationId}`);
  const article = page.locator(".publication-body");
  const link = article.getByRole("link", { name: "馆藏地", exact: true });
  const map = link.getByRole("img", { name: "馆藏地" });
  await expect(link).toHaveAttribute("href", target);
  await expect(link).toHaveAttribute("target", "_blank");
  await expect(map).toBeVisible();
  await expect
    .poll(() =>
      map.evaluate((img: HTMLImageElement) => ({
        failed: img.complete && img.naturalWidth === 0,
        showsLabel: img.getBoundingClientRect().width > 40,
      })),
    )
    .toEqual({ failed: true, showsLabel: true });
  await link.focus();
  await expect(link).toBeFocused();
  await expect(
    article.getByRole("link", { name: "原有馆舍图" }),
  ).toHaveAttribute("href", `${origin}/east`);
  for (const href of [
    `${origin}/central`,
    rendition,
    remoteDownload,
    `${origin}/north`,
    `${origin}/outside`,
  ]) {
    await expect(article.locator(`a[href="${href}"] img`)).toHaveAttribute(
      "alt",
      "",
    );
  }
  await expect(
    article.locator(`a[href="${rendition}"] + .publication-zoom`),
  ).toHaveAttribute("href", proxy(photo));
  await expect(
    article.getByRole("link", { name: "原有链接标题" }),
  ).toHaveAttribute("href", `${origin}/north`);
  const retry = page.getByRole("button", { name: /重试图片|Retry images/i });
  await expect(retry).toBeVisible();
  const failedImage = article.locator(`img[alt=""][src^="${proxy(mapIcon)}"]`);
  const failedLink = failedImage.locator("..");
  await expect(failedImage).toHaveCount(1);
  await expect(failedLink).not.toHaveAttribute("href", /.+/);
  await failedLink.evaluate((element: HTMLElement) => element.focus());
  await expect(failedLink).not.toBeFocused();
  await expect(article.getByRole("link", { name: /查看原图/ })).toHaveAttribute(
    "href",
    mapIcon,
  );
  await expect(
    article.getByRole("link", { name: "完整馆舍照片", exact: true }),
  ).toHaveAttribute("href", proxy(photo));
  await retry.click();
  await expect(map).toHaveAttribute("src", `${proxy(mapIcon)}?retry=1`);
  await expect(map).toHaveJSProperty("naturalWidth", 1);
  await expect(link).toHaveAccessibleName("馆藏地");
  await expect(link).toHaveAttribute("href", target);
  await expect(failedImage).toHaveJSProperty("naturalWidth", 1);
  await expect(failedLink).toHaveAttribute("href", proxy(mapIcon));
  await expect(failedLink).toHaveAttribute("target", "_blank");
  await failedLink.focus();
  await expect(failedLink).toBeFocused();
  await expect(retry).toBeHidden();
});

test("omit a duplicated article lead after a verified standalone media download", async ({
  page,
  request,
}) => {
  const run = randomUUID();
  const host = "media-lead.example";
  const origin = `https://${host}/${run}`;
  const audio = {
    kind: "asset",
    contentType: "audio/mpeg",
    filename: "校园广播.mp3",
    sourceUrl: `${origin}/clip.mp3`,
    bytes: Buffer.from(`ID3\x03\x00\x00\x00\x00\x00\x00${run}`),
  };
  const video = {
    kind: "asset",
    contentType: "video/mp4",
    filename: "校园短片.mp4",
    sourceUrl: `${origin}/clip.mp4`,
    bytes: Buffer.from(
      `\x00\x00\x00\x20ftypisom\x00\x00\x02\x00isomiso2avc1mp41${run}`,
    ),
  };
  const pdf = {
    kind: "asset",
    contentType: "application/pdf",
    filename: "节目单.pdf",
    sourceUrl: `${origin}/programme.pdf`,
    bytes: Buffer.from(`%PDF-1.7\n${run}`),
  };
  const [first, second] = [
    "本周校园广播已经播出。",
    "欢迎收听今天的校园活动回顾。",
  ];
  const summary = `${first}${second}`;
  const audioLink = `[音频](${audio.sourceUrl})`;
  const cases = [
    { opening: audioLink, file: audio, hideSummary: true },
    {
      opening: `[视频](${video.sourceUrl} "录像")`,
      file: video,
      hideSummary: true,
    },
    { opening: `[完整录音](${audio.sourceUrl})`, file: audio },
    { opening: `[音频](${origin}/unarchived.mp3)` },
    { opening: `[音频](${pdf.sourceUrl})`, file: pdf },
    { opening: `${audioLink} 播放说明`, file: audio },
    { opening: `${audioLink}\n\n今天先介绍一条新消息。`, file: audio },
  ];
  const documents = cases.map(
    ({ opening }) => `${opening}\n\n${first}\n\n${second}`,
  );
  const files = [
    audio,
    video,
    pdf,
    ...documents.map((markdown) => ({
      kind: "body_markdown",
      contentType: "text/markdown",
      bytes: Buffer.from(markdown),
    })),
  ].map(({ bytes, ...file }) => ({
    ...file,
    bytes,
    size: bytes.length,
    sha256: digest(bytes),
  }));
  const headers = {
    "X-Publication-Ingestion-Secret": "local-publication-workflow",
  };
  const observedAt = "2026-12-01";
  const batch = await request.post("/api/ingestion/publications/batches", {
    headers,
    data: {
      protocolVersion: "1",
      producerVersion: "playwright",
      clientRunId: run,
      batchId: run,
      observedAt,
      sources: [{ id: run, name: "广播站", allowedHosts: [host] }],
      items: cases.map(({ file }, index) => ({
        sourceId: run,
        canonicalUrl: `${origin}/article/${index}`,
        title: `校园广播第 ${index + 1} 期`,
        summary,
        publicationType: "news",
        observedAt,
        revisionHash: digest(`${run}/${index}`),
        imageSources: {},
        objects: files
          .filter(({ kind, sha256 }) =>
            kind === "body_markdown"
              ? sha256 === digest(documents[index])
              : file && sha256 === digest(file.bytes),
          )
          .map(({ bytes, ...object }) => object),
      })),
    },
  });
  await expect(batch).toBeOK();
  const { results } = await batch.json();
  const plan = await request.post("/api/ingestion/publications/objects/plan", {
    headers,
    data: {
      batchId: run,
      objects: files.map(({ kind, sha256 }) => ({ kind, sha256 })),
    },
  });
  await expect(plan).toBeOK();
  for (const entry of (await plan.json()).objects) {
    if (entry.status === "already_present") continue;
    await expect(
      await request.put(entry.uploadUrl, {
        headers: { ...headers, ...entry.requiredHeaders },
        data: files.find(({ sha256 }) => sha256 === entry.sha256)?.bytes,
      }),
    ).toBeOK();
  }

  for (const [index, { file, hideSummary }] of cases.entries()) {
    const { publicationId } = results[index];
    await page.goto(`/news/${publicationId}`);
    const article = page.locator(".publication-body");
    await expect(article.getByText(first, { exact: true })).toBeVisible();
    await expect(article.getByText(second, { exact: true })).toBeVisible();
    const headerSummary = page
      .getByRole("main")
      .getByText(/^(?:摘要：|Summary: )/u);
    if (hideSummary) await expect(headerSummary).toHaveCount(0);
    else await expect(headerSummary).toContainText(summary);
    for (const selector of [
      'meta[name="description"]',
      'meta[property="og:description"]',
      'meta[name="twitter:description"]',
    ]) {
      await expect(page.locator(selector)).toHaveAttribute("content", summary);
    }
    if (file) {
      const href = `/api/publications/objects/asset/${digest(file.bytes)}?publication=${publicationId}`;
      await expect(article.locator(`a[href="${href}"]`)).toHaveAttribute(
        "download",
        file.filename,
      );
    } else {
      await expect(article.getByRole("link", { name: "音频" })).toHaveAttribute(
        "href",
        `${origin}/unarchived.mp3`,
      );
    }
    if (hideSummary) {
      const detail = await request.get(`/api/publications/${publicationId}`);
      await expect(detail).toBeOK();
      expect((await detail.json()).revision).toMatchObject({
        summary,
        bodyMarkdown: documents[index],
      });
    }
  }
});

test("label standalone source files and matching archived PDFs", async ({
  page,
  request,
}) => {
  const run = randomUUID();
  const host = "source-files.example";
  const origin = `https://${host}/${run}`;
  const legacyOrigin = `http://${host}/${run}`;
  const legacySource = `${legacyOrigin}/legacy/article`;
  const legacyFile = `${legacyOrigin}/issue.pdf`;
  const pdf = `${origin}/${digest(run)}.pdf`;
  const pdfAlias = `${origin}/alias.pdf`;
  const pdfName = "《校友刊》总第78期.pdf";
  const titleName = "《校友刊》总第79期";
  const video = `${origin}/talk.MP4?player=embedded&quality=high`;
  const audio = `${origin}/clip.mp3`;
  const foreign = `https://elsewhere.example/${run}/issue.pdf`;
  const pdfMarkdown = `[附件](${pdf})`;
  const cases = [
    {
      markdown: pdfMarkdown,
      href: pdf,
      title: "《校友刊》总第83期",
      label: "《校友刊》总第83期（原站 PDF）",
      browser: true,
    },
    {
      markdown: pdfMarkdown,
      href: pdf,
      title: "校友刊重刊",
      label: "校友刊重刊（原站 PDF）",
      sourcePageUrl: legacySource,
    },
    {
      markdown: pdfMarkdown,
      href: pdf,
      title: "校友刊存档消息",
      label: pdfName,
      archived: true,
      browser: true,
    },
    {
      markdown: pdfMarkdown,
      href: pdf,
      title: titleName,
      label: `${titleName}.pdf`,
      filename: `${titleName}.pdf`,
      archived: true,
      digestFilename: true,
      browser: true,
    },
    {
      markdown: pdfMarkdown,
      href: pdf,
      title: "附件",
      label: "附件",
      filename: "Attachment.pdf",
      archived: true,
      digestFilename: true,
    },
    {
      markdown: `阅读指南：${pdfMarkdown}`,
      href: pdf,
      title: "存档阅读指南",
      label: "附件",
      archived: true,
    },
    {
      markdown: `[**附件**](${pdf})`,
      href: pdf,
      title: "强调的标签",
      label: "<strong>附件</strong>",
      archived: true,
    },
    {
      markdown: `[附件](${pdf} "原版扫描件")`,
      href: pdf,
      title: "带说明的存档附件",
      label: "附件",
      archived: true,
    },
    {
      markdown: `[附件](${pdfAlias})`,
      href: pdfAlias,
      title: "通过别名匹配的存档附件",
      label: "附件",
      archived: true,
      alias: true,
    },
    {
      markdown: `[视频](${video})`,
      href: video,
      title: "校友讲座",
      label: "校友讲座（原站 MP4）",
      browser: true,
      sourcePageUrl: legacySource,
    },
    {
      markdown: `[音频](${audio})`,
      href: audio,
      title: "校园讲坛",
      label: "校园讲坛（原站 MP3）",
      browser: true,
    },
    {
      markdown: `阅读指南：${pdfMarkdown}`,
      href: pdf,
      title: "阅读指南",
      label: "附件",
    },
    {
      markdown: `[附件](${foreign})`,
      href: foreign,
      title: "外站资料",
      label: "附件",
      sourcePageUrl: legacySource,
    },
    {
      markdown: pdfMarkdown,
      href: pdf,
      title: "旧地址使用其他端口",
      label: "附件",
      sourcePageUrl: `http://${host}:8080/${run}/legacy/article`,
    },
    {
      markdown: pdfMarkdown,
      href: pdf,
      title: "正式入口仍为旧地址",
      label: "附件",
      sourcePageUrl: legacySource,
      legacyCanonical: true,
    },
    {
      markdown: `[附件](${legacyFile})`,
      href: legacyFile,
      title: "旧链接",
      label: "附件",
      sourcePageUrl: `${origin}/article`,
    },
    {
      markdown: `[附件](${audio})`,
      href: audio,
      title: "文件类型不同",
      label: "附件",
    },
    {
      markdown: pdfMarkdown,
      href: pdf,
      title: "有文件别名",
      label: "附件",
      alias: true,
    },
    { markdown: pdfMarkdown, href: pdf, title: "附件", label: "附件" },
  ];
  const markdownFiles = new Map(
    cases.map(({ markdown }) => {
      const bytes = Buffer.from(markdown);
      const sha256 = digest(bytes);
      return [
        sha256,
        {
          kind: "body_markdown",
          contentType: "text/markdown",
          bytes,
          size: bytes.length,
          sha256,
        },
      ];
    }),
  );
  const bytes = Buffer.from(`%PDF-1.7\n${run}`);
  const asset = {
    kind: "asset",
    contentType: "application/pdf",
    filename: pdfName,
    sourceUrl: pdf,
    bytes,
    size: bytes.length,
    sha256: digest(bytes),
  };
  const files = [...markdownFiles.values(), asset];
  const headers = {
    "X-Publication-Ingestion-Secret": "local-publication-workflow",
  };
  const observedAt = "2026-12-01";
  const batch = await request.post("/api/ingestion/publications/batches", {
    headers,
    data: {
      protocolVersion: "1",
      producerVersion: "playwright",
      clientRunId: run,
      batchId: run,
      observedAt,
      sources: [{ id: run, name: "校友站", allowedHosts: [host] }],
      items: cases.map(
        (
          {
            markdown,
            href,
            title,
            archived,
            alias,
            sourcePageUrl,
            legacyCanonical,
            digestFilename,
          },
          index,
        ) => ({
          sourceId: run,
          canonicalUrl: `${legacyCanonical ? legacyOrigin : origin}/article/${index}`,
          sourcePageUrl,
          title,
          publicationType: "news",
          observedAt,
          revisionHash: digest(`${run}/${index}`),
          imageSources: {},
          rawMetadata: alias
            ? { attachmentAliases: { [href]: asset.sha256 } }
            : undefined,
          objects: files
            .filter(
              ({ sha256 }) =>
                sha256 === digest(markdown) ||
                (archived && sha256 === asset.sha256),
            )
            .map(({ bytes, ...object }) =>
              digestFilename && object.kind === "asset"
                ? { ...object, filename: `${object.sha256}.pdf` }
                : object,
            ),
        }),
      ),
    },
  });
  await expect(batch).toBeOK();
  const { results } = await batch.json();
  const plan = await request.post("/api/ingestion/publications/objects/plan", {
    headers,
    data: {
      batchId: run,
      objects: files.map(({ kind, sha256 }) => ({ kind, sha256 })),
    },
  });
  await expect(plan).toBeOK();
  for (const entry of (await plan.json()).objects) {
    if (entry.status === "already_present") continue;
    await expect(
      await request.put(entry.uploadUrl, {
        headers: { ...headers, ...entry.requiredHeaders },
        data: files.find(({ sha256 }) => sha256 === entry.sha256)?.bytes,
      }),
    ).toBeOK();
  }

  for (const [
    index,
    {
      archived,
      browser,
      href,
      label,
      markdown,
      sourcePageUrl,
      filename = pdfName,
    },
  ] of cases.entries()) {
    const { publicationId } = results[index];
    const response = await request.get(`/api/publications/${publicationId}`);
    await expect(response).toBeOK();
    const detail = await response.json();
    const destination = archived
      ? `/api/publications/objects/asset/${asset.sha256}?publication=${publicationId}`
      : href;
    expect(detail.revision.bodyMarkdown).toBe(markdown);
    expect(detail.revision.sourcePageUrl).toBe(sourcePageUrl ?? null);
    expect(detail.renderedBodyHtml).toContain(`>${label}</a>`);
    expect(detail.renderedBodyHtml).toContain(
      `href="${destination.replaceAll("&", "&#x26;")}"`,
    );
    if (archived) {
      expect(detail.renderedBodyHtml).toContain(`download="${filename}"`);
      expect(detail.revision.objects).toContainEqual(
        expect.objectContaining({ url: destination, filename }),
      );
    } else expect(detail.renderedBodyHtml).not.toContain(" download=");
    if (!browser) continue;
    await page.goto(`/news/${publicationId}`);
    const link = page
      .locator(".publication-body")
      .getByRole("link", { name: label, exact: true });
    await expect(link).toBeVisible();
    await expect(link).toHaveAttribute("href", destination);
    if (archived) {
      await expect(link).toHaveAttribute("download", filename);
      const listed = page.locator(
        `section li a[href="${destination}"][download]`,
      );
      await expect(listed).toContainText(filename);
      await expect(listed).toHaveAttribute("download", filename);
      const download = await request.get(destination);
      await expect(download).toBeOK();
      expect(
        decodeURIComponent(
          download
            .headers()
            ["content-disposition"].split("filename*=UTF-8''")[1],
        ),
      ).toBe(filename);
      expect(await download.body()).toEqual(bytes);
      const pending = page.waitForEvent("download");
      await link.click();
      const saved = await pending;
      expect(saved.suggestedFilename()).toBe(filename);
      expect(await saved.failure()).toBeNull();
      continue;
    }
    await expect(link).toHaveAttribute("target", "_blank");
    await expect(link).toHaveAttribute("rel", "noreferrer");
    await expect(link).not.toHaveAttribute("download", /.*/);
  }
});

test("skip only the archived NSRL recommendations before the article", async ({
  request,
  page,
}) => {
  const run = randomUUID();
  const source = "unit-www-nsrl-ustc-edu-cn";
  const site = "https://www.nsrl.ustc.edu.cn";
  const icon = `${site}/_js/_portletPlugs/simpleNews/css/icon_more_1.gif`;
  const sidebar = [
    "### 最新推荐",
    "",
    ...Array.from(
      { length: 6 },
      (_, i) =>
        `- 2026.04.21\n\n  [推荐${i}](${site}/2026/0421/c19967a73358${i}/page.htm "新闻${i}")`,
    ),
    "",
    `[![](/api/publications/images/${digest(icon)})](${site}/zxtj/list.htm "显示更多")`,
  ].join("\n");
  const body = `各部、办：\n\n[采购通知](${site}/purchasing)\n\n${run}`;
  const article = `${sidebar}\n\n${body}`;
  const documents = [
    article,
    article,
    article.replace("c19967a733583/page.htm", "application.pdf"),
    `${body}\n\n${sidebar}`,
    sidebar,
    `### 最新推荐\n\n${body}`,
    article.replace(digest(icon), digest("another image")),
    article.replace("c19967a", "c10982a"),
    article.replace("- 2026.04.21", "正文开始"),
  ];
  const headers = {
    "X-Publication-Ingestion-Secret": "local-publication-workflow",
  };
  const observedAt = "2026-12-20T10:00:00Z";
  const batch = await request.post("/api/ingestion/publications/batches", {
    headers,
    data: {
      protocolVersion: "1",
      producerVersion: "playwright",
      clientRunId: run,
      batchId: run,
      observedAt,
      sources: [
        { id: source, name: "国家同步辐射实验室" },
        { id: run, name: "Other publisher" },
      ],
      items: documents.map((text, i) => ({
        sourceId: i === 1 ? run : source,
        canonicalUrl: `${site}/${run}/${i}`,
        publicationType: "notice",
        title: `采购通知 ${i}`,
        summary: "国家同步辐射实验室",
        revisionHash: digest(`${run}/${i}`),
        imageSources: { [digest(icon)]: icon },
        observedAt,
        objects: [
          {
            kind: "body_markdown",
            contentType: "text/markdown",
            size: Buffer.byteLength(text),
            sha256: digest(text),
          },
        ],
      })),
    },
  });
  await expect(batch).toBeOK();
  const { results } = await batch.json();
  const plan = await request.post("/api/ingestion/publications/objects/plan", {
    headers,
    data: {
      batchId: run,
      objects: Array.from(new Set(documents), (text) => ({
        kind: "body_markdown",
        sha256: digest(text),
      })),
    },
  });
  await expect(plan).toBeOK();
  for (const object of (await plan.json()).objects) {
    if (object.status === "already_present") continue;
    await expect(
      await request.put(object.uploadUrl, {
        headers: { ...headers, ...object.requiredHeaders },
        data: documents.find((text) => digest(text) === object.sha256),
      }),
    ).toBeOK();
  }

  // Read the same Markdown under both publishers, then read the unfiltered one again.
  for (const i of [1, ...documents.keys()]) {
    const response = await request.get(
      `/api/publications/${results[i].publicationId}`,
    );
    await expect(response).toBeOK();
    const detail = await response.json();
    expect(detail.revision.bodyMarkdown).toBe(documents[i]);
    expect(detail.revision.summary).toBe("国家同步辐射实验室");
    if (i === 0) {
      expect(detail.renderedBodyHtml).not.toContain("最新推荐");
      expect(detail.renderedBodyHtml).not.toContain("显示更多");
    } else {
      expect(detail.renderedBodyHtml).toContain("最新推荐");
      if (i === 2) expect(detail.renderedBodyHtml).toContain("application.pdf");
    }
  }
  await page.goto(`/news/${results[0].publicationId}`);
  await expect(page.locator("main")).not.toContainText(
    /(?:摘要：|Summary: )国家同步辐射实验室/,
  );
  const articleBody = page.locator(".publication-body");
  await expect(articleBody).toContainText("各部、办：");
  await expect(articleBody.getByRole("link")).toHaveCount(1);
  await expect(
    articleBody.getByRole("link", { name: "采购通知" }),
  ).toHaveAttribute("href", `${site}/purchasing`);
});

test("wrap legacy publication alignment without editing the text or links", async ({
  page,
  request,
}) => {
  const run = randomUUID();
  const blanks = "\u3000".repeat(12);
  const gap = `${blanks}\u00a0${blanks}`;
  const href = "https://example.com/schedule?day=1#morning";
  const paragraph = `08:30　开幕${gap}会议室 [会议资料](${href}) \`A${gap}B\` $x^2$`;
  const indentation = "\u3000".repeat(96);
  const blockquote = `> 会议日程\n> ${indentation} (第一场)`;
  const markdown = [
    paragraph,
    blockquote,
    "会议　地点",
    `纯尾部空白${gap}`,
    `[附件${gap}原题](https://example.com/reference.pdf)`,
    `第一行${gap}旧韵\n第二行　旧韵\n第三行　旧韵`,
    `:::center\n署名${gap}日期\n:::`,
    `| 名称 | 会场 |\n|---|---|\n| 讲座${gap}安排 | A |`,
    `\`\`\`\nA${gap}B\n\`\`\``,
  ].join("\n\n");

  const headers = {
    "X-Publication-Ingestion-Secret": "local-publication-workflow",
  };
  const observedAt = "2026-12-20T10:00:00Z";
  const sha256 = digest(markdown);
  const batch = await request.post("/api/ingestion/publications/batches", {
    headers,
    data: {
      protocolVersion: "1",
      producerVersion: "playwright",
      clientRunId: run,
      batchId: run,
      observedAt,
      sources: [{ id: run, name: "Legacy schedules" }],
      items: [
        {
          sourceId: run,
          canonicalUrl: `https://example.com/notices/${run}`,
          publicationType: "notice",
          title: "会议日程",
          observedAt,
          revisionHash: digest(run),
          objects: [
            {
              kind: "body_markdown",
              contentType: "text/markdown",
              size: Buffer.byteLength(markdown),
              sha256,
            },
          ],
        },
      ],
    },
  });
  await expect(batch).toBeOK();
  const {
    results: [{ publicationId }],
  } = await batch.json();
  const plan = await request.post("/api/ingestion/publications/objects/plan", {
    headers,
    data: { batchId: run, objects: [{ kind: "body_markdown", sha256 }] },
  });
  await expect(plan).toBeOK();
  const {
    objects: [object],
  } = await plan.json();
  if (object.status !== "already_present")
    await expect(
      await request.put(object.uploadUrl, {
        headers: { ...headers, ...object.requiredHeaders },
        data: markdown,
      }),
    ).toBeOK();

  const response = await request.get(`/api/publications/${publicationId}`);
  await expect(response).toBeOK();
  const detail = await response.json();
  expect(detail.revision.bodyMarkdown).toBe(markdown);
  expect(detail.renderedBodyHtml).not.toContain("<wbr");
  expect(detail.renderedBodyHtml).toContain(`<code>A${gap}B</code>`);

  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(`/news/${publicationId}`);
  const article = page.locator(".publication-body");
  const wrapped = article.locator("p.publication-alignment-wrap");
  await expect(wrapped).toHaveCount(2);
  const agenda = wrapped.first();
  const attachment = agenda.getByRole("link", {
    name: "会议资料",
    exact: true,
  });
  await expect(attachment).toHaveAttribute("href", href);
  await expect(attachment).toHaveCSS("line-break", "auto");
  await expect(agenda.locator("code")).toHaveCSS("line-break", "auto");
  await expect(agenda.locator(".katex")).toHaveCSS("line-break", "auto");
  await expect(agenda).toHaveCSS("line-break", "anywhere");
  // The untouched link/code/table examples above can be wider than the
  // viewport. Measure the prose-only block and read its DOM and selection.
  const quote = wrapped.last();
  const layout = await quote.evaluate((el) => {
    const selection = getSelection();
    const range = document.createRange();
    range.selectNodeContents(el);
    selection?.removeAllRanges();
    selection?.addRange(range);
    const active = {
      width: el.clientWidth,
      scrollWidth: el.scrollWidth,
      height: el.clientHeight,
      text: el.textContent,
      selection: selection?.toString(),
    };
    el.classList.remove("publication-alignment-wrap");
    const previous = {
      width: el.scrollWidth,
      height: el.clientHeight,
      selection: selection?.toString(),
    };
    el.classList.add("publication-alignment-wrap");
    selection?.removeAllRanges();
    return { active, previous };
  });
  expect(layout.active.text).toBe(`会议日程\n${indentation} (第一场)`);
  expect(layout.active.selection).toBe(layout.previous.selection);
  expect(layout.active.scrollWidth).toBe(layout.active.width);
  expect(layout.previous.width).toBeGreaterThan(layout.active.width);
  expect(layout.active.height).toBeLessThanOrEqual(layout.previous.height + 32);
});
