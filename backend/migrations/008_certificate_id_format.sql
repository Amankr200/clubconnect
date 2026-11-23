ALTER TABLE certificates
  ALTER COLUMN certificate_id TYPE VARCHAR(255);

ALTER TABLE certificates
  DROP CONSTRAINT IF EXISTS certificates_certificate_id_key;

CREATE UNIQUE INDEX IF NOT EXISTS certificates_unique_active_certificate_id_idx
  ON certificates (certificate_id)
  WHERE status <> 'REVOKED';
