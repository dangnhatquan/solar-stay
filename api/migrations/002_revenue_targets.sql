-- KPI per month, split at the 15th. The month's KPI is phase1 + phase2, so the three can never disagree.
CREATE TABLE revenue_targets (
  id serial PRIMARY KEY,
  month text NOT NULL UNIQUE CHECK (month ~ '^\d{4}-(0[1-9]|1[0-2])$'),
  phase1 int NOT NULL CHECK (phase1 >= 0),
  phase2 int NOT NULL CHECK (phase2 >= 0)
);
CREATE TRIGGER audit AFTER INSERT OR UPDATE OR DELETE ON revenue_targets FOR EACH ROW EXECUTE FUNCTION write_audit();
