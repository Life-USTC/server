import type { Prisma } from "../../src/generated/prisma-node/client";

export async function createCatalogContractFixture(client: {
  $transaction<T>(
    run: (db: Prisma.TransactionClient) => Promise<T>,
  ): Promise<T>;
}) {
  return client.$transaction(async (db) => {
    const base = 1600000000 + Math.floor(Math.random() * 100000000);
    const marker = `catalog-${crypto.randomUUID().slice(0, 8)}`;
    const semester = await db.semester.create({
      data: { jwId: base, code: marker, nameCn: "2026秋" },
    });
    const departments = [];
    for (const index of [0, 1])
      departments.push(
        await db.department.create({
          data: {
            jwId: base + index,
            code: `${marker}-${index}`,
            nameCn: `契约院系${index}`,
            nameEn: `Contract Department ${index}`,
            isCollege: true,
          },
        }),
      );
    const titles = [];
    for (const index of [0, 1])
      titles.push(
        await db.teacherTitle.create({
          data: {
            jwId: base + index,
            code: `${marker}-title-${index}`,
            nameCn: `契约职称${index}`,
            nameEn: `Contract Title ${index}`,
          },
        }),
      );
    const teachers = [];
    for (const index of [0, 1])
      teachers.push(
        await db.teacher.create({
          data: {
            jwId: base + index,
            personId: base + index + 10,
            code: `${marker}-teacher-${index}`,
            nameCn: `同名教师${marker}`,
            nameEn: `Same Name Teacher ${marker}`,
            departmentId: departments[index].id,
            teacherTitleId: titles[index].id,
            email: `${marker}-${index}@example.test`,
            telephone: `telephone-${marker}`,
            mobile: `mobile-${marker}`,
            address: `address-${marker}`,
            age: 73,
            postcode: `source-postcode-${marker}`,
            qq: `source-qq-${marker}`,
            wechat: `source-wechat-${marker}`,
          },
        }),
      );
    const courses = [];
    for (const index of [0, 1])
      courses.push(
        await db.course.create({
          data: {
            jwId: base + index,
            code: `${marker}-course-${index}`,
            nameCn: `契约课程${marker}-${index}`,
            nameEn: `Contract Course ${marker}-${index}`,
          },
        }),
      );
    const sections = [];
    for (const index of [0, 1])
      sections.push(
        await db.section.create({
          data: {
            jwId: base + index,
            code: `${marker}-section-${index}`,
            semesterId: semester.id,
            courseId: courses[index].id,
            teachers: { connect: { id: teachers[index].id } },
          },
        }),
      );
    return {
      base,
      marker,
      semester,
      departments,
      titles,
      teachers,
      courses,
      sections,
    };
  });
}
export type CatalogContractFixture = Awaited<
  ReturnType<typeof createCatalogContractFixture>
>;
