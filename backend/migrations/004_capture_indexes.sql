CREATE INDEX leads_email_lower_idx ON leads (lower(email)) WHERE email IS NOT NULL;
CREATE INDEX leads_phone_digits_idx ON leads ((regexp_replace(phone, '\D', '', 'g'))) WHERE phone IS NOT NULL;
