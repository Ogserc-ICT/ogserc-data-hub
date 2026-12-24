-- One-off, run once after the licensee flag gate is deployed.
-- Returns staged before the deploy stored these messages as warnings. They are now notices: they say what the Hub
-- will do with the data and need no correction, but as warnings they would block a licensee from filing.
-- Only staged submissions change; filed ones keep their issues as filed. Safe to run more than once.
BEGIN;
UPDATE submissions s
SET issues = (
  SELECT jsonb_agg(
    CASE WHEN e->>'level' = 'warning' AND (
        e->>'message' LIKE 'Business unit "%" is not in Settings; it will be added.'
     OR e->>'message' = 'Feeder not in the register; it will be registered from this return.'
     OR e->>'message' = 'Monthly hours and technical sheets update the fields they carry; other fields keep their filed values.'
     OR e->>'message' LIKE 'Months in this layout carry no year; read as %'
    ) THEN jsonb_set(e, '{level}', '"info"') ELSE e END
    ORDER BY ord)
  FROM jsonb_array_elements(s.issues) WITH ORDINALITY AS t(e, ord)
)
WHERE s.status = 'staged'
  AND jsonb_array_length(s.issues) > 0
  AND EXISTS (
    SELECT 1 FROM jsonb_array_elements(s.issues) e
    WHERE e->>'level' = 'warning' AND (
        e->>'message' LIKE 'Business unit "%" is not in Settings; it will be added.'
     OR e->>'message' = 'Feeder not in the register; it will be registered from this return.'
     OR e->>'message' = 'Monthly hours and technical sheets update the fields they carry; other fields keep their filed values.'
     OR e->>'message' LIKE 'Months in this layout carry no year; read as %'
    )
  );
COMMIT;
