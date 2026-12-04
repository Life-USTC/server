import { Database } from "bun:sqlite";
import {
  afterAll,
  afterEach,
  beforeAll,
  beforeEach,
  describe,
  expect,
  test as it,
} from "bun:test";
import { deepStrictEqual, rejects, strictEqual } from "node:assert";
import { createHash } from "node:crypto";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { Prisma } from "../../src/generated/prisma-node/client";
import { runImport } from "../../src/static-loader/import";
import { STATIC_IMPORT_TRANSFORM_REVISION } from "../../src/static-loader/import-state";
import {
  prepareSnapshot,
  type StaticImportSnapshot,
} from "../fixtures/static-import-snapshot";
import { createStaticSnapshot } from "../fixtures/static-loader-snapshot";
import {
  databaseConnectionsFromEnvironment,
  type OwnedDatabase,
  ownDatabaseTemplate,
  ownIsolatedDatabase,
} from "../shared/isolated-database-lifecycle";
import { createTestPrisma, type TestPrismaClient } from "../shared/prisma";
import { staticImporterConnection } from "../shared/static-importer-connection";

const template = ownDatabaseTemplate(
  databaseConnectionsFromEnvironment(process.env),
);
let database: OwnedDatabase;
let prisma: TestPrismaClient;
let importer: TestPrismaClient;
let directory: string;
let path: string;
beforeAll(() => template.initialize(), 60_000);
afterAll(() => template.dispose(), 60_000);
beforeEach(async () => {
  directory = mkdtempSync(join(tmpdir(), "static-import-"));
  path = join(directory, "snapshot.sqlite");
  database = ownIsolatedDatabase(template);
  await database.initialize();
  prisma = database.owner;
  importer = createTestPrisma(staticImporterConnection(database.name));
}, 60_000);
afterEach(async () => {
  try {
    await importer?.$disconnect();
    await database?.dispose();
  } finally {
    if (directory) rmSync(directory, { recursive: true, force: true });
  }
}, 60_000);

async function importSnapshot(snapshot: StaticImportSnapshot) {
  prepareSnapshot(snapshot, path);
  return runImport(importer, {
    snapshotPath: path,
    snapshotSha256: createHash("sha256")
      .update(readFileSync(path))
      .digest("hex"),
    dryRun: false,
  });
}

