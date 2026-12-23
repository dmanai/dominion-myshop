-- ============================================================================
-- MyShop — Allow Pre-Orders While Closed (Non-Destructive Additive Migration)
-- Run in Supabase SQL Editor (Project -> SQL Editor -> New Query)
-- ============================================================================

-- 1. Add optional pre-order & lock reason/reopen columns to public.shops
alter table public.shops
  add column if not exists reopen_at timestamptz,
  add column if not exists closed_reason text,
  add column if not exists allow_preorder boolean default false,
  add column if not exists preorder_note text;

-- 2. Add optional pre-order columns to public.orders
alter table public.orders
  add column if not exists is_preorder boolean default false,
  add column if not exists expected_reopen_at timestamptz;

-- 3. Recreate public_shops view with reopen_at, closed_reason, allow_preorder, preorder_note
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
grant select (reopen_at, closed_reason, allow_preorder, preorder_note) on public.shops to anon;

-- 4. Update create_order_secure RPC:
--    - Removes 12h silent auto-unlock on manual locks (Out of Stock stays locked until owner unlocks or reopen_at passes)
--    - Allows orders when NOT locked, OR reopen_at <= now(), OR allow_preorder = true
--    - Inserts queued orders during lock as status = 'Pre-Order', is_preorder = true, expected_reopen_at = v_shop.reopen_at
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

notify pgrst, 'reload schema';
