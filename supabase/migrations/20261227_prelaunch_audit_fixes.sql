-- ============================================================================
-- MyShop (myshop.hornbillaistudio.in) — Pre-Launch Audit Fixes (Additive)
-- REVIEW BEFORE RUNNING in Supabase SQL Editor. Do NOT auto-apply.
-- ============================================================================

-- ----------------------------------------------------------------------------
-- 1. Lock down public SELECT on public.orders (prevent phone-only enumeration)
-- ----------------------------------------------------------------------------
drop policy if exists "Allow anon select orders by phone or shop" on public.orders;
drop policy if exists "Public read orders" on public.orders;
drop policy if exists "Anon select orders" on public.orders;
drop policy if exists "Anyone can read orders" on public.orders;

-- Ensure anon has no direct SELECT grant on public.orders
revoke select on public.orders from anon;

-- ----------------------------------------------------------------------------
-- 2. Secure /track RPC: requires BOTH exact order_code AND full 10-digit phone
-- ----------------------------------------------------------------------------
create or replace function public.track_order_secure(
  p_order_code text,
  p_phone text
)
returns table (
  id uuid,
  shop_id uuid,
  shop_name text,
  shop_slug text,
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
declare
  v_code text;
  v_phone text;
  v_phone10 text;
begin
  v_code := upper(trim(coalesce(p_order_code, '')));
  v_phone := regexp_replace(coalesce(p_phone, ''), '\D', '', 'g');

  -- Require a non-empty order code and a full 10-digit (or 91 + 10-digit) phone number
  if v_code = '' or length(v_phone) < 10 then
    return;
  end if;

  v_phone10 := right(v_phone, 10);

  return query
  select
    o.id,
    o.shop_id,
    coalesce(s.name, s.slug, 'Shop')::text as shop_name,
    coalesce(s.slug, '')::text as shop_slug,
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
  left join public.shops s on s.id = o.shop_id
  where upper(trim(o.order_code)) = v_code
    and right(regexp_replace(coalesce(o.buyer_phone, ''), '\D', '', 'g'), 10) = v_phone10
  limit 1;
end;
$$;

revoke all on function public.track_order_secure(text, text) from public;
grant execute on function public.track_order_secure(text, text) to anon, authenticated;

-- ----------------------------------------------------------------------------
-- 3. Additive seed: sample [DEMO] Nagaland products for /shop/beads ONLY if
--    that shop exists and currently has 0 products. Safe to re-run.
-- ----------------------------------------------------------------------------
do $$
declare
  v_beads_id uuid;
  v_prod_count int;
begin
  select id into v_beads_id
  from public.shops
  where lower(slug) = 'beads'
  limit 1;

  if v_beads_id is null then
    raise notice 'Shop slug "beads" not found — skipping demo product seed.';
    return;
  end if;

  select count(*) into v_prod_count
  from public.products
  where shop_id = v_beads_id;

  if v_prod_count > 0 then
    raise notice 'Shop "beads" already has % products — skipping demo seed.', v_prod_count;
    return;
  end if;

  insert into public.products (shop_id, name, unit, size, price, in_stock, stock_qty, track_stock, sort_order)
  values
    (v_beads_id, '[DEMO] Naga Beaded Necklace', '1 piece', '1 piece', 450, true, 12, true, 0),
    (v_beads_id, '[DEMO] Woven Wristband', '1 pair', '1 pair', 180, true, 20, true, 1),
    (v_beads_id, '[DEMO] Hill Honey', '250g jar', '250g jar', 320, true, 10, true, 2),
    (v_beads_id, '[DEMO] Raja Mircha Pickle', '200g jar', '200g jar', 250, true, 15, true, 3);
end;
$$;