describe("static import source coverage", () => {
  it("section.empty-semester-retirement", async () => {
    const snapshot: StaticImportSnapshot = { metadata: {}, tables: {} };
    const { metadata, tables } = snapshot;
    const marker = 1_940_000_000;
    const observedAt = new Date("2026-09-25T00:00:00.000Z");
    // Outside coverage; legacy with no exams fetched; legacy fetched empty;
    // current exams fetched; catalog fetched empty.
    const semesterJwIds = [0, 1, 2, 3, 4].map((offset) => marker + offset);
    const importedSemesters = semesterJwIds.slice(1, 4);
    const courseJwId = marker + 10;
    const sectionJwIds = semesterJwIds.map((semester) => semester + 20);
    Object.assign(metadata, {
      schema_version: "6",
      generated_at: observedAt.toISOString(),
      catalog_lesson_min_semester_id: String(semesterJwIds[1]),
      catalog_exam_min_semester_id: String(semesterJwIds[3]),
      jw_schedule_chunk_size: "100",
    });
    tables.catalog_teach_semester_list = semesterJwIds.map((id) => ({
      id,
      code: String(id),
      nameZh: `[integration-test] semester ${id}`,
    }));
    tables.catalog_teach_lesson_list_for_teach = importedSemesters.map(
      (semester_id) => ({
        id: semester_id + 20,
        store_id: semester_id,
        semester_id,
        code: String(semester_id),
      }),
    );
    tables.catalog_teach_lesson_list_for_teach_course = importedSemesters.map(
      (parent_store_id) => ({
        parent_store_id,
        id: courseJwId,
        cn: "[integration-test] coverage",
        code: String(courseJwId),
      }),
    );
    tables.jw_ws_schedule_table_datum_result_lessonList = importedSemesters.map(
      (semester_id) => ({
        id: semester_id + 20,
        store_id: semester_id,
        semester_id,
      }),
    );
    tables.upstream_fetches = semesterJwIds.slice(1).flatMap((semester) => [
      {
        source: "catalog_teach_lesson_list_for_teach",
        context: `semester_id=${semester}`,
        ok: true,
      },
      ...(semester === semesterJwIds[4]
        ? []
        : [
            {
              source: "jw_ws_schedule_table_datum",
              context: `semester_id=${semester}&chunk_index=0`,
              ok: true,
            },
          ]),
      ...(semester === semesterJwIds[1]
        ? []
        : [
            {
              source: "catalog_teach_exam_list",
              context: `semester_id=${semester}`,
              ok: true,
            },
          ]),
    ]);
    const coveredExamJwId = marker + 33;
    tables.catalog_teach_exam_list = [
      {
        id: coveredExamJwId,
        store_id: 1,
        examTakeCount: 25,
        startTime: 900,
        endTime: 1100,
      },
    ];
    tables.catalog_teach_exam_list_lesson = [
      { parent_store_id: 1, id: sectionJwIds[3] },
    ];
    tables.catalog_teach_exam_list_examRooms = [
      { parent_store_id: 1, room: "new-room", count: 25 },
    ];

    const { sections, exams, omittedCoveredExam } = await prisma.$transaction(
      async (tx) => {
        const course = await tx.course.create({
          data: {
            jwId: courseJwId,
            code: String(courseJwId),
            nameCn: "[integration-test] coverage",
          },
        });
        const sections = [];
        const exams = [];
        for (const [index, semesterJwId] of semesterJwIds.entries()) {
          const semester = await tx.semester.create({
            data: {
              jwId: semesterJwId,
              code: String(semesterJwId),
              nameCn: "[integration-test] coverage",
            },
          });
          const section = await tx.section.create({
            data: {
              jwId: sectionJwIds[index],
              code: String(semesterJwId),
              courseId: course.id,
              semesterId: semester.id,
            },
          });
          sections.push(section);
          exams.push(
            await tx.exam.create({
              data: {
                jwId: marker + 30 + index,
                sectionId: section.id,
                examTakeCount: 1,
                examRooms: { create: { room: "old-room", count: 1 } },
              },
              include: { examRooms: true },
            }),
          );
        }
        const omittedCoveredExam = await tx.exam.create({
          data: {
            jwId: marker + 40,
            sectionId: sections[3].id,
            examRooms: { create: { room: "obsolete-room", count: 1 } },
          },
        });
        return { sections, exams, omittedCoveredExam };
      },
    );

    const failedFetch = {
      source: "catalog_teach_exam_list",
      context: `semester_id=${semesterJwIds[1]}`,
      ok: false,
    };
    tables.upstream_fetches.push(failedFetch);
    await expect(importSnapshot(snapshot)).rejects.toThrow(
      `Snapshot fetch catalog_teach_exam_list for semester ${semesterJwIds[1]} failed`,
    );
    expect(
      await prisma.staticImportState.findUnique({ where: { id: "global" } }),
    ).toBeNull();
    expect(
      await prisma.exam.findUnique({ where: { id: exams[2].id } }),
    ).not.toBeNull();
    tables.upstream_fetches.pop();

    const report = await importSnapshot(snapshot);
    expect(report.outcome).toBe("committed");
    expect(report.reconciliation.sectionPresence).toMatchObject({
      scopeSemesterCount: 4,
      seenSectionCount: 3,
      deactivatedCount: 1,
    });
    for (const index of [0, 1]) {
      expect(
        await prisma.exam.findUnique({
          where: { id: exams[index].id },
          include: { examRooms: true },
        }),
      ).toEqual(exams[index]);
    }
    expect(
      await prisma.exam.findUnique({ where: { id: exams[2].id } }),
    ).toBeNull();
    expect(
      await prisma.examRoom.count({ where: { examId: exams[2].id } }),
    ).toBe(0);
    expect(
      await prisma.exam.findUnique({ where: { id: omittedCoveredExam.id } }),
    ).toBeNull();
    expect(
      await prisma.examRoom.count({
        where: { examId: omittedCoveredExam.id },
      }),
    ).toBe(0);
    expect(
      await prisma.exam.findUnique({
        where: { id: exams[3].id },
        include: { examRooms: true },
      }),
    ).toMatchObject({
      jwId: coveredExamJwId,
      examTakeCount: 25,
      startTime: 900,
      endTime: 1100,
      examRooms: [{ room: "new-room", count: 25 }],
    });
    expect(
      await prisma.section.findUnique({ where: { id: sections[4].id } }),
    ).toMatchObject({ retiredAt: observedAt });
    expect(
      await prisma.section.findUnique({ where: { id: sections[0].id } }),
    ).toMatchObject({ retiredAt: null });
    expect(await importSnapshot(snapshot)).toMatchObject({
      outcome: "unchanged",
    });
  }, 60_000);
});

