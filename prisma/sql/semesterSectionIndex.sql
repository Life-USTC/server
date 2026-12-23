-- @param $1:semesterJwId
SELECT
  COALESCE(
    (
      SELECT
        json_agg(
          json_build_object(
            'jwId',
            section."jwId",
            'code',
            section.code,
            'course',
            json_build_object('code', course.code, 'nameCn', course."nameCn"),
            'teachers',
            COALESCE(
              (
                SELECT
                  json_agg(
                    json_build_object('nameCn', teacher."nameCn")
                    ORDER BY
                      teacher."jwId"
                  )
                FROM
                  "_SectionTeachers" link
                  JOIN "Teacher" teacher ON teacher.id = link."B"
                WHERE
                  link."A" = section.id
              ),
              '[]'::json
            )
          )
          ORDER BY
            section."jwId"
        )
      FROM
        "Section" section
        JOIN "Course" course ON course.id = section."courseId"
      WHERE
        section."semesterId" = semester.id
        AND section."retiredAt" IS NULL
    ),
    '[]'::json
  ) AS sections
FROM
  "Semester" semester
WHERE
  semester."jwId" = $1
