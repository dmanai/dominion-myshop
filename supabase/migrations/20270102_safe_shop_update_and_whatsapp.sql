-- ============================================================================
-- Safe Shop Update & Authenticated Seller WhatsApp Hydration
-- Additive migration — does NOT alter existing rows or weaken anon RLS.
-- Run in Supabase SQL Editor.
-- ============================================================================

-- 1. Authenticated Seller Dashboard helper to hydrate the shop's own `whatsapp`
--    number without exposing `shops.whatsapp` on the public `public_shops` view.
create or replace function public.get_shop_whatsapp_admin(
  p_shop_id uuid,
  p_password text
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_hash text;
  v_wa text;
  v_input_hash text;
begin
  if p_shop_id is null or coalesce(trim(p_password), '') = '' then
    return jsonb_build_object('ok', false, 'error', 'Missing credentials');
  end if;

  select password_hash, whatsapp
    into v_hash, v_wa
  from public.shops
  where id = p_shop_id
  limit 1;

  if not found or v_hash is null then
    return jsonb_build_object('ok', false, 'error', 'Unauthorized');
  end if;

  v_input_hash := encode(digest(p_password, 'sha256'), 'hex');
  if lower(v_hash) <> lower(v_input_hash) and v_hash <> p_password then
    return jsonb_build_object('ok', false, 'error', 'Unauthorized');
  end if;

  return jsonb_build_object('ok', true, 'whatsapp', coalesce(v_wa, ''));
end;
$$;

grant execute on function public.get_shop_whatsapp_admin(uuid, text) to anon, authenticated;

-- 2. Safe shop update RPC that NEVER overwrites NOT NULL columns (`whatsapp`, `name`)
--    with NULL or empty string.
create or replace function public.update_shop_settings_safe(
  p_shop_id uuid,
  p_password text,
  p_name text default null,
  p_whatsapp text default null,
  p_location text default null,
  p_village text default null,
  p_delivery_note text default null,
  p_status_text text default null
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_hash text;
  v_input_hash text;
begin
  if p_shop_id is null or coalesce(trim(p_password), '') = '' then
    return jsonb_build_object('ok', false, 'error', 'Missing credentials');
  end if;

  select password_hash into v_hash
  from public.shops
  where id = p_shop_id
  limit 1;

  if not found or v_hash is null then
    return jsonb_build_object('ok', false, 'error', 'Unauthorized');
  end if;

  v_input_hash := encode(digest(p_password, 'sha256'), 'hex');
  if lower(v_hash) <> lower(v_input_hash) and v_hash <> p_password then
    return jsonb_build_object('ok', false, 'error', 'Unauthorized');
  end if;

  update public.shops
  set
    name = coalesce(nullif(trim(p_name), ''), name),
    whatsapp = coalesce(nullif(trim(p_whatsapp), ''), whatsapp),
    location = coalesce(p_location, location),
    village = coalesce(p_village, village),
    delivery_note = coalesce(p_delivery_note, delivery_note),
    status_text = coalesce(p_status_text, status_text)
  where id = p_shop_id;

  return jsonb_build_object('ok', true);
end;
$$;

grant execute on function public.update_shop_settings_safe(
  uuid, text, text, text, text, text, text, text
) to anon, authenticated;
