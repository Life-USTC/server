import type { RequestEvent } from "@sveltejs/kit";
import { expect } from "vitest";
import { catalogTableApiFilters } from "@/features/catalog/lib/catalog-advanced-filters";
import {
  listCourseTableSummaries,
  listSectionTableSummaries,
  listTeacherTableSummaries,
} from "@/features/catalog/server/catalog-table-read-model";
import { getCoursesRoute } from "@/lib/api/routes/academic-course-routes";
import { getSectionsRoute } from "@/lib/api/routes/academic-section-routes";
import { getTeachersRoute } from "@/lib/api/routes/academic-teacher-routes";
import { createGraphqlRequestHandler } from "@/lib/graphql/server";
import { catalogReadTest as it } from "../shared/catalog-read-fixture";
import { ownAnonymousMcpHarness } from "./mcp/_harness/client";

it("catalog.advanced-filter-protocol-parity", async ({
  catalogRead: { run, request, fixture },
}) =>
  run(async () => {
    const owned = ownAnonymousMcpHarness({ run: request });
    try {
      await owned.initialize();
      const cases = [
        {
          kind: "courses",
          type: "CourseFilter",
          tool: "catalog_course_search",
          route: getCoursesRoute,
          web: listCourseTableSummaries,
          filter: { name: "Contract Course", code: "course-1" },
          ids: [fixture.courses[1].id],
        },
        {
          kind: "teachers",
          type: "TeacherFilter",
          tool: "catalog_teacher_search",
          route: getTeachersRoute,
          web: listTeacherTableSummaries,
          filter: {
            name: "Same Name",
            email: "-1@example.test",
            departmentIds: fixture.departments.map((row) => row.id),
            teacherTitleIds: [fixture.titles[1].id],
            sectionCount: 1,
            sectionCountOp: "between",
            sectionCountMax: 1,
          },
          ids: [fixture.teachers[1].id],
        },
        {
          kind: "sections",
          type: "SectionFilter",
          tool: "catalog_section_search",
          route: getSectionsRoute,
          web: listSectionTableSummaries,
          filter: {
            courseCode: "course-1",
            semesterIds: [fixture.semester.id],
            teacherCount: 1,
            teacherCountOp: "gte",
            sort: "code",
            order: "desc",
          },
          ids: [fixture.sections[1].id],
        },
        {
          kind: "teachers",
          type: "TeacherFilter",
          tool: "catalog_teacher_search",
          route: getTeachersRoute,
          web: listTeacherTableSummaries,
          filter: {
            departmentId: fixture.departments[0].id,
            departmentIds: [fixture.departments[1].id],
          },
          ids: [],
        },
      ];
      for (const row of cases) {
        const filter = Object.fromEntries(
          Object.entries(row.filter).filter(([, v]) => v !== undefined),
        );
        const web = await request(async () => {
          const result = await row.web({
            filters: catalogTableApiFilters(filter),
            pagination: { page: 1, pageSize: 1 },
          });
          return result.data.map((item) => item.id);
        });
        expect(web).toEqual(row.ids);
        const params = new URLSearchParams({
          ...Object.fromEntries(
            Object.entries(filter).map(([k, v]) => [k, String(v)]),
          ),
          pageSize: "1",
        });
        const response = await request(() =>
          row.route(
            new Request(
              `http://localhost:3000/api/catalog/${row.kind}?${params}`,
            ),
          ),
        );
        expect(response.status).toBe(200);
        const rest = await response.json();
        expect(rest.data.map((item: { id: number }) => item.id)).toEqual(
          row.ids,
        );
        const gql = await request(() =>
          createGraphqlRequestHandler(false)({
            request: new Request("http://localhost:3000/api/graphql", {
              method: "POST",
              headers: { "content-type": "application/json" },
              body: JSON.stringify({
                query: `query($filter: ${row.type}) { catalog { ${row.kind}(filter: $filter, page: {pageSize: 1}) { items { id } pageInfo { total } } } }`,
                variables: { filter },
              }),
            }),
            locals: { locale: "zh-cn" },
          } as RequestEvent),
        );
        const body = await gql.json();
        expect(body.errors).toBeUndefined();
        expect(
          body.data.catalog[row.kind].items.map((item: { id: number }) =>
            Number(item.id),
          ),
        ).toEqual(row.ids);
        expect(body.data.catalog[row.kind].pageInfo.total).toBe(
          rest.pagination.total,
        );
        const mcp = await owned.client.call<{
          data: { id: number }[];
          pagination: { total: number };
        }>(row.tool, { ...filter, limit: 1, mode: "full" });
        expect(mcp.data.map((item) => item.id)).toEqual(row.ids);
        expect(mcp.pagination.total).toBe(rest.pagination.total);
      }
    } finally {
      await owned.client.close();
    }
  }));
