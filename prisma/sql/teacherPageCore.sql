-- @param $1:id
-- @param $2:offset
-- @param {Int} $3:limit
SELECT
  row_to_json(core) AS core
FROM
  (
    SELECT
      teacher.id,
      teacher."nameCn",
      teacher."nameEn",
      teacher.email,
      teacher.telephone,
      teacher.mobile,
      teacher.address,
      CASE
        WHEN department.id IS NOT NULL THEN json_build_object(
          'nameCn',
          department."nameCn",
          'nameEn',
          department."nameEn"
        )
      END AS department,
      CASE
        WHEN title.id IS NOT NULL THEN json_build_object(
          'nameCn',
          title."nameCn",
          'nameEn',
          title."nameEn"
        )
      END AS "teacherTitle",
      (
        SELECT
          count(*)
        FROM
          "_SectionTeachers"
        WHERE
          "B" = teacher.id
      ) AS "sectionCount",
      COALESCE(
        (
          SELECT
            json_agg(
              json_build_object(
                'jwId',
                page."jwId",
                'code',
                page.code,
                'credits',
                CASE
                  WHEN page.credits > '-Infinity'::float8
                  AND page.credits < 'Infinity'::float8 THEN page.credits
                END,
                'course',
                json_build_object(
                  'nameCn',
                  page."courseNameCn",
                  'nameEn',
                  page."courseNameEn"
                ),
                'semester',
                CASE
                  WHEN page."semesterName" IS NOT NULL THEN json_build_object('nameCn', page."semesterName")
                END,
                'teachers',
                COALESCE(
                  (
                    SELECT
                      json_agg(
                        json_build_object(
                          'nameCn',
                          instructor."nameCn",
                          'nameEn',
                          instructor."nameEn"
                        )
                        ORDER BY
                          membership."B"
                      )
                    FROM
                      "_SectionTeachers" membership
                      JOIN "Teacher" instructor ON instructor.id = membership."B"
                    WHERE
                      membership."A" = page.id
                  ),
                  '[]'::json
                )
              )
              ORDER BY
                page."semesterStart" DESC NULLS LAST,
                page."semesterJwId" DESC,
                page."courseNameCn",
                page."jwId"
            )
          FROM
            (
              SELECT
                section.id,
                section."jwId",
                section.code,
                section.credits,
                course."nameCn" AS "courseNameCn",
                course."nameEn" AS "courseNameEn",
                semester."nameCn" AS "semesterName",
                semester."startDate" AS "semesterStart",
                semester."jwId" AS "semesterJwId"
              FROM
                "_SectionTeachers" membership
                JOIN "Section" section ON section.id = membership."A"
                JOIN "Course" course ON course.id = section."courseId"
                LEFT JOIN "Semester" semester ON semester.id = section."semesterId"
              WHERE
                membership."B" = teacher.id
              ORDER BY
                "semesterStart" DESC NULLS LAST,
                "semesterJwId" DESC,
                "courseNameCn",
                section."jwId"
              LIMIT
                $3
              OFFSET
                $2::bigint
            ) page
        ),
        '[]'::json
      ) AS sections
    FROM
      "Teacher" teacher
      LEFT JOIN "Department" department ON department.id = teacher."departmentId"
      LEFT JOIN "TeacherTitle" title ON title.id = teacher."teacherTitleId"
    WHERE
      teacher.id = $1
  ) core
