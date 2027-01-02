-- Use a real application login so that owner and superuser privileges cannot hide RLS failures.
BEGIN READ ONLY;
DO $$
BEGIN
  IF current_user <> 'life_ustc_runtime' OR EXISTS (SELECT FROM "Todo")
     OR EXISTS (SELECT FROM "SavedItem") THEN
    RAISE EXCEPTION 'Private data visible without a user context';
  END IF;
END $$;
SET LOCAL app.user_id = :'student';
DO $$
BEGIN
  IF NOT EXISTS (SELECT FROM "SavedItem" WHERE id = 'upgrade-course')
     OR EXISTS (SELECT FROM "Todo" WHERE id = 'upgrade-private') THEN
    RAISE EXCEPTION 'Student access changed';
  END IF;
END $$;
SET LOCAL app.user_id = :'admin';
DO $$
BEGIN
  IF NOT EXISTS (SELECT FROM "Todo" WHERE id = 'upgrade-private' AND title = 'Private reminder')
     OR EXISTS (SELECT FROM "SavedItem" WHERE id = 'upgrade-course') THEN
    RAISE EXCEPTION 'Second account access changed';
  END IF;
END $$;
ROLLBACK;
