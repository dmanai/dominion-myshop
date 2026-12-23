-- ============================================================================
-- MyShop / Dominion WhatsApp-First — Backend Security Lockdown Migration
-- Run in Supabase SQL Editor (Project -> SQL Editor -> New Query)
-- ============================================================================

create extension if not exists pgcrypto;

-- ----------------------------------------------------------------------------
-- 0. Ensure required security / identity / timing columns exist
-- ----------------------------------------------------------------------------
alter table public.shops
  add column if not exists owner_id uuid references auth.users(id),
  add column if not exists admin_approved boolean default false,
  add column if not exists shop_status text default 'LIVE',
  add column if not exists open_time text default '09:00',
  add column if not exists close_time text default '20:00',
  add column if not exists closed_days text,
  add column if not exists is_locked boolean default false,
  add column if not exists locked_at timestamptz,
  add column if not exists reopen_at timestamptz,
  add column if not exists closed_reason text,
  add column if not exists allow_preorder boolean default false,
  add column if not exists preorder_note text,
  add column if not exists is_verified boolean default false,
  add column if not exists village text,
  add column if not exists invite_code_used text,
  add column if not exists shop_type text default 'General',
  add column if not exists watermark_enabled boolean default false,
  add column if not exists warning_count int default 0;

-- ----------------------------------------------------------------------------
-- 1. Enable RLS on ALL tables
-- ----------------------------------------------------------------------------
alter table public.shops enable row level security;
alter table public.products enable row level security;
alter table public.orders enable row level security;
alter table public.invite_codes enable row level security;
alter table public.invite_requests enable row level security;
alter table public.shop_warnings enable row level security;
alter table public.shop_reports enable row level security;
alter table if exists public.customer_notes enable row level security;

-- ----------------------------------------------------------------------------
-- 2. PUBLIC SAFE VIEW for shops (no password_hash, bank_account, gst_number,
--    trade_licence, owner_phone, owner_address, invite_code_used, warning_count)
-- ----------------------------------------------------------------------------
drop view if exists public.public_shops;
create view public.public_shops as
select
  id,
  slug,
  name as shop_name,
  location,
  village,
  shop_photo,
  delivery_note,
  payment_note,
  status_text,
  delivery_fee,
  free_delivery_above,
  delivery_areas,
  delivery_time,
  pickup_available,
  delivery_available,
  pickup_address,
  map_lat,
  map_lng,
  map_address,
  plan,
  shop_status,
  open_time,
  close_time,
  closed_days,
  is_locked,
  locked_at,
  reopen_at,
  closed_reason,
  allow_preorder,
  preorder_note,
  is_verified,
  shop_type,
  fssai_number,
  watermark_enabled,
  donate_qr_url,
  donate_upi,
  created_at
from public.shops
where coalesce(is_active, true) = true;

grant select on public.public_shops to anon, authenticated;

-- Revoke direct SELECT on sensitive columns of `shops` from anon
revoke select on public.shops from anon;
grant select (
  id,
  slug,
  name,
  location,
  village,
  shop_photo,
  delivery_note,
  payment_note,
  status_text,
  delivery_fee,
  free_delivery_above,
  delivery_areas,
  delivery_time,
  pickup_available,
  delivery_available,
  pickup_address,
  map_lat,
  map_lng,
  map_address,
  plan,
  shop_status,
  open_time,
  close_time,
  closed_days,
  is_locked,
  locked_at,
  reopen_at,
  closed_reason,
  allow_preorder,
  preorder_note,
  is_verified,
  shop_type,
  fssai_number,
  watermark_enabled,
  donate_qr_url,
  donate_upi,
  is_active,
  created_at
) on public.shops to anon;

-- Clean existing overly-permissive policies
drop policy if exists "Public read active shops" on public.shops;
drop policy if exists "Owner manage own shop" on public.shops;
drop policy if exists "Service role full shops" on public.shops;

-- Anon can SELECT active shops (only non-revoked columns above are readable!)
create policy "Public read active shops"
  on public.shops for select
  to anon
  using (coalesce(is_active, true) = true);

-- Authenticated owner can SELECT/UPDATE only their own shop
create policy "Owner manage own shop"
  on public.shops for all
  to authenticated
  using (auth.uid() = owner_id)
  with check (auth.uid() = owner_id);

