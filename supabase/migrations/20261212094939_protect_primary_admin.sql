begin;

create unique index study_single_admin on study_private.accounts (is_admin) where is_admin;

create function study_private.protect_admin_authorization() returns trigger
language plpgsql set search_path = ''
as $$
begin
  if tg_op = 'DELETE' or new.user_id is distinct from old.user_id
    or new.is_admin is distinct from true or new.status is distinct from 'approved' then
    raise insufficient_privilege using message = 'admin_target_forbidden';
  end if;
  return new;
end;
$$;

create trigger study_protect_admin_authorization
before update of user_id, is_admin, status or delete on study_private.accounts
for each row when (old.is_admin) execute function study_private.protect_admin_authorization();

create function study_private.protect_admin_identity() returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  if tg_op = 'DELETE' or (new.deleted_at is distinct from old.deleted_at and new.deleted_at is not null)
    or (new.banned_until is distinct from old.banned_until and new.banned_until > now()) then
    if exists (select 1 from study_private.accounts where user_id = old.id and is_admin) then
      raise insufficient_privilege using message = 'admin_target_forbidden';
    end if;
  end if;
  if tg_op = 'DELETE' then
    return old;
  end if;
  return new;
end;
$$;

create trigger study_protect_admin_identity
before update of banned_until, deleted_at or delete on auth.users
for each row execute function study_private.protect_admin_identity();

revoke all on function study_private.protect_admin_authorization(), study_private.protect_admin_identity()
  from public, anon, authenticated;

commit;
