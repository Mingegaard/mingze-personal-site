begin;

-- One event per accepted click. No IP or visitor metadata is returned to a browser.
create schema if not exists site_private;
revoke all on schema site_private from public, anon, authenticated;
grant usage on schema site_private to service_role;

create table site_private.site_likes (
  request_id uuid primary key,
  ip inet not null check (masklen(ip) = case family(ip) when 4 then 32 else 128 end),
  created_at timestamptz not null default now()
);
create index site_likes_ip_time on site_private.site_likes(ip, created_at desc);

create table site_private.site_like_total (
  singleton boolean primary key default true check (singleton),
  total bigint not null default 0 check (total >= 0)
);
insert into site_private.site_like_total default values;

alter table site_private.site_likes enable row level security;
alter table site_private.site_like_total enable row level security;
revoke all on site_private.site_likes, site_private.site_like_total from public, anon, authenticated;
grant select, insert on site_private.site_likes to service_role;
grant select, update(total) on site_private.site_like_total to service_role;

create function public.site_like_count() returns bigint
language sql stable security invoker set search_path = '' as $$
  select total from site_private.site_like_total where singleton;
$$;

create function public.site_like(p_token_hash text, p_ip inet, p_request_id uuid) returns bigint
language plpgsql security invoker set search_path = '' as $$
declare
  v_blocked boolean;
  v_total bigint;
begin
  if p_ip is null or p_request_id is null then raise exception 'invalid'; end if;
  select blocked into v_blocked from public.site_visitors where token_hash = p_token_hash;
  if not found then raise exception 'visitor'; end if;
  if v_blocked then raise exception 'blocked'; end if;

  -- Serialize the idempotency check, rolling limit and increment in one transaction.
  select total into strict v_total from site_private.site_like_total where singleton for update;
  if exists (select from site_private.site_likes where request_id = p_request_id) then
    return v_total;
  end if;
  if exists (select from site_private.site_likes
             where ip = p_ip and created_at > now() - interval '1 minute' offset 29) then
    raise exception 'rate-limit';
  end if;

  insert into site_private.site_likes(request_id, ip) values (p_request_id, p_ip);
  update site_private.site_like_total set total = total + 1 where singleton returning total into v_total;
  return v_total;
end;
$$;

revoke all on function public.site_like_count(), public.site_like(text, inet, uuid) from public, anon, authenticated;
grant execute on function public.site_like_count(), public.site_like(text, inet, uuid) to service_role;

commit;
