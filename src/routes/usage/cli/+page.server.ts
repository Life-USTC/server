import type { AppLocale } from "@/i18n/config";
import enUsMessages from "../../../../messages/en-us.json";
import zhCnMessages from "../../../../messages/zh-cn.json";
import type { PageServerLoad } from "./$types";

const messages = {
  "zh-cn": zhCnMessages,
  "en-us": enUsMessages,
} satisfies Record<AppLocale, typeof enUsMessages>;

export const load: PageServerLoad = ({ locals }) => {
  const copy = messages[locals.locale];
  const cli = copy.usagePages.cli;

  // Public v0.3.0 output from 2026-12-13. Keep terminal spacing and values in
  // one place for both guides. The bus excerpt ends before the service notice.
  const examples = [
    {
      title: cli.course,
      command:
        'life-ustc catalog course -s "线性代数" --no-interactive --limit 3',
      output: [
        "  Showing 3 of 22 · page 1 of 8",
        "CODE    NAME              LEVEL  JW ID",
        "001007  线性代数(1)       本科   15217",
        "001008  线性代数(2)       本科   15218",
        "001047  线性代数计算方法  -      9984",
      ].join("\n"),
    },
    {
      title: cli.bus,
      command: "life-ustc catalog bus --all --limit 4",
      output: [
        "  东区 -> 北区 -> 西区",
        "    07:30 → 07:40  (东区 → 西区)",
        "    09:20 → 09:30  (东区 → 西区)",
        "    09:35 → 09:45  (东区 → 西区)",
        "    11:35 → 11:45  (东区 → 西区)",
      ].join("\n"),
    },
    {
      title: cli.teacher,
      command:
        'life-ustc catalog teacher -s "zhang" --no-interactive --limit 3',
      output: [
        "  Showing 3 of 288 · page 1 of 96",
        "NAME    DEPARTMENT    CODE        ID",
        "吴章友  临床医学院    FY1020026   6458195",
        "张一飞  研究生院      06896       6455773",
        "张一鸣  附属第一医院  9202115559  6457224",
      ].join("\n"),
    },
  ];

  return {
    copy: cli,
    examples,
    clipboard: copy.usagePages.clipboard,
    metadataTitle: copy.metadata.pages.cli,
  };
};
