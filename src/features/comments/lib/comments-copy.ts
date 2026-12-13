import type { AppLocale } from "@/i18n/config";
import {
  comments as enComments,
  commentAttachments as enUploads,
} from "../../../../messages/en-us.json";
import {
  comments as zhComments,
  commentAttachments as zhUploads,
} from "../../../../messages/zh-cn.json";

const copy = {
  "en-us": {
    comments: enComments,
    uploads: enUploads,
  },
  "zh-cn": {
    comments: zhComments,
    uploads: zhUploads,
  },
};

export function getCommentsCopy(locale: AppLocale) {
  return copy[locale];
}
