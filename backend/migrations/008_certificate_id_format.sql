DO $$
DECLARE
  certificate_id_length INTEGER;
BEGIN
  SELECT character_maximum_length
    INTO certificate_id_length
  FROM information_schema.columns
  WHERE table_schema = current_schema()
    AND table_name = 'certificates'
    AND column_name = 'certificate_id';

  IF certificate_id_length IS NOT NULL AND certificate_id_length < 300 THEN
    EXECUTE 'DROP TRIGGER IF EXISTS certificates_certificate_id_immutable ON certificates';
    EXECUTE 'ALTER TABLE certificates ALTER COLUMN certificate_id TYPE VARCHAR(300)';
  END IF;
END;
$$;

CREATE OR REPLACE FUNCTION prevent_certificate_id_change()
RETURNS TRIGGER AS $$
BEGIN
  IF NEW.certificate_id IS DISTINCT FROM OLD.certificate_id THEN
    RAISE EXCEPTION 'Certificate ID is immutable.';
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_trigger
    WHERE tgname = 'certificates_certificate_id_immutable'
      AND tgrelid = 'certificates'::regclass
      AND NOT tgisinternal
  ) THEN
    CREATE TRIGGER certificates_certificate_id_immutable
      BEFORE UPDATE OF certificate_id ON certificates
      FOR EACH ROW
      EXECUTE FUNCTION prevent_certificate_id_change();
  END IF;
END;
$$;
