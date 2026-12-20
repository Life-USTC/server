export const adminDescriptionInclude = {
  lastEditedBy: {
    select: { id: true, name: true, username: true, image: true },
  },
  section: {
    select: {
      jwId: true,
      code: true,
      course: { select: { jwId: true, code: true, nameCn: true } },
    },
  },
  course: { select: { jwId: true, code: true, nameCn: true } },
  teacher: { select: { id: true, nameCn: true } },
  homework: {
    select: {
      id: true,
      title: true,
      section: {
        select: {
          jwId: true,
          code: true,
          course: { select: { jwId: true, code: true, nameCn: true } },
        },
      },
    },
  },
} as const;
