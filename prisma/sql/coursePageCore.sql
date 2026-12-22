-- @param $1:jwId
-- @param $2:offset
-- @param {Int} $3:limit
SELECT
  row_to_json(core) AS core
FROM
  (
    SELECT
      course.id,
      course."jwId",
      course.code,
      course."nameCn",
      course."nameEn",
      course."officialProfile",
      CASE
        WHEN education.id IS NOT NULL THEN json_build_object(
          'nameCn',
          education."nameCn",
          'nameEn',
          education."nameEn"
        )
      END AS "educationLevel",
      CASE
        WHEN category.id IS NOT NULL THEN json_build_object(
          'nameCn',
          category."nameCn",
          'nameEn',
          category."nameEn"
        )
      END AS category,
      CASE
        WHEN class.id IS NOT NULL THEN json_build_object(
          'nameCn',
          class."nameCn",
          'nameEn',
          class."nameEn"
        )
      END AS "classType",
      CASE
        WHEN type.id IS NOT NULL THEN json_build_object('nameCn', type."nameCn", 'nameEn', type."nameEn")
      END AS type,
      (
        SELECT
          count(*)
        FROM
          "Section"
        WHERE
          "courseId" = course.id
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
                'stdCount',
                page."stdCount",
                'limitCount',
                page."limitCount",
                'semester',
                CASE
                  WHEN page."semesterName" IS NOT NULL THEN json_build_object('nameCn', page."semesterName")
                END,
                'campus',
                CASE
                  WHEN campus.id IS NOT NULL THEN json_build_object(
                    'jwId',
                    campus."jwId",
                    'nameCn',
                    campus."nameCn",
                    'nameEn',
                    campus."nameEn"
                  )
                END,
                'teachers',
                COALESCE(
                  (
                    SELECT
                      json_agg(
                        json_build_object(
                          'nameCn',
                          teacher."nameCn",
                          'nameEn',
                          teacher."nameEn"
                        )
                        ORDER BY
                          membership."B"
                      )
                    FROM
                      "_SectionTeachers" membership
                      JOIN "Teacher" teacher ON teacher.id = membership."B"
                    WHERE
                      membership."A" = page.id
                  ),
                  '[]'::json
                )
              )
              ORDER BY
                page."semesterStart" DESC NULLS LAST,
                page."semesterJwId" DESC,
                page.code,
                page."jwId"
            )
          FROM
            (
              SELECT
                section.id,
                section."jwId",
                section.code,
                section."stdCount",
                section."limitCount",
                section."campusId",
                semester."nameCn" AS "semesterName",
                semester."startDate" AS "semesterStart",
                semester."jwId" AS "semesterJwId"
              FROM
                "Section" section
                LEFT JOIN "Semester" semester ON semester.id = section."semesterId"
              WHERE
                section."courseId" = course.id
              ORDER BY
                "semesterStart" DESC NULLS LAST,
                "semesterJwId" DESC,
                section.code,
                section."jwId"
              LIMIT
                $3
              OFFSET
                $2::bigint
            ) page
            LEFT JOIN "Campus" campus ON campus.id = page."campusId"
        ),
        '[]'::json
      ) AS sections
    FROM
      "Course" course
      LEFT JOIN "EducationLevel" education ON education.id = course."educationLevelId"
      LEFT JOIN "CourseCategory" category ON category.id = course."categoryId"
      LEFT JOIN "ClassType" class ON class.id = course."classTypeId"
      LEFT JOIN "CourseType" type ON type.id = course."typeId"
    WHERE
      course."jwId" = $1
  ) core
