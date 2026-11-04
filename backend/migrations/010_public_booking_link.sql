ALTER TABLE users
  ADD COLUMN booking_token uuid NOT NULL DEFAULT gen_random_uuid();

CREATE UNIQUE INDEX users_booking_token_idx ON users (booking_token);
