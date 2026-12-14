import type { AppLocale } from "@/i18n/config";
import {
  comments as enComments,
  editor as enEditor,
  commentAttachments as enUploads,
} from "../../../../messages/en-us.json";
import {
  comments as zhComments,
  editor as zhEditor,
  commentAttachments as zhUploads,
} from "../../../../messages/zh-cn.json";

const copy = {
  "en-us": {
    comments: { ...enComments, ...enEditor },
    uploads: enUploads,
  },
  "zh-cn": {
    comments: { ...zhComments, ...zhEditor },
    uploads: zhUploads,
  },
};

export function getCommentsCopy(locale: AppLocale) {
  return copy[locale];
}

export type CommentsCopy = ReturnType<typeof getCommentsCopy>["comments"];
