CREATE EXTENSION IF NOT EXISTS btree_gist;

CREATE TABLE users (
  id serial PRIMARY KEY,
  username text NOT NULL UNIQUE,
  display_name text NOT NULL,
  password_hash text NOT NULL,
  active boolean NOT NULL DEFAULT true,
  session_version int NOT NULL DEFAULT 1,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE rooms (
  id serial PRIMARY KEY,
  code text NOT NULL,
  name text NOT NULL,
  checkin_guide text NOT NULL DEFAULT '',
  board_title text NOT NULL DEFAULT 'Giá khai trương',
  rates jsonb NOT NULL,
  later_rates jsonb,
  amenities text[] NOT NULL DEFAULT '{}',
  photos jsonb NOT NULL DEFAULT '[null,null,null,null,null]',
  created_at timestamptz NOT NULL DEFAULT now(),
  deleted_at timestamptz
);
CREATE UNIQUE INDEX rooms_code_live ON rooms (code) WHERE deleted_at IS NULL;

CREATE TABLE bookings (
  id serial PRIMARY KEY,
  room_id int NOT NULL REFERENCES rooms,
  customer_name text NOT NULL DEFAULT '',
  phone text NOT NULL DEFAULT '',
  note text NOT NULL DEFAULT '',
  start_at timestamptz NOT NULL,
  end_at timestamptz NOT NULL,
  -- end_at plus cleaning time: the room cannot be sold before this moment
  blocked_until timestamptz NOT NULL,
  status text NOT NULL DEFAULT 'new' CHECK (status IN ('new','deposited','checked_in','completed','cancelled')),
  rates jsonb NOT NULL,
  total int NOT NULL CHECK (total >= 0),
  deposit int NOT NULL DEFAULT 0 CHECK (deposit >= 0),
  created_by int NOT NULL REFERENCES users,
  created_at timestamptz NOT NULL DEFAULT now(),
  deleted_at timestamptz,
  CHECK (end_at > start_at),
  CHECK (blocked_until >= start_at),
  -- last line of defence against double booking, whatever happens in the queue
  CONSTRAINT bookings_no_overlap EXCLUDE USING gist (
    room_id WITH =, tstzrange(start_at, blocked_until) WITH &&
  ) WHERE (status <> 'cancelled' AND deleted_at IS NULL)
);
CREATE INDEX bookings_start ON bookings (start_at);

CREATE TABLE guests (
  id serial PRIMARY KEY,
  booking_id int NOT NULL REFERENCES bookings,
  full_name text NOT NULL DEFAULT '',
  id_number text NOT NULL DEFAULT '',
  date_of_birth date,
  gender text NOT NULL DEFAULT '',
  address text NOT NULL DEFAULT '',
  photos text[] NOT NULL DEFAULT '{}',
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX guests_booking ON guests (booking_id);

CREATE TABLE audit_logs (
  id bigserial PRIMARY KEY,
  at timestamptz NOT NULL DEFAULT now(),
  actor text NOT NULL,
  action text NOT NULL,
  entity text NOT NULL,
  entity_id int NOT NULL,
  before jsonb,
  after jsonb
);
CREATE INDEX audit_entity ON audit_logs (entity, entity_id);

-- Every write goes through this trigger, so no code path can forget to log.
-- A write without a known actor is refused.
CREATE FUNCTION write_audit() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
  who text := nullif(current_setting('app.actor', true), '');
  b jsonb := CASE WHEN TG_OP <> 'INSERT' THEN to_jsonb(OLD) - 'password_hash' END;
  a jsonb := CASE WHEN TG_OP <> 'DELETE' THEN to_jsonb(NEW) - 'password_hash' END;
BEGIN
  IF who IS NULL THEN RAISE EXCEPTION 'write on % without an actor', TG_TABLE_NAME; END IF;
  IF a IS DISTINCT FROM b THEN
    INSERT INTO audit_logs (actor, action, entity, entity_id, before, after)
    VALUES (who, lower(TG_OP), TG_TABLE_NAME, coalesce((a->>'id')::int, (b->>'id')::int), b, a);
  END IF;
  RETURN NULL;
END $$;
CREATE TRIGGER audit AFTER INSERT OR UPDATE OR DELETE ON users FOR EACH ROW EXECUTE FUNCTION write_audit();
CREATE TRIGGER audit AFTER INSERT OR UPDATE OR DELETE ON rooms FOR EACH ROW EXECUTE FUNCTION write_audit();
CREATE TRIGGER audit AFTER INSERT OR UPDATE OR DELETE ON bookings FOR EACH ROW EXECUTE FUNCTION write_audit();
CREATE TRIGGER audit AFTER INSERT OR UPDATE OR DELETE ON guests FOR EACH ROW EXECUTE FUNCTION write_audit();

CREATE FUNCTION audit_is_append_only() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN RAISE EXCEPTION 'audit log is append-only'; END $$;
CREATE TRIGGER append_only BEFORE UPDATE OR DELETE ON audit_logs FOR EACH ROW EXECUTE FUNCTION audit_is_append_only();
