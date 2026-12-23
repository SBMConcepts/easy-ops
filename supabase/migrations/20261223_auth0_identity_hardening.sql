-- 1. Allow global users rows to survive single-org deletions & pre-org syncs
ALTER TABLE public.users ALTER COLUMN auth0_org_id DROP NOT NULL;

ALTER TABLE public.users
DROP CONSTRAINT IF EXISTS users_auth0_org_id_fkey;

ALTER TABLE public.users
ADD CONSTRAINT users_auth0_org_id_fkey FOREIGN KEY (auth0_org_id) REFERENCES public.organizations (auth0_org_id) ON UPDATE CASCADE ON DELETE SET NULL;

-- 2. Normalize empty-string phone/email checks on user_credentials
ALTER TABLE public.user_credentials
ALTER COLUMN mobile_number
DROP DEFAULT;

ALTER TABLE public.user_credentials
DROP CONSTRAINT IF EXISTS user_credentials_identifier_chk;

alter table public.user_credentials
  add constraint user_credentials_identifier_chk
  check (
    nullif(btrim(email::text), '') is not null
    or nullif(btrim(mobile_number), '') is not null
  );

CREATE INDEX IF NOT EXISTS user_credentials_org_provider_idx ON public.user_credentials USING btree (
    auth0_org_id,
    identity_provider
);

-- 3. Add token_hash support & indexes on invitations for hashed-token lookups
ALTER TABLE public.invitations
ADD COLUMN IF NOT EXISTS token_hash text;

CREATE UNIQUE INDEX IF NOT EXISTS invitations_token_hash_uidx ON public.invitations USING btree (token_hash)
WHERE
    token_hash IS NOT NULL;

CREATE UNIQUE INDEX IF NOT EXISTS invitations_token_uidx ON public.invitations USING btree (token);

CREATE INDEX IF NOT EXISTS invitations_org_email_active_idx ON public.invitations USING btree (auth0_org_id, email)
WHERE
    accepted_at IS NULL
    AND revoked_at IS NULL;