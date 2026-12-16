-- PostgreSQL delivers NOTIFY only on successful commit.
CREATE FUNCTION intake_notify() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  PERFORM pg_notify('intake_events', TG_TABLE_NAME);
  RETURN NULL;
END;
$$;
CREATE TRIGGER application_events AFTER INSERT OR UPDATE ON "Application" FOR EACH ROW EXECUTE FUNCTION intake_notify();
CREATE TRIGGER job_events AFTER INSERT OR UPDATE ON "Job" FOR EACH ROW EXECUTE FUNCTION intake_notify();
CREATE TRIGGER mailbox_events AFTER UPDATE ON "Mailbox" FOR EACH ROW WHEN (OLD."lastSync" IS DISTINCT FROM NEW."lastSync" OR OLD.mode IS DISTINCT FROM NEW.mode) EXECUTE FUNCTION intake_notify();