describe("unavailable static sources", () => {
  it("preserves unavailable curriculum and exams while importing available curriculum", async () => {
    const snapshot: StaticImportSnapshot = { metadata: {}, tables: {} };
    const { metadata, tables } = snapshot;
    const marker = 1_941_000_000;
    const unavailableSemester = marker;
    const availableSemester = marker + 1;
    Object.assign(metadata, {
      schema_version: "6",
      generated_at: "2026-09-25T00:00:00.000Z",
      catalog_lesson_min_semester_id: String(marker),
      catalog_exam_min_semester_id: String(marker),
      curriculum_unavailable_semester_ids: String(unavailableSemester),
      catalog_exam_unavailable_semester_ids: String(availableSemester),
      jw_schedule_chunk_size: "100",
    });
    tables.jw_room_types = [];
    tables.catalog_teach_semester_list = [
      unavailableSemester,
      availableSemester,
    ].map((id) => ({
      id,
      code: String(id),
      nameZh: `[integration-test] semester ${id}`,
    }));
    tables.catalog_teach_lesson_list_for_teach = [
      {
        id: marker + 21,
        store_id: 1,
        semester_id: availableSemester,
        code: "refreshed-section",
        period: 48,
      },
    ];
    tables.catalog_teach_lesson_list_for_teach_course = [
      {
        parent_store_id: 1,
        id: marker + 10,
        cn: "[integration-test] available curriculum",
        code: String(marker + 10),
      },
    ];
    tables.jw_ws_schedule_table_datum_result_lessonList = [
      {
        id: marker + 21,
        store_id: 1,
        semester_id: availableSemester,
      },
    ];
    tables.upstream_fetches = [
      {
        source: "catalog_teach_lesson_list_for_teach",
        context: `semester_id=${unavailableSemester}`,
        ok: false,
      },
      {
        source: "catalog_teach_lesson_list_for_teach",
        context: `semester_id=${availableSemester}`,
        ok: true,
      },
      {
        source: "jw_ws_schedule_table_datum",
        context: `semester_id=${availableSemester}&chunk_index=0`,
        ok: true,
      },
      {
        source: "catalog_teach_exam_list",
        context: `semester_id=${availableSemester}`,
        ok: false,
      },
    ];
    // Even residual cached exam rows cannot overwrite data when that source
    // is explicitly unavailable for this snapshot.
    tables.catalog_teach_exam_list = [0, 1].map((index) => ({
      id: marker + 30 + index,
      store_id: index + 1,
      examTakeCount: 999,
    }));
    tables.catalog_teach_exam_list_lesson = [0, 1].map((index) => ({
      parent_store_id: index + 1,
      id: marker + 20 + index,
    }));
    tables.catalog_teach_exam_list_examRooms = [0, 1].map((index) => ({
      parent_store_id: index + 1,
      room: "stale-source-room",
      count: 999,
    }));

    const { sections, include, before, preservedExam } =
      await prisma.$transaction(async (tx) => {
        const course = await tx.course.create({
          data: {
            jwId: marker + 10,
            code: String(marker + 10),
            nameCn: "[integration-test] original course",
          },
        });
        const sections = [];
        for (const [index, jwId] of [
          unavailableSemester,
          availableSemester,
        ].entries()) {
          const semester = await tx.semester.create({
            data: {
              jwId,
              code: String(jwId),
              nameCn: "[integration-test] source unavailable",
            },
          });
          sections.push(
            await tx.section.create({
              data: {
                jwId: marker + 20 + index,
                code: "original-section",
                period: 16,
                semesterId: semester.id,
                courseId: course.id,
                exams: {
                  create: {
                    jwId: marker + 30 + index,
                    examTakeCount: 20,
                    examRooms: {
                      create: { room: "original-room", count: 20 },
                    },
                  },
                },
              },
            }),
          );
        }
        const teacher = await tx.teacher.create({
          data: {
            jwId: marker + 40,
            personId: marker + 40,
            nameCn: "[integration-test] original teacher",
          },
        });
        await tx.section.update({
          where: { id: sections[0].id },
          data: {
            teachers: { connect: { id: teacher.id } },
            sectionTeachers: { create: { teacherId: teacher.id } },
            teacherAssignments: {
              create: { teacherId: teacher.id, period: 1.5 },
            },
          },
        });
        const group = await tx.scheduleGroup.create({
          data: {
            jwId: marker + 50,
            sectionId: sections[0].id,
            no: 1,
            limitCount: 30,
            stdCount: 20,
            actualPeriods: 16,
            isDefault: true,
          },
        });
        await tx.schedule.create({
          data: {
            sectionId: sections[0].id,
            scheduleGroupId: group.id,
            periods: 2,
            weekday: 1,
            startTime: 750,
            endTime: 925,
            weekIndex: 1,
            startUnit: 1,
            endUnit: 2,
            teacherParticipations: { create: { teacherId: teacher.id } },
          },
        });
        const include = {
          teachers: true,
          sectionTeachers: true,
          teacherAssignments: true,
          scheduleGroups: true,
          schedules: {
            include: {
              teacherParticipations: { include: { teacher: true } },
            },
          },
          exams: { include: { examRooms: true } },
        } satisfies Prisma.SectionInclude;
        const before = await tx.section.findUniqueOrThrow({
          where: { id: sections[0].id },
          include,
        });
        const preservedExam = await tx.exam.findUniqueOrThrow({
          where: { jwId: marker + 31 },
          include: { examRooms: true },
        });
        return { sections, include, before, preservedExam };
      });

    const report = await importSnapshot(snapshot);
    expect(report).toMatchObject({
      outcome: "committed",
      sourceAvailability: {
        unavailableCurriculumSemesterJwIds: [unavailableSemester],
        unavailableExamSemesterJwIds: [availableSemester],
      },
      plannedRecordCounts: { sections: 1, exams: 0 },
      reconciliation: {
        sectionPresence: {
          scopeSemesterCount: 1,
          seenSectionCount: 1,
          deactivatedCount: 0,
        },
      },
    });
    expect(
      await prisma.section.findUniqueOrThrow({
        where: { id: sections[0].id },
        include,
      }),
    ).toEqual(before);
    expect(
      await prisma.section.findUniqueOrThrow({
        where: { id: sections[1].id },
      }),
    ).toMatchObject({
      code: "refreshed-section",
      period: 48,
      retiredAt: null,
    });
    expect(
      await prisma.exam.findUniqueOrThrow({
        where: { jwId: marker + 31 },
        include: { examRooms: true },
      }),
    ).toEqual(preservedExam);
    expect(await importSnapshot(snapshot)).toMatchObject({
      outcome: "unchanged",
      sourceAvailability: report.sourceAvailability,
    });
  }, 60_000);
});

