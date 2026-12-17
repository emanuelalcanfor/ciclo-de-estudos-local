create or replace function public.study_admin_list(p_query text, p_status public.study_access,
  p_oldest boolean, p_offset integer) returns jsonb
language plpgsql stable security definer set search_path = ''
as $$
declare
  result jsonb;
  search_term text := lower(left(coalesce(p_query, ''), 120));
begin
  perform study_private.require_admin();
  with matched as (
    select a.user_id, a.name, a.status, a.is_admin, a.changed_at,
      u.email, u.created_at, u.email_confirmed_at, u.last_sign_in_at,
      row_number() over (order by case when p_oldest is null then lower(a.name) end,
        case when p_oldest then u.created_at end asc, u.created_at desc, a.user_id) - 1 as position
    from study_private.accounts a
    join auth.users u on u.id = a.user_id
    where (p_status is null or a.status = p_status)
      and (search_term = '' or strpos(lower(a.name), search_term) > 0
        or strpos(lower(u.email), search_term) > 0)
  ), account_page as (
    select m.*,
      (select count(*) from auth.sessions s where s.user_id = m.user_id
        and (s.not_after is null or s.not_after > now())) as session_count
    from matched m
    order by m.position
    limit 26 offset greatest(0, p_offset)
  )
  select jsonb_build_object(
    'matchedCount', (select count(*) from matched),
    'administratorIndex', (select position from matched where user_id = auth.uid()),
    'counts', (select jsonb_object_agg(status, total)
      from (select status, count(*) total from study_private.accounts group by status) c),
    'newCount', (select count(*) from auth.users u join study_private.accounts a on a.user_id = u.id
      where u.created_at >= now() - interval '7 days'),
    'activeCount', (select count(*) from auth.users u join study_private.accounts a on a.user_id = u.id
      where a.status = 'approved' and u.last_sign_in_at >= now() - interval '7 days'),
    'history', (select jsonb_agg(h order by created_at desc, id desc) from (
      select h.id, a.name as actor, t.name as target, h.previous, h.current, h.operation, h.reason, h.created_at
      from study_private.access_history h
      left join study_private.accounts a on a.user_id = h.actor
      left join study_private.accounts t on t.user_id = h.target
      order by h.created_at desc, h.id desc limit 12
    ) h),
    'accounts', (select jsonb_agg(to_jsonb(p) - 'position' order by p.position) from account_page p)
  ) into result;
  return result;
end;
$$;
