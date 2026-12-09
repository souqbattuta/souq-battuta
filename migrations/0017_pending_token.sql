-- Proof that this browser started the pending sign-up. The cookie holds the
-- token; only the hash is stored. Existing rows stay, with a null hash until
-- the person starts sign-up again.
alter table souq_pending add column if not exists token_hash text;