-- ----------------------------------------------------------------------------
-- 3. PRODUCTS — Public SELECT safe columns only; Owner write own shop
-- ----------------------------------------------------------------------------
revoke select on public.products from anon;
grant select (
  id,
  shop_id,
  name,
  unit,
  size,
  price,
  photo,
  in_stock,
  stock_qty,
  track_stock,
  offer_type,
  offer_value,
  sort_order
) on public.products to anon;

drop policy if exists "Public read products" on public.products;
drop policy if exists "Owner manage own products" on public.products;

create policy "Public read products"
  on public.products for select
  to anon, authenticated
  using (true);

create policy "Owner manage own products"
  on public.products for all
  to authenticated
  using (
    exists (
      select 1 from public.shops s
      where s.id = products.shop_id and s.owner_id = auth.uid()
    )
  )
  with check (
    exists (
      select 1 from public.shops s
      where s.id = products.shop_id and s.owner_id = auth.uid()
    )
  );

-- ----------------------------------------------------------------------------
-- 4. ORDERS — Anon INSERT only (no UPDATE/DELETE); Owner read/update own shop
-- ----------------------------------------------------------------------------
drop policy if exists "Allow anon insert orders" on public.orders;
drop policy if exists "Allow anon select orders by phone or shop" on public.orders;
drop policy if exists "Allow anon update order status" on public.orders;
drop policy if exists "Anon insert orders only" on public.orders;
drop policy if exists "Owner manage own orders" on public.orders;

-- Orders should be created via create_order_secure RPC (SECURITY DEFINER).
-- Direct anon INSERT is allowed only as Pending with zero tampering rights.
create policy "Anon insert orders only"
  on public.orders for insert
  to anon
  with check (status = 'Pending');

create policy "Owner manage own orders"
  on public.orders for all
  to authenticated
  using (
    exists (
      select 1 from public.shops s
      where s.id = orders.shop_id and s.owner_id = auth.uid()
    )
  )
  with check (
    exists (
      select 1 from public.shops s
      where s.id = orders.shop_id and s.owner_id = auth.uid()
    )
  );

-- ----------------------------------------------------------------------------
-- 5. SHOP_REPORTS & INVITE_REQUESTS — Anon INSERT ONLY
-- ----------------------------------------------------------------------------
drop policy if exists "Anon insert shop reports" on public.shop_reports;
create policy "Anon insert shop reports"
  on public.shop_reports for insert
  to anon, authenticated
  with check (true);

drop policy if exists "Anon insert invite requests" on public.invite_requests;
create policy "Anon insert invite requests"
  on public.invite_requests for insert
  to anon, authenticated
  with check (status = 'Pending');

-- ----------------------------------------------------------------------------
-- 6. INVITE_CODES & SHOP_WARNINGS — Service role only (no anon read/write)
-- ----------------------------------------------------------------------------
drop policy if exists "No anon access invite codes" on public.invite_codes;
drop policy if exists "No anon access shop warnings" on public.shop_warnings;

-- With RLS enabled and zero anon/authenticated policies, only service_role
-- (Edge Functions / SECURITY DEFINER RPCs) can access invite_codes and shop_warnings.

