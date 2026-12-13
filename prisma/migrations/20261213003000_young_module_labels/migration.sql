-- Use the school's native module code. Limit writes to missing or matching
-- short labels so a newer import or an unfamiliar source value is left alone.
UPDATE public."YoungEvent" AS event
SET "module" = education.label
FROM (VALUES
  ('d', '德', '德育'),
  ('z', '智', '智育'),
  ('t', '体', '体育'),
  ('m', '美', '美育'),
  ('l', '劳', '劳育')
) AS education(code, short_label, label)
WHERE event."moduleCode" = education.code
  AND (event."module" IS NULL OR event."module" IN ('', education.short_label));
