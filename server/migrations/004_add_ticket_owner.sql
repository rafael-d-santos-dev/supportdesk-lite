ALTER TABLE tickets
  ADD COLUMN IF NOT EXISTS created_by_user_id INTEGER NULL;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_constraint c
    JOIN pg_attribute a
      ON a.attrelid = c.conrelid
     AND a.attnum = ANY (c.conkey)
    WHERE c.conrelid = 'tickets'::regclass
      AND c.contype = 'f'
      AND (
        c.conname = 'fk_tickets_created_by_user_id'
        OR a.attname = 'created_by_user_id'
      )
  ) THEN
    ALTER TABLE tickets
      ADD CONSTRAINT fk_tickets_created_by_user_id
      FOREIGN KEY (created_by_user_id)
      REFERENCES users(id)
      ON DELETE RESTRICT;
  END IF;
END
$$;

CREATE INDEX IF NOT EXISTS idx_tickets_created_by_user_id
  ON tickets (created_by_user_id);
