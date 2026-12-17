begin;

alter table study_private.access_history
  add column operation text not null default 'decision'
  check (operation in ('decision', 'revoke_sessions', 'delete_account'));

create or replace function public.study_admin_list(p_query text, p_status public.study_access,
  p_oldest boolean, p_offset integer) returns jsonb
language plpgsql stable security definer set search_path = ''
as $$
begin
  perform study_private.require_admin();
  return jsonb_build_object(
    'counts', (select jsonb_object_agg(status, total)
      from (select status, count(*) total from study_private.accounts group by status) c),
    'newCount', (select count(*) from auth.users u join study_private.accounts a on a.user_id = u.id
      where u.created_at >= now() - interval '7 days'),
    'activeCount', (select count(*) from auth.users u join study_private.accounts a on a.user_id = u.id
      where a.status = 'approved' and u.last_sign_in_at >= now() - interval '7 days'),
    'history', (select jsonb_agg(h order by id desc) from (
      select h.id, a.name as actor, t.name as target, h.previous, h.current, h.operation, h.reason, h.created_at
      from study_private.access_history h
      left join study_private.accounts a on a.user_id = h.actor
      left join study_private.accounts t on t.user_id = h.target
      order by h.id desc limit 20
    ) h),
    'accounts', (select jsonb_agg(r order by
      case when p_oldest is null then lower(r.name) end,
      case when p_oldest then r.created_at end asc, r.created_at desc, r.user_id) from (
      select a.user_id, a.name, a.status, a.is_admin, a.changed_at,
        u.email, u.created_at, u.email_confirmed_at, u.last_sign_in_at,
        (select count(*) from auth.sessions s where s.user_id = a.user_id
          and (s.not_after is null or s.not_after > now())) as session_count
      from study_private.accounts a join auth.users u on u.id = a.user_id
      where (p_status is null or a.status = p_status)
        and (strpos(lower(a.name), lower(left(coalesce(p_query, ''), 120))) > 0
          or strpos(lower(u.email), lower(left(coalesce(p_query, ''), 120))) > 0
          or coalesce(p_query, '') = '')
      order by case when p_oldest is null then lower(a.name) end,
        case when p_oldest then u.created_at end asc, u.created_at desc, a.user_id
      limit 26 offset greatest(0, least(p_offset, 100000))
    ) r));
end;
$$;

create or replace function public.study_admin_decide(p_user uuid, p_expected public.study_access,
  p_status public.study_access, p_reason text) returns void
language plpgsql security definer set search_path = ''
as $$
declare target study_private.accounts;
begin
  perform study_private.require_admin();
  select * into target from study_private.accounts where user_id = p_user for update;
  if not found or target.is_admin or p_user = auth.uid() then
    raise insufficient_privilege using message = 'admin_target_forbidden';
  end if;
  if target.status is distinct from p_expected then
    raise sqlstate 'PT409' using message = 'admin_conflict';
  end if;
  if p_status is null or not (
    (target.status = 'pending' and p_status in ('approved','rejected')) or
    (target.status = 'approved' and p_status in ('suspended','revoked')) or
    (target.status = 'suspended' and p_status in ('approved','revoked')) or
    (target.status in ('rejected','revoked') and p_status = 'approved')
  ) or char_length(p_reason) > 500 then
    raise invalid_parameter_value using message = 'admin_transition';
  end if;
  if p_status = 'approved' and not exists (
    select 1 from auth.users where id = p_user and email_confirmed_at is not null
  ) then
    raise invalid_parameter_value using message = 'admin_email_unconfirmed';
  end if;
  update study_private.accounts set status = p_status, changed_at = now() where user_id = p_user;
  insert into study_private.access_history(actor, target, previous, current, reason)
  values (auth.uid(), p_user, target.status, p_status, nullif(trim(p_reason), ''));
  if p_status in ('revoked','rejected','suspended') then
    delete from auth.refresh_tokens where session_id in
      (select id from auth.sessions where user_id = p_user);
    delete from auth.sessions where user_id = p_user;
  end if;
end;
$$;


create function public.study_admin_account_action(p_user uuid, p_expected public.study_access,
  p_action text, p_confirmation text, p_reason text) returns void
language plpgsql security definer set search_path = ''
as $$
declare
  target study_private.accounts;
  target_email text;
begin
  perform study_private.require_admin();
  select * into target from study_private.accounts where user_id = p_user for update;
  if not found or target.is_admin or p_user = auth.uid() then
    raise insufficient_privilege using message = 'admin_target_forbidden';
  end if;
  if target.status is distinct from p_expected then
    raise sqlstate 'PT409' using message = 'admin_conflict';
  end if;
  if p_action is null or p_action not in ('delete_account','revoke_sessions') or char_length(p_reason) > 500 then
    raise invalid_parameter_value using message = 'admin_operation';
  end if;
  if p_action = 'delete_account' then
    select email into target_email from auth.users where id = p_user for update;
    if target.status <> 'revoked' or target_email is null or p_confirmation is distinct from target_email then
      raise invalid_parameter_value using message = 'admin_confirmation';
    end if;
    if not exists (
      select 1 from jsonb_array_elements(coalesce(auth.jwt()->'amr', '[]'::jsonb)) as method
      where method->>'method' = 'totp'
        and (method->>'timestamp')::numeric between
          extract(epoch from now() - interval '10 minutes') and extract(epoch from now()) + 10
    ) then
      raise sqlstate 'PT422' using message = 'admin_mfa_expired';
    end if;
  end if;
  delete from auth.refresh_tokens where session_id in
    (select id from auth.sessions where user_id = p_user);
  delete from auth.sessions where user_id = p_user;
  insert into study_private.access_history(actor, target, previous, current, operation, reason)
    values (auth.uid(), p_user, target.status, target.status, p_action, nullif(trim(p_reason), ''));
  if p_action = 'delete_account' then
    delete from auth.users where id = p_user;
  end if;
end;
$$;

revoke all on function public.study_admin_account_action(uuid, public.study_access, text, text, text)
  from public, anon, authenticated;
grant execute on function public.study_admin_account_action(uuid, public.study_access, text, text, text)
  to authenticated;

commit;
