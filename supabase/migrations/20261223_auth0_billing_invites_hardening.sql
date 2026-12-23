-- Idempotent indexes for invitation lookup and webhook replay
CREATE UNIQUE INDEX IF NOT EXISTS invitations_token_uidx ON public.invitations USING btree (token);

CREATE INDEX IF NOT EXISTS invitations_org_email_active_idx ON public.invitations USING btree (auth0_org_id, email)
WHERE
    accepted_at IS NULL
    AND revoked_at IS NULL;

CREATE INDEX IF NOT EXISTS billing_webhook_events_unprocessed_idx ON public.billing_webhook_events USING btree (provider, received_at)
WHERE
    processed_at IS NULL;

-- Transactional invitation acceptance RPC (enforces parent FK order + row lock)
create or replace function public.accept_invitation_tx(
  p_token text,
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
begin
  select *
    into v_inv
    from public.invitations
   where token = p_token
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

  if v_inv.email is not null and p_email is not null
     and lower(v_inv.email::text) <> lower(btrim(p_email)) then
    raise exception 'INVITATION_EMAIL_MISMATCH' using errcode = 'P0001';
  end if;

  -- Ensure parent users/user_credentials rows exist before org_members FK checks
  insert into public.users (auth0_user_id, email)
  values (p_auth0_user_id, coalesce(nullif(btrim(p_email), ''), v_inv.email::text, ''))
  on conflict (auth0_user_id) do update
    set email = case when excluded.email <> '' then excluded.email else public.users.email end;

  insert into public.user_credentials (auth0_org_id, auth0_user_id)
  values (v_inv.auth0_org_id, p_auth0_user_id)
  on conflict (auth0_org_id, auth0_user_id) do nothing;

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
    set role = greatest(public.org_members.role, excluded.role),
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