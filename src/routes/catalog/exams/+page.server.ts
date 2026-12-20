import { loadExamCalendar } from "@/features/catalog/server/exam-calendar";
import { getMessages } from "@/i18n/messages.server";
import { updateSocialMetadata } from "@/lib/social-metadata";
import type { PageServerLoad } from "./$types";

export const load: PageServerLoad = async ({
  locals,
  url,
  parent,
  setHeaders,
}) => {
  setHeaders({ "X-Robots-Tag": "noindex, nofollow, noarchive" });
  const { examCalendar, workspace, sectionDetail } = getMessages(locals.locale);
  const [layout, calendar] = await Promise.all([
    parent(),
    loadExamCalendar(url.searchParams.get("date"), locals.locale),
  ]);
  return {
    ...calendar,
    labels: {
      ...examCalendar,
      navigation: workspace.calendarNavigationLabel,
      today: workspace.todayAction,
      previous: sectionDetail.previousMonth,
      next: sectionDetail.nextMonth,
    },
    socialMetadata: updateSocialMetadata(layout.socialMetadata, {
      title: `${examCalendar.title} - Life@USTC`,
      description: examCalendar.description,
    }),
  };
};
