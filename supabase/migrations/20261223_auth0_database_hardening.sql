begin;

-- 1. users: allow pre-org registration sync & survive single-org deletion
ALTER TABLE public.users ALTER COLUMN auth0_org_id DROP NOT NULL;

ALTER TABLE public.users
DROP CONSTRAINT IF EXISTS users_auth0_org_id_fkey;

ALTER TABLE public.users
ADD CONSTRAINT users_auth0_org_id_fkey FOREIGN KEY (auth0_org_id) REFERENCES public.organizations (auth0_org_id) ON UPDATE CASCADE ON DELETE SET NULL;

-- 2. user_credentials: reject blank-string identifiers & index provider lookups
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

-- 3. invitations: token_hash support + lookup/partial indexes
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

-- 4. billing_webhook_events: fast replay queue for unprocessed events
CREATE INDEX IF NOT EXISTS billing_webhook_events_unprocessed_idx ON public.billing_webhook_events USING btree (provider, received_at)
WHERE
    processed_at IS NULL;

-- 5. Transactional invitation acceptance RPC (explicit privilege ordering)
create or replace function public.accept_invitation_tx(
  p_token_hash text,
  p_auth0_user_id text,
  p_email text default null,
  p_full_name text default '',
  p_first_name text default '',
  p_last_name text default '',
  p_manager_id text default null
)
returns table (
  invitation_id uuid,
  auth0_org_id text,
  member_id uuid,
  role public.org_role
)
language plpgsql
security definer
set search_path = public
as $$
declare
  v_inv public.invitations%rowtype;
  v_member_id uuid;
  v_clean_manager_id text := nullif(btrim(coalesce(p_manager_id, '')), '');
  v_clean_email text := nullif(lower(btrim(coalesce(p_email, ''))), '');
begin
  select *
    into v_inv
    from public.invitations
   where token_hash = p_token_hash
   for update;

  if not found then
    raise exception 'INVITATION_NOT_FOUND' using errcode = 'P0002';
  end if;

  if v_inv.revoked_at is not null then
    raise exception 'INVITATION_REVOKED' using errcode = 'P0001';
  end if;

  if v_inv.expires_at <= now() then
    raise exception 'INVITATION_EXPIRED' using errcode = 'P0001';
  end if;

  if v_inv.accepted_at is not null and v_inv.accepted_member_id is not null then
    return query select v_inv.id, v_inv.auth0_org_id, v_inv.accepted_member_id, v_inv.role;
    return;
  end if;

  if v_inv.email is not null and v_clean_email is not null
     and lower(v_inv.email::text) <> v_clean_email then
    raise exception 'INVITATION_EMAIL_MISMATCH' using errcode = 'P0001';
  end if;

  insert into public.users (auth0_user_id, auth0_org_id, email)
  values (p_auth0_user_id, v_inv.auth0_org_id, coalesce(v_clean_email, v_inv.email::text))
  on conflict (auth0_user_id) do update
    set auth0_org_id = coalesce(public.users.auth0_org_id, excluded.auth0_org_id),
        email = coalesce(excluded.email, public.users.email),
        updated_at = now();

  insert into public.user_credentials (auth0_org_id, auth0_user_id, email, email_verified)
  values (
    v_inv.auth0_org_id,
    p_auth0_user_id,
    coalesce(v_clean_email, v_inv.email::text),
    v_clean_email is not null
  )
  on conflict (auth0_org_id, auth0_user_id) do update
    set email = coalesce(excluded.email, public.user_credentials.email),
        updated_at = now();

  insert into public.org_members (
    auth0_org_id,
    auth0_user_id,
    role,
    status,
    full_name,
    first_name,
    last_name,
    manager_id
  )
  values (
    v_inv.auth0_org_id,
    p_auth0_user_id,
    v_inv.role,
    'active'::public.member_status,
    coalesce(p_full_name, ''),
    coalesce(p_first_name, ''),
    coalesce(p_last_name, ''),
    v_clean_manager_id
  )
  on conflict (auth0_org_id, auth0_user_id) do update
    set role = case
          when public.org_members.role = 'owner'::public.org_role then public.org_members.role
          when public.org_members.role = 'admin'::public.org_role and excluded.role in ('manager'::public.org_role, 'member'::public.org_role) then public.org_members.role
          when public.org_members.role = 'manager'::public.org_role and excluded.role = 'member'::public.org_role then public.org_members.role
          else excluded.role
        end,
        status = 'active'::public.member_status,
        full_name = case when excluded.full_name <> '' then excluded.full_name else public.org_members.full_name end,
        first_name = case when excluded.first_name <> '' then excluded.first_name else public.org_members.first_name end,
        last_name = case when excluded.last_name <> '' then excluded.last_name else public.org_members.last_name end,
        updated_at = now()
  returning id into v_member_id;

  update public.invitations
     set accepted_at = now(),
         accepted_member_id = v_member_id
   where id = v_inv.id;

  return query select v_inv.id, v_inv.auth0_org_id, v_member_id, v_inv.role;
end;
$$;

COMMIT;