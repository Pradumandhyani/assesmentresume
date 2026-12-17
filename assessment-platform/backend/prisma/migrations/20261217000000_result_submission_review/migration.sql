-- Administrators may explicitly review a student's code through the audited detail endpoint.
-- Private testcase payloads and judge diagnostics keep their existing access boundaries.
DO $$ BEGIN
  IF EXISTS (SELECT FROM pg_roles WHERE rolname = 'assessment_admin') THEN
    GRANT SELECT (source_code) ON submissions TO assessment_admin;
  END IF;
END $$;
