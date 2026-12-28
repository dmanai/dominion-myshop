-- ============================================================================
-- MyShop — Secure Admin Orders RPC Migration (Additive)
-- REVIEW BEFORE RUNNING in Supabase SQL Editor. Do NOT auto-apply.
-- ============================================================================

create extension if not exists pgcrypto;

-- ----------------------------------------------------------------------------
-- 1. Ensure direct anon SELECT on public.orders stays revoked
-- ----------------------------------------------------------------------------
revoke select on public.orders from anon;

-- ----------------------------------------------------------------------------
-- 2. Helper: verify shop admin credential (matches verify-shop-password logic)
--    Supports 64-char hex SHA-256 hashes AND legacy plain-text password_hash.
-- ----------------------------------------------------------------------------
create or replace function public._verify_shop_admin_credential(
  p_shop_id uuid,
  p_password text
)
returns boolean
language plpgsql
security definer
set search_path = public
as $$
declare
  v_stored text;
  v_plain text;
  v_sha256 text;
begin
  if p_shop_id is null or coalesce(p_password, '') = '' then
    return false;
  end if;

  select s.password_hash into v_stored
  from public.shops s
  where s.id = p_shop_id
  limit 1;

  if v_stored is null or trim(v_stored) = '' then
    return false;
  end if;

  v_stored := trim(v_stored);
  v_plain := p_password;

  if v_stored ~ '^[a-fA-F0-9]{64}$' then
    v_sha256 := encode(digest(v_plain, 'sha256'), 'hex');
    return lower(v_sha256) = lower(v_stored);
  end if;

  return v_plain = v_stored;
end;
$$;

revoke all on function public._verify_shop_admin_credential(uuid, text) from public;
revoke all on function public._verify_shop_admin_credential(uuid, text) from anon, authenticated;

-- ----------------------------------------------------------------------------
-- 3. Secure RPC: get_shop_orders_admin
--    Returns ONLY that shop's orders when shop admin credential is valid.
-- ----------------------------------------------------------------------------
create or replace function public.get_shop_orders_admin(
  p_shop_id uuid,
  p_password text
)
returns table (
  id uuid,
  shop_id uuid,
  order_code text,
  buyer_name text,
  buyer_phone text,
  buyer_address text,
  items jsonb,
  total numeric,
  status text,
  is_preorder boolean,
  expected_reopen_at timestamptz,
  created_at timestamptz
)
language plpgsql
security definer
set search_path = public
as $$
begin
  if not public._verify_shop_admin_credential(p_shop_id, p_password) then
    raise exception 'Unauthorized' using errcode = '42501';
  end if;

  return query
  select
    o.id,
    o.shop_id,
    o.order_code::text,
    o.buyer_name::text,
    o.buyer_phone::text,
    o.buyer_address::text,
    o.items,
    o.total::numeric,
    o.status::text,
    coalesce(o.is_preorder, false) as is_preorder,
    o.expected_reopen_at,
    o.created_at
  from public.orders o
  where o.shop_id = p_shop_id
  order by o.created_at desc;
end;
$$;

revoke all on function public.get_shop_orders_admin(uuid, text) from public;
grant execute on function public.get_shop_orders_admin(uuid, text) to anon, authenticated;

-- ----------------------------------------------------------------------------
-- 4. Secure RPC: update_order_status_admin (additive helper for admin actions)
-- ----------------------------------------------------------------------------
create or replace function public.update_order_status_admin(
  p_shop_id uuid,
  p_password text,
  p_order_id uuid,
  p_status text
)
returns boolean
language plpgsql
security definer
set search_path = public
as $$
begin
  if not public._verify_shop_admin_credential(p_shop_id, p_password) then
    raise exception 'Unauthorized' using errcode = '42501';
  end if;

  update public.orders
  set status = p_status
  where id = p_order_id
    and shop_id = p_shop_id;

  return found;
end;
$$;

revoke all on function public.update_order_status_admin(uuid, text, uuid, text) from public;
grant execute on function public.update_order_status_admin(uuid, text, uuid, text) to anon, authenticated;
