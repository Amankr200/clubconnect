CREATE TABLE IF NOT EXISTS trusted_devices (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  student_id BIGINT NOT NULL,
  public_key_jwk JSONB NOT NULL,
  device_label VARCHAR(100) NOT NULL DEFAULT '',
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  revoked_at TIMESTAMPTZ,
  CONSTRAINT fk_trusted_devices_student
    FOREIGN KEY (student_id) REFERENCES students(enrollment_id) ON DELETE CASCADE
);

CREATE UNIQUE INDEX IF NOT EXISTS trusted_devices_one_active_per_student_idx
  ON trusted_devices (student_id)
  WHERE is_active = TRUE;

CREATE TABLE IF NOT EXISTS trusted_device_challenges (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  device_id UUID NOT NULL,
  student_id BIGINT NOT NULL,
  challenge_hash VARCHAR(64) NOT NULL UNIQUE,
  expires_at TIMESTAMPTZ NOT NULL,
  used_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT fk_trusted_device_challenges_device
    FOREIGN KEY (device_id) REFERENCES trusted_devices(id) ON DELETE CASCADE,
  CONSTRAINT fk_trusted_device_challenges_student
    FOREIGN KEY (student_id) REFERENCES students(enrollment_id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS trusted_device_challenges_cleanup_idx
  ON trusted_device_challenges (expires_at);
CREATE INDEX IF NOT EXISTS trusted_device_challenges_device_idx
  ON trusted_device_challenges (device_id, used_at);

CREATE TABLE IF NOT EXISTS qr_credentials (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  nonce VARCHAR(64) NOT NULL UNIQUE,
  pass_id BIGINT NOT NULL,
  registration_id INTEGER NOT NULL,
  event_id UUID NOT NULL,
  issued_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  expires_at TIMESTAMPTZ NOT NULL,
  redeemed_at TIMESTAMPTZ,
  redeemed_by UUID,
  CONSTRAINT fk_qr_credentials_pass
    FOREIGN KEY (pass_id) REFERENCES event_passes(id) ON DELETE CASCADE,
  CONSTRAINT fk_qr_credentials_registration
    FOREIGN KEY (registration_id) REFERENCES event_registrations(id) ON DELETE CASCADE,
  CONSTRAINT fk_qr_credentials_event
    FOREIGN KEY (event_id) REFERENCES venue_bookings(id) ON DELETE CASCADE,
  CONSTRAINT fk_qr_credentials_redeemer
    FOREIGN KEY (redeemed_by) REFERENCES users(id) ON DELETE SET NULL
);

CREATE INDEX IF NOT EXISTS qr_credentials_nonce_redeemed_idx
  ON qr_credentials (nonce, redeemed_at);
CREATE INDEX IF NOT EXISTS qr_credentials_expiry_idx
  ON qr_credentials (expires_at);