describe("static import contracts", () => {
  const base = 1500000000;
  const semesterJwId = base + 401;
  const sectionJwId = base + 101;
  const courseJwId = base + 201;
  const catalog = "catalog_teach_lesson_list_for_teach";
  const originalTime = new Date("2026-09-01T00:00:00Z").getTime();
  let generation = 0;
  let observedAt = new Date(originalTime);
  let snapshotSha256 = "";
  function change(sql: string, ...values: (string | number)[]) {
    const db = new Database(path);
    try {
      db.run(sql, values);
    } finally {
      db.close();
    }
  }
  async function apply() {
    observedAt = new Date(originalTime + ++generation * 1000);
    change(
      "UPDATE metadata SET value = ? WHERE key = 'generated_at'",
      observedAt.toISOString(),
    );
    snapshotSha256 = createHash("sha256")
      .update(readFileSync(path))
      .digest("hex");
    return runImport(importer, {
      snapshotPath: path,
      snapshotSha256,
      dryRun: false,
    });
  }
  const section = () =>
    prisma.section.findUniqueOrThrow({
      where: { jwId: sectionJwId },
      include: { course: true },
    });
  async function storedRevision() {
    return prisma.staticImportState.findUnique({ where: { id: "global" } });
  }
  async function presenceFixture() {
    await apply();
    const current = await section();
    await prisma.section.update({
      where: { id: current.id },
      data: { retiredAt: new Date(originalTime - 1000) },
    });
    const missing = await prisma.section.create({
      data: {
        jwId: base + 102,
        code: `missing-${base}`,
        semesterId: current.semesterId,
        courseId: current.courseId,
      },
    });
    return { current, missing };
  }

  beforeEach(async () => {
    generation = 0;
    observedAt = new Date(originalTime);
    snapshotSha256 = "";
    const [role] = await importer.$queryRaw<
      Array<{ currentUser: string }>
    >`SELECT current_user AS "currentUser"`;
    strictEqual(role.currentUser, "life_ustc_importer");
    createStaticSnapshot(path);
    const db = new Database(path);
    try {
      const tables = db
        .query("SELECT name FROM sqlite_master WHERE type='table'")
        .all() as { name: string }[];
      for (const { name } of tables) {
        if (name === "upstream_fetches" || name === "metadata") continue;
        const columns = (
          db.query(`PRAGMA table_info("${name}")`).all() as { name: string }[]
        ).map((column) => column.name);
        for (const column of [
          "id",
          "semester_id",
          "lessonId",
          "teacherId",
          "personId",
          "roomTypeId",
          "scheduleGroupId",
        ]) {
          if (columns.includes(column))
            db.run(`UPDATE "${name}" SET "${column}" = "${column}" + ?`, [
              base,
            ]);
        }
        if (columns.includes("code"))
          db.run(`UPDATE "${name}" SET code = code || ?`, [`-${base}`]);
      }
      db.run(
        "UPDATE metadata SET value = ? WHERE key IN ('catalog_lesson_min_semester_id', 'catalog_exam_min_semester_id')",
        [String(semesterJwId)],
      );
      db.run(
        "UPDATE metadata SET key = ? WHERE key = 'jw_schedule_expected_chunk_count_401'",
        [`jw_schedule_expected_chunk_count_${semesterJwId}`],
      );
      db.run(
        "UPDATE upstream_fetches SET context = replace(context, 'semester_id=401', ?)",
        [`semester_id=${semesterJwId}`],
      );
    } finally {
      db.close();
    }
  });

  it("course.official-profile-import", async () => {
    await apply();
    const legacy = await section();
    const addedId = courseJwId + 1;
    const category = await prisma.courseCategory.create({
      data: { nameCn: "目录类别", nameEn: "Existing translation" },
    });
    change(
      "CREATE TABLE catalog_teach_course_infos (id INTEGER, code TEXT, payload_json TEXT)",
    );
    change(
      "CREATE TABLE catalog_teach_lesson_infos (id INTEGER, code TEXT, courseId INTEGER, semester_id INTEGER, payload_json TEXT)",
    );

    const courseProfile = {
      id: courseJwId,
      code: "FIXTURE-NEW",
      desc: { cn: "<p>简介</p>", en: null },
    };
    const added = {
      id: addedId,
      code: "ADDED",
      name: { cn: "目录课程" },
      courseCategory: category.nameCn,
    };
    for (const profile of [courseProfile, added]) {
      change(
        "INSERT INTO catalog_teach_course_infos VALUES (?, ?, ?)",
        profile.id,
        profile.code,
        JSON.stringify(profile),
      );
    }
    const sectionProfile = {
      id: sectionJwId,
      code: legacy.code,
      courseId: courseJwId,
      syllabus: [{ topic: "Topic" }],
    };
    const missing = {
      ...sectionProfile,
      id: sectionJwId + 1,
      code: "FIXTURE.03",
    };
    const wrongTerm = { ...missing, id: sectionJwId + 2, code: "WRONG-TERM" };
    const wrongCourse = {
      ...missing,
      id: sectionJwId + 3,
      code: "WRONG-COURSE",
      courseId: addedId,
    };
    const retiredAt = new Date(originalTime - 1000);
    const archived = await prisma.section.create({
      data: {
        jwId: sectionJwId + 4,
        code: legacy.code,
        courseId: legacy.courseId,
        semesterId: legacy.semesterId,
        retiredAt,
      },
    });
    await prisma.section.createMany({
      data: [
        {
          jwId: wrongTerm.id,
          code: wrongTerm.code,
          courseId: legacy.courseId,
        },
        {
          jwId: wrongCourse.id,
          code: wrongCourse.code,
          courseId: legacy.courseId,
          semesterId: legacy.semesterId,
        },
      ],
    });
    for (const profile of [sectionProfile, missing, wrongTerm, wrongCourse]) {
      change(
        "INSERT INTO catalog_teach_lesson_infos VALUES (?, ?, ?, ?, ?)",
        profile.id,
        profile.code,
        profile.courseId,
        semesterJwId,
        JSON.stringify(profile),
      );
    }

    const applied = await apply();
    strictEqual(applied.reconciliation.officialProfiles?.sectionMissing, 1);
    strictEqual(
      applied.reconciliation.officialProfiles?.sectionIdentityConflicts,
      2,
    );
    const current = await section();
    strictEqual(current.id, legacy.id);
    strictEqual(current.code, legacy.code);
    strictEqual(current.course.code, legacy.course.code);
    deepStrictEqual(current.course.officialProfile, courseProfile);
    deepStrictEqual(current.officialProfile, sectionProfile);
    deepStrictEqual(
      await prisma.section.findUniqueOrThrow({ where: { id: archived.id } }),
      archived,
    );

    const addedCourse = () =>
      prisma.course.findUniqueOrThrow({
        where: { jwId: addedId },
        include: { category: true },
      });
    const inserted = await addedCourse();
    strictEqual(inserted.nameCn, added.name.cn);
    strictEqual(inserted.officialCatalogOnly, true);
    deepStrictEqual(inserted.category, category);

    const renamed = { ...added, name: { cn: "目录更名" } };
    change(
      "UPDATE catalog_teach_course_infos SET payload_json = ? WHERE id = ?",
      JSON.stringify(renamed),
      addedId,
    );
    await apply();
    strictEqual((await addedCourse()).nameCn, renamed.name.cn);

    change(
      `UPDATE ${catalog}_course SET id = ?, code = ?, cn = ?`,
      addedId,
      "ARCHIVE",
      "学期课程",
    );
    await apply();
    const promoted = (await section()).course;
    strictEqual(promoted.id, inserted.id);
    strictEqual(promoted.nameCn, "学期课程");
    strictEqual(promoted.officialCatalogOnly, false);

    change("DROP TABLE catalog_teach_course_infos");
    change("DROP TABLE catalog_teach_lesson_infos");
    await apply();
    deepStrictEqual((await addedCourse()).officialProfile, renamed);
    deepStrictEqual((await section()).officialProfile, sectionProfile);
  }, 60_000);

  it("course.static-section-course-link", async () => {
    await apply();
    strictEqual((await section()).course.jwId, courseJwId);
    change(`UPDATE ${catalog}_course SET id = ?`, courseJwId + 1);
    await apply();
    strictEqual((await section()).course.jwId, courseJwId + 1);
    const before = await storedRevision();
    change(`DELETE FROM ${catalog}_course`);
    await rejects(apply, /Course jwId is missing for lesson parent/);
    deepStrictEqual(await storedRevision(), before);
    strictEqual((await section()).course.jwId, courseJwId + 1);
  }, 60_000);

  it("course.static-classification-unsupported", async () => {
    change(`ALTER TABLE ${catalog}_courseCategory ADD COLUMN cn TEXT`);
    change(
      `INSERT INTO ${catalog}_courseCategory (parent_store_id, cn) VALUES (11, ?)`,
      `自然科学-${base}`,
    );
    await apply();
    strictEqual((await section()).course.classifyId, null);
    const classify = await prisma.courseClassify.create({
      data: { nameCn: `obsolete-${base}` },
    });
    await prisma.course.update({
      where: { jwId: courseJwId },
      data: { classifyId: classify.id },
    });
    await apply();
    strictEqual((await section()).course.classifyId, null);
  }, 60_000);

  it("section.source-import-atomicity", async () => {
    change("UPDATE upstream_fetches SET ok = 0 WHERE source = ?", catalog);
    const emptyRevision = await storedRevision();
    await rejects(apply, /fetch|coverage|complete/i);
    strictEqual(
      await prisma.semester.count({ where: { jwId: semesterJwId } }),
      0,
    );
    strictEqual(await prisma.course.count({ where: { jwId: courseJwId } }), 0);
    strictEqual(
      await prisma.section.count({ where: { jwId: sectionJwId } }),
      0,
    );
    deepStrictEqual(await storedRevision(), emptyRevision);
    change("UPDATE upstream_fetches SET ok = 1 WHERE source = ?", catalog);
    await apply();
    const group = () =>
      prisma.staticImportState.findMany({
        where: { id: { notIn: ["global", "section-page-core-source"] } },
        orderBy: { id: "asc" },
      });
    const source = () =>
      prisma.staticImportState.findUniqueOrThrow({
        where: { id: "section-page-core-source" },
      });
    const firstGroups = await group();
    const firstAssignments = await prisma.teacherAssignment.findMany();
    await apply(); // Changed file timestamp, identical school data.
    deepStrictEqual(await group(), firstGroups);
    deepStrictEqual(
      await prisma.teacherAssignment.findMany(),
      firstAssignments,
    );
    const before = await storedRevision();
    const beforeSource = await source();
    strictEqual(beforeSource.snapshotSha256, before?.snapshotSha256);
    const current = await section();
    // A real PostgreSQL trigger fails the final revision write, after all
    // catalog writes and lifecycle auditing have run in the same transaction.
    await prisma.$executeRawUnsafe(
      `CREATE FUNCTION public.reject_static_contract_${base}() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN IF NEW."snapshotSha256" <> OLD."snapshotSha256" THEN RAISE EXCEPTION 'static contract final write rejected'; END IF; RETURN NEW; END $$`,
    );
    await prisma.$executeRawUnsafe(
      `CREATE TRIGGER reject_static_contract_${base} BEFORE UPDATE ON public."StaticImportState" FOR EACH ROW EXECUTE FUNCTION public.reject_static_contract_${base}()`,
    );
    try {
      change(`UPDATE ${catalog}_course SET cn = 'Changed but rolled back'`);
      change(`UPDATE ${catalog} SET credits = 99`);
      await rejects(apply, /static contract final write rejected/);
      deepStrictEqual(await storedRevision(), before);
      deepStrictEqual(await section(), current);
      deepStrictEqual(await source(), beforeSource);
      deepStrictEqual(await group(), firstGroups);
    } finally {
      await prisma.$executeRawUnsafe(
        `DROP TRIGGER reject_static_contract_${base} ON public."StaticImportState"`,
      );
      await prisma.$executeRawUnsafe(
        `DROP FUNCTION public.reject_static_contract_${base}()`,
      );
    }
    await apply();
    strictEqual((await section()).course.nameCn, "Changed but rolled back");
    strictEqual((await section()).credits, 99);
    const committed = await storedRevision();
    strictEqual(committed?.snapshotSha256, snapshotSha256);
    strictEqual(
      committed?.snapshotGeneratedAt.toISOString(),
      observedAt.toISOString(),
    );
    strictEqual(committed?.transformRevision, STATIC_IMPORT_TRANSFORM_REVISION);
  }, 60_000);

  it("section.source-section-presence", async () => {
    const { current, missing } = await presenceFixture();
    await apply();
    strictEqual((await section()).retiredAt, null);
    strictEqual(
      (
        await prisma.section.findUniqueOrThrow({ where: { id: missing.id } })
      ).retiredAt?.toISOString(),
      observedAt.toISOString(),
    );
    // The same upstream identity returns without replacing its database row.
    change(`UPDATE ${catalog} SET id = ?`, missing.jwId);
    await apply();
    strictEqual(
      (await prisma.section.findUniqueOrThrow({ where: { id: missing.id } }))
        .retiredAt,
      null,
    );
    strictEqual(
      (
        await prisma.section.findUniqueOrThrow({ where: { id: current.id } })
      ).retiredAt?.toISOString(),
      observedAt.toISOString(),
    );
  }, 60_000);

  it("section.retirement-audit", async () => {
    const { current, missing } = await presenceFixture();
    await apply();
    const where = {
      targetType: "section",
      targetId: { in: [String(current.id), String(missing.id)] },
    };
    const rows = await prisma.auditLog.findMany({
      where,
      orderBy: { action: "asc" },
    });
    deepStrictEqual(
      rows
        .sort((a, b) => a.action.localeCompare(b.action))
        .map((row) => [row.action, row.targetId]),
      [
        ["section_reactivate", String(current.id)],
        ["section_retire", String(missing.id)],
      ],
    );
    for (const row of rows) {
      const metadata = row.metadata as Record<string, unknown>;
      strictEqual(metadata.snapshotSha256, snapshotSha256);
      strictEqual(metadata.observedAt, observedAt.toISOString());
    }
    await apply();
    strictEqual(await prisma.auditLog.count({ where }), 2);
  }, 60_000);

  it("section.retirement-report", async () => {
    await presenceFixture();
    const report = await apply();
    deepStrictEqual(report.reconciliation.sectionPresence, {
      status: "applied",
      scopeSemesterCount: 1,
      seenSectionCount: 1,
      missingSectionCount: 1,
      deactivatedCount: 1,
      reactivatedCount: 1,
      before: { active: 1, retired: 1, total: 2 },
      after: { active: 1, retired: 1, total: 2 },
    });
    strictEqual(report.outcome, "committed");
    strictEqual(report.snapshot.sha256, snapshotSha256);
    const replay = await apply();
    deepStrictEqual(replay.reconciliation.sectionPresence, {
      status: "applied",
      scopeSemesterCount: 1,
      seenSectionCount: 1,
      missingSectionCount: 0,
      deactivatedCount: 0,
      reactivatedCount: 0,
      before: { active: 1, retired: 1, total: 2 },
      after: { active: 1, retired: 1, total: 2 },
    });
  }, 60_000);
});