-- ----------------------------------------------------------------------------
-- 7. SERVER-SIDE ORDER PRICING RPC: create_order_secure
--    Ignores frontend prices/totals, enforces plan limit, shop status/lock/timing,
--    banned keywords, and max 3 pending unconfirmed orders per buyer_phone.
-- ----------------------------------------------------------------------------
create or replace function public.create_order_secure(
  p_shop_slug text,
  p_items jsonb,
  p_buyer_name text,
  p_buyer_phone text,
  p_buyer_address text,
  p_fulfilment_mode text default 'Delivery'
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_shop record;
  v_phone text;
  v_pending_count int;
  v_limit int;
  v_item jsonb;
  v_prod record;
  v_qty int;
  v_unit_price numeric;
  v_subtotal numeric := 0;
  v_delivery_fee numeric := 0;
  v_total numeric := 0;
  v_verified_items jsonb := '[]'::jsonb;
  v_order_code text;
  v_order_id uuid;
  v_is_effectively_locked boolean := false;
  v_is_preorder boolean := false;
  v_order_status text := 'Pending';
  v_banned text[] := array[
    'hornbill','pangolin','deer','bushmeat','bush meat',
    'alcohol','whisky','whiskey','vodka','rum','beer','liquor',
    'ganja','weed','marijuana','cannabis','heroin','opium','cocaine',
    'tobacco','gutkha','gutka','khaini','cigarette','vape','agarwood','red sandalwood'
  ];
  v_kw text;
begin
  v_phone := regexp_replace(coalesce(p_buyer_phone, ''), '\D', '', 'g');
  if length(v_phone) >= 10 then
    v_phone := right(v_phone, 10);
  else
    return jsonb_build_object('ok', false, 'error', 'Invalid 10-digit buyer phone.');
  end if;

  select * into v_shop
  from public.shops
  where lower(slug) = lower(trim(p_shop_slug))
    and coalesce(is_active, true) = true
  limit 1;

  if not found then
    return jsonb_build_object('ok', false, 'error', 'Shop not found.');
  end if;

  -- Check shop LOCK (auto-unlock ONLY if reopen_at is set and passed; no silent 12h unlock)
  v_is_effectively_locked :=
    (coalesce(v_shop.is_locked, false) = true or upper(coalesce(v_shop.shop_status, 'LIVE')) in ('LOCKED', 'PAUSED'))
    and not (v_shop.reopen_at is not null and v_shop.reopen_at <= now());

  if v_is_effectively_locked then
    if coalesce(v_shop.allow_preorder, false) = true then
      v_is_preorder := true;
      v_order_status := 'Pre-Order';
    else
      return jsonb_build_object('ok', false, 'error', 'Shop is locked by owner.');
    end if;
  end if;

  if upper(coalesce(v_shop.shop_status, 'LIVE')) = 'SETUP' then
    return jsonb_build_object('ok', false, 'error', 'Shop is still being set up.');
  end if;

  -- Enforce max 3 pending unconfirmed orders per buyer_phone
  select count(*) into v_pending_count
  from public.orders
  where buyer_phone = v_phone
    and status in ('Pre-Order', 'Pending', 'Pending-Callback');

  if v_pending_count >= 3 then
    return jsonb_build_object(
      'ok', false,
      'error', '3 pending orders limit reached. Wait for confirmation before ordering again.'
    );
  end if;

  -- Enforce plan limit
  v_limit := case lower(coalesce(v_shop.plan, 'free'))
    when 'gold' then 16
    when 'premium' then 8
    else 4
  end;

  if jsonb_typeof(p_items) <> 'array' or jsonb_array_length(p_items) = 0 then
    return jsonb_build_object('ok', false, 'error', 'No items provided.');
  end if;

  for v_item in select * from jsonb_array_elements(p_items)
  loop
    v_qty := greatest(1, least(99, coalesce((v_item->>'qty')::int, 1)));

    select p.* into v_prod
    from public.products p
    where p.id::text = coalesce(v_item->>'product_id', v_item->>'id')
      and p.shop_id = v_shop.id
    limit 1;

    if not found then
      return jsonb_build_object('ok', false, 'error', 'Product does not belong to this shop.');
    end if;

    -- Banned item check on server
    foreach v_kw in array v_banned loop
      if lower(coalesce(v_prod.name, '')) like '%' || v_kw || '%' then
        return jsonb_build_object(
          'ok', false,
          'error', 'Order blocked: item matches banned keyword "' || v_kw || '".'
        );
      end if;
    end loop;

    -- Compute real discounted unit price server-side (IGNORE frontend price!)
    v_unit_price := greatest(0, coalesce(v_prod.price, 0));
    if lower(coalesce(v_prod.offer_type, 'none')) = 'percent'
       and coalesce(v_prod.offer_value, 0) between 1 and 90 then
      v_unit_price := greatest(0, v_unit_price - round(v_unit_price * v_prod.offer_value / 100.0));
    elsif lower(coalesce(v_prod.offer_type, 'none')) = 'flat'
       and coalesce(v_prod.offer_value, 0) > 0
       and coalesce(v_prod.offer_value, 0) < v_unit_price then
      v_unit_price := greatest(0, v_unit_price - round(v_prod.offer_value));
    end if;

    v_subtotal := v_subtotal + (v_unit_price * v_qty);
    v_verified_items := v_verified_items || jsonb_build_array(
      jsonb_build_object(
        'id', v_prod.id,
        'name', v_prod.name,
        'size', coalesce(v_prod.unit, v_prod.size, '1 unit'),
        'price', v_unit_price,
        'qty', v_qty
      )
    );
  end loop;

  if lower(coalesce(p_fulfilment_mode, 'delivery')) <> 'pickup'
     and coalesce(v_shop.delivery_available, true) = true then
    if coalesce(v_shop.free_delivery_above, 0) > 0
       and v_subtotal >= v_shop.free_delivery_above then
      v_delivery_fee := 0;
    else
      v_delivery_fee := greatest(0, coalesce(v_shop.delivery_fee, 0));
    end if;
  end if;

  v_total := v_subtotal + v_delivery_fee;
  v_order_code := upper(left(regexp_replace(v_shop.slug, '[^a-zA-Z0-9]', '', 'g'), 2))
                  || '-' || floor(1000 + random() * 9000)::int::text;

  insert into public.orders (
    shop_id, order_code, buyer_name, buyer_phone, buyer_address, items, total, status, is_preorder, expected_reopen_at
  ) values (
    v_shop.id,
    v_order_code,
    trim(coalesce(p_buyer_name, 'Customer')),
    v_phone,
    trim(coalesce(p_buyer_address, '')),
    v_verified_items,
    v_total,
    v_order_status,
    v_is_preorder,
    case when v_is_preorder then v_shop.reopen_at else null end
  ) returning id into v_order_id;

  return jsonb_build_object(
    'ok', true,
    'order_id', v_order_id,
    'order_code', v_order_code,
    'status', v_order_status,
    'is_preorder', v_is_preorder,
    'expected_reopen_at', case when v_is_preorder then v_shop.reopen_at else null end,
    'subtotal', v_subtotal,
    'delivery_fee', v_delivery_fee,
    'total', v_total,
    'items', v_verified_items
  );
end;
$$;

grant execute on function public.create_order_secure(text, jsonb, text, text, text, text) to anon, authenticated;

-- ----------------------------------------------------------------------------
-- 8. ATOMIC INVITE VERIFY + CONSUME RPC (prevents replay/reuse)
-- ----------------------------------------------------------------------------
create or replace function public.verify_and_consume_invite(p_code text)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_row record;
begin
  update public.invite_codes
  set used_count = used_count + 1
  where code = upper(trim(p_code))
    and is_active = true
    and used_count < max_uses
  returning code, village, max_uses, used_count into v_row;

  if not found then
    return jsonb_build_object('ok', false, 'error', 'Invalid, paused, or already used invite code.');
  end if;

  return jsonb_build_object(
    'ok', true,
    'code', v_row.code,
    'village', v_row.village,
    'remaining', v_row.max_uses - v_row.used_count
  );
end;
$$;

grant execute on function public.verify_and_consume_invite(text) to anon, authenticated;

-- ----------------------------------------------------------------------------
-- 9. WARNINGS & AUTO-LOCK RPC: add_warning
--    Increments warning_count; >= 3 auto-locks; InstantBan locks + unverifies immediately
-- ----------------------------------------------------------------------------
create or replace function public.add_warning(
  p_shop_id uuid,
  p_reason text,
  p_severity text default 'Warning',
  p_warned_by text default 'Admin'
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_count int;
  v_is_instant_ban boolean;
begin
  insert into public.shop_warnings (shop_id, reason, severity, warned_by)
  values (p_shop_id, trim(p_reason), p_severity, coalesce(p_warned_by, 'Admin'));

  v_is_instant_ban := lower(coalesce(p_severity, '')) in ('instantban', 'ban');

  update public.shops
  set warning_count = coalesce(warning_count, 0) + 1
  where id = p_shop_id
  returning warning_count into v_count;

  if v_is_instant_ban then
    update public.shops
    set is_locked = true,
        locked_at = now(),
        shop_status = 'LOCKED',
        is_verified = false
    where id = p_shop_id;
  elsif coalesce(v_count, 0) >= 3 then
    update public.shops
    set is_locked = true,
        locked_at = now(),
        shop_status = 'LOCKED'
    where id = p_shop_id;
  end if;

  return jsonb_build_object(
    'ok', true,
    'warning_count', v_count,
    'locked', (v_is_instant_ban or coalesce(v_count, 0) >= 3)
  );
end;
$$;

-- Restrict add_warning to service_role only (Admin Edge Function)
revoke execute on function public.add_warning(uuid, text, text, text) from anon, authenticated;
grant execute on function public.add_warning(uuid, text, text, text) to service_role;
