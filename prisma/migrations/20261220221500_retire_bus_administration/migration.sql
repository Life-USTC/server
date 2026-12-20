-- Keep historical versions readable. The public planner no longer imports
-- schedules, and saved user journeys only need to register a missing stop.
DO $retire_bus_administration$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'life_ustc_runtime') THEN
    RETURN;
  END IF;

  REVOKE INSERT, UPDATE, DELETE ON TABLE
    "BusScheduleVersion", "BusTrip", "BusRoute", "BusRouteStop"
    FROM life_ustc_runtime;
  REVOKE UPDATE, DELETE ON TABLE "BusCampus" FROM life_ustc_runtime;
  GRANT INSERT ON TABLE "BusCampus" TO life_ustc_runtime;
  REVOKE USAGE, SELECT ON SEQUENCE
    "BusScheduleVersion_id_seq", "BusTrip_id_seq", "BusRouteStop_id_seq"
    FROM life_ustc_runtime;
END
$retire_bus_administration$;
